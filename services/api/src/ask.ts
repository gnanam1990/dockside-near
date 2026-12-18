import { createHash } from "node:crypto";
import {
  type AskFacts,
  type AskRole,
  buildFacts,
  classifyIntent,
  extractProgram,
  type Intent,
  MAX_PROGRAM_CHARS,
  modelInput,
  replayProgram,
  systemPrompt,
  type TradeView,
  validateProgram,
} from "@dockside/ask";
import { isSafeModelEndpoint } from "@dockside/core";
import { z } from "zod";

/**
 * M70 (Burn The Chat): the Ask screen behind POST /v1/trades/:id/ask. The trade route computes
 * the projection and the masked payout account; this module turns them into facts, asks the model
 * (when one is configured) to pick and order components that refer to those facts, validates the
 * program and otherwise answers with the code-built program. It reads nothing else and writes
 * nothing: no route here signs, approves, releases or refunds.
 */

export const askBody = z.object({ question: z.string().trim().min(1).max(500) }).strict();

/** An OpenAI-compatible chat-completions endpoint (Thesys by default). Absent: replay mode. */
export interface AskModelConfig {
  readonly baseUrl: string;
  readonly model: string;
  readonly apiKey: string;
  readonly timeoutMs?: number;
  /** Live calls each principal may start per minute; beyond it the answer is the replay program. */
  readonly perMinute?: number;
  /** Live calls all principals together may start per minute, so many sessions cannot multiply provider cost. */
  readonly globalPerMinute?: number;
  readonly fetch?: typeof fetch;
}

export type AskReason = "NO_MODEL_CONFIGURED" | "RATE_LIMITED" | "PROVIDER_ERROR" | "INVALID_PROGRAM";

export interface AskAnswer {
  readonly mode: "live" | "replay";
  readonly reason: AskReason | null;
  readonly intent: Intent;
  readonly role: AskRole;
  readonly program: string;
  readonly facts: AskFacts;
  readonly factsDigest: string;
}

export const DEFAULT_MODEL_BASE_URL = "https://api.thesys.dev/v1";
const DEFAULT_TIMEOUT_MS = 20_000;
const DEFAULT_PER_MINUTE = 6;
const DEFAULT_GLOBAL_PER_MINUTE = 60;
const WINDOW_MS = 60_000;
const MAX_REPLY_CHARS = MAX_PROGRAM_CHARS * 4;

/**
 * Live mode needs DOCKSIDE_ASK_MODEL_API_KEY and DOCKSIDE_ASK_MODEL_NAME; without both, every
 * answer is the code-built replay program and nothing leaves the process.
 */
export function askConfigFromEnv(env: Record<string, string | undefined>): AskModelConfig | undefined {
  const apiKey = env["DOCKSIDE_ASK_MODEL_API_KEY"]?.trim();
  const model = env["DOCKSIDE_ASK_MODEL_NAME"]?.trim();
  if (!apiKey || !model) return undefined;
  return { apiKey, model, baseUrl: env["DOCKSIDE_ASK_MODEL_BASE_URL"]?.trim() || DEFAULT_MODEL_BASE_URL };
}

class ProviderError extends Error {}

async function complete(cfg: AskModelConfig, system: string, user: string): Promise<string> {
  // Refuse before any request is built, so the bearer credential never leaves in cleartext.
  if (!isSafeModelEndpoint(cfg.baseUrl)) throw new ProviderError("provider endpoint must be https");
  const doFetch = cfg.fetch ?? fetch;
  let res: Response;
  try {
    res = await doFetch(`${cfg.baseUrl.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${cfg.apiKey}` },
      body: JSON.stringify({
        model: cfg.model,
        stream: false,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
      }),
      signal: AbortSignal.timeout(cfg.timeoutMs ?? DEFAULT_TIMEOUT_MS),
    });
  } catch {
    throw new ProviderError("provider unreachable");
  }
  if (!res.ok) throw new ProviderError(`provider status ${res.status}`);
  // Refuse a declared oversized body before reading it; the check after reading covers an undeclared one.
  if (Number(res.headers.get("content-length") ?? 0) > MAX_REPLY_CHARS)
    throw new ProviderError("provider reply too large");
  const text = await res.text();
  if (text.length > MAX_REPLY_CHARS) throw new ProviderError("provider reply too large");
  let content: unknown;
  try {
    content = (JSON.parse(text) as { choices?: { message?: { content?: unknown } }[] }).choices?.[0]?.message
      ?.content;
  } catch {
    throw new ProviderError("provider reply is not JSON");
  }
  if (typeof content !== "string") throw new ProviderError("provider reply has no content");
  return extractProgram(content);
}

/** One per process: the model settings and a small per-principal budget of live calls. */
export class AskService {
  private readonly calls = new Map<string, number[]>();
  private global: number[] = [];
  private lastSweep = 0;

  constructor(
    private readonly cfg: AskModelConfig | undefined,
    private readonly now: () => number,
    private readonly log: (line: Record<string, unknown>) => void = () => undefined,
  ) {}

  private allow(principalId: string): boolean {
    const limit = this.cfg?.perMinute ?? DEFAULT_PER_MINUTE;
    const t = this.now();
    const live = (at: number) => t - at < WINDOW_MS;
    this.sweep(t, live);
    this.global = this.global.filter(live);
    const recent = (this.calls.get(principalId) ?? []).filter(live);
    if (
      recent.length >= limit ||
      this.global.length >= (this.cfg?.globalPerMinute ?? DEFAULT_GLOBAL_PER_MINUTE)
    ) {
      this.calls.set(principalId, recent);
      return false;
    }
    this.calls.set(principalId, [...recent, t]);
    this.global = [...this.global, t];
    return true;
  }

  /** Once a window, forget principals with no recent call, so the budget map cannot grow without bound. */
  private sweep(t: number, live: (at: number) => boolean) {
    if (t - this.lastSweep < WINDOW_MS) return;
    this.lastSweep = t;
    for (const [id, times] of this.calls) if (!times.some(live)) this.calls.delete(id);
  }

  async answer(
    principalId: string,
    question: string,
    view: TradeView,
    destinationMasked: string,
  ): Promise<AskAnswer> {
    const facts = buildFacts(view, { destinationMasked });
    const intent = classifyIntent(question);
    const base = {
      intent,
      role: facts.role.role,
      facts,
      factsDigest: createHash("sha256").update(JSON.stringify(facts)).digest("hex"),
    };
    const replay = (reason: AskReason): AskAnswer => ({
      ...base,
      mode: "replay",
      reason,
      program: replayProgram(intent, facts),
    });
    if (!this.cfg) return replay("NO_MODEL_CONFIGURED");
    if (!this.allow(principalId)) return replay("RATE_LIMITED");
    let program: string;
    try {
      program = await complete(this.cfg, systemPrompt(), modelInput(question, intent, facts));
    } catch (e) {
      this.log({ event: "ask.fallback", reason: "PROVIDER_ERROR", detail: (e as Error).message });
      return replay("PROVIDER_ERROR");
    }
    const checked = validateProgram(program, facts);
    if (!checked.ok) {
      // The errors name rules, never the question or the program text.
      this.log({ event: "ask.fallback", reason: "INVALID_PROGRAM", errors: checked.errors });
      return replay("INVALID_PROGRAM");
    }
    return { ...base, mode: "live", reason: null, program };
  }
}
