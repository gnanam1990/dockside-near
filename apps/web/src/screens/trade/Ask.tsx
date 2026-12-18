import { ROLE_TEXT } from "@dockside/ask";
import { Renderer } from "@openuidev/react-lang";
import { type FormEvent, useState } from "react";
import { StatusIcon, UiIcon } from "../../components/Icon";
import { FailureState } from "../../components/States";
import type { ApiFailure, ApiOutcome } from "../../lib/api/client";
import type { AskAnswer } from "../../lib/api/trade";
import { AskFactsContext, askLibrary } from "./ask-library";
import { useTrade } from "./common";

/**
 * M70 (Burn The Chat) Ask tab. The person types a question; the API answers with an OpenUI
 * program for their role on this trade plus the facts it refers to, and this tab renders it with
 * isStreaming false. Replay answers say so. Nothing here signs, approves, releases or refunds.
 */

export const DEMO_QUESTIONS = [
  "What should I do next?",
  "Where is my payment?",
  "Why is release blocked?",
  "Did the inspection pass?",
] as const;

const MAX_QUESTION = 500;

const REASON_TEXT: Record<NonNullable<AskAnswer["reason"]>, string> = {
  NO_MODEL_CONFIGURED: "no model is configured, so Dockside built this screen in code",
  RATE_LIMITED: "the live model budget for this minute is used, so Dockside built this screen in code",
  PROVIDER_ERROR: "the model did not answer, so Dockside built this screen in code",
  INVALID_PROGRAM: "the model's screen failed validation, so Dockside built this one in code",
};

const COUNTER_FROM = 400;

/** A refusal of the session or of this trade (not an outage): keep no earlier answer on screen. */
function refusesAccess(f: ApiFailure): boolean {
  return (
    f.kind === "no-session" ||
    (f.kind === "http" && (f.status === 401 || f.status === 403 || f.status === 404))
  );
}

function ModeBadge({ a }: { a: AskAnswer }) {
  if (a.mode === "live")
    return (
      <p className="ask-mode ask-mode--live" data-testid="ask-mode" data-mode="live">
        <span className="ask-mode__pill">
          <StatusIcon name="authorized" />
          Live
        </span>
        <span>A model picked and ordered these panels; the server validated them against the facts.</span>
      </p>
    );
  return (
    <p className="ask-mode ask-mode--replay" data-testid="ask-mode" data-mode="replay">
      <span className="ask-mode__pill">
        <UiIcon name="history" />
        Replay · code-built screen
      </span>
      <span>Why: {a.reason ? REASON_TEXT[a.reason] : "Dockside built this screen in code"}.</span>
    </p>
  );
}

/** Reserves the answer's shape (head, note, main column, side column) so nothing jumps on arrival. */
function AskSkeleton() {
  return (
    <div className="ask-skeleton" data-testid="ask-skeleton">
      <p className="visually-hidden" role="status">
        Preparing the answer from the trade record…
      </p>
      <div className="ask-skeleton__hero" aria-hidden="true" />
      <div className="ask-skeleton__note" aria-hidden="true" />
      <div className="ask-skeleton__body" aria-hidden="true">
        <div className="ask-skeleton__main" />
        <div className="ask-skeleton__side" />
      </div>
    </div>
  );
}

interface Shown {
  readonly asked: string;
  readonly data: AskAnswer;
  readonly receivedAt: number;
}

function AskResult({ shown, stale }: { shown: Shown; stale: boolean }) {
  const a = shown.data;
  return (
    <div className="ask-result" data-testid="ask-result" data-role={a.role} data-stale={String(stale)}>
      <div className="ask-context">
        <p className="ask-context__asked">
          {stale ? "Last answer, for " : "You asked "}
          <q>{shown.asked}</q>
        </p>
        <ModeBadge a={a} />
      </div>
      <AskFactsContext.Provider value={{ facts: a.facts, observedAt: shown.receivedAt }}>
        <Renderer response={a.program} library={askLibrary} isStreaming={false} />
      </AskFactsContext.Provider>
      <details className="ask-source">
        <summary>Where this answer comes from</summary>
        <p>
          Answering as <strong>{ROLE_TEXT[a.role].label}</strong>, the role your session holds on this trade.
          Every figure, state and link comes from the trade projection (facts digest{" "}
          <code>{a.factsDigest.slice(0, 16)}</code>); the screen only picks and orders the panels.
        </p>
      </details>
    </div>
  );
}

export function AskTab() {
  const t = useTrade();
  const [question, setQuestion] = useState("");
  const [asked, setAsked] = useState("");
  const [pending, setPending] = useState(false);
  const [outcome, setOutcome] = useState<ApiOutcome<AskAnswer> | null>(null);
  const [last, setLast] = useState<Shown | null>(null);

  const ask = async (q: string) => {
    const text = q.trim();
    if (!text || pending) return;
    setQuestion(text);
    setAsked(text);
    setPending(true);
    try {
      let o: ApiOutcome<AskAnswer>;
      try {
        o = await t.api.ask(t.tradeId, text);
      } catch (e) {
        // A request that throws (for example while proving the session) is a failed answer too.
        o = { ok: false, error: { kind: "network", message: (e as Error).message }, receivedAt: Date.now() };
      }
      setOutcome(o);
      if (o.ok) setLast({ asked: text, data: o.data, receivedAt: o.receivedAt });
      // Once access is refused, the last answer's trade facts are no longer shown.
      else if (refusesAccess(o.error)) setLast(null);
    } finally {
      setPending(false);
    }
  };
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void ask(question);
  };

  const failed = outcome && !outcome.ok ? outcome : null;
  const near = question.length >= COUNTER_FROM;
  return (
    <div className="ask" data-testid="ask-tab">
      <form className="ask-bar" onSubmit={onSubmit} aria-label="Ask about this trade">
        <label htmlFor="ask-question" className="ask-bar__label">
          Your question
        </label>
        <div className="ask-bar__row">
          <input
            id="ask-question"
            type="text"
            value={question}
            maxLength={MAX_QUESTION}
            onChange={(e) => setQuestion(e.target.value)}
            autoComplete="off"
            aria-describedby="ask-question-help"
            placeholder="Type a question about this trade"
          />
          <button type="submit" className="btn btn--primary" disabled={pending || question.trim() === ""}>
            Ask
          </button>
        </div>
        <p id="ask-question-help" className="ask-bar__help">
          <span>Your role comes from your session, not from what you type. Up to 500 characters.</span>
          {near ? (
            <span className="ask-bar__count" data-testid="ask-count">
              {question.length} / {MAX_QUESTION}
            </span>
          ) : null}
        </p>
        <fieldset className="ask-examples">
          <legend>Try a question</legend>
          <div className="ask-chips">
            {DEMO_QUESTIONS.map((q) => (
              <button
                key={q}
                type="button"
                className="ask-chip"
                disabled={pending}
                onClick={() => void ask(q)}
              >
                {q}
              </button>
            ))}
          </div>
        </fieldset>
      </form>
      <div className="ask-region" aria-live="polite" aria-busy={pending} data-testid="ask-region">
        {pending ? <AskSkeleton /> : null}
        {!pending && failed ? (
          <div role="alert" data-testid="ask-error">
            <FailureState
              failure={failed.error}
              what="Answer"
              onRetry={() => void ask(asked)}
              headingLevel={3}
            />
            {last ? <p className="ask-meta">Your last answer is kept below.</p> : null}
          </div>
        ) : null}
        {!pending && outcome?.ok && last ? <AskResult shown={last} stale={false} /> : null}
        {!pending && failed && last ? <AskResult shown={last} stale /> : null}
        {!pending && !outcome ? (
          <p className="ask-empty" data-testid="ask-empty">
            <StatusIcon name="review" className="ask-empty__icon" />
            <span>
              Ask in plain English about your next step, the payment, what blocks release or the inspection.
              The answer is built for your role from this trade's record.
            </span>
          </p>
        ) : null}
      </div>
    </div>
  );
}
