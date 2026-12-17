import { ROLE_TEXT } from "@dockside/ask";
import { Renderer } from "@openuidev/react-lang";
import { type FormEvent, useState } from "react";
import { Field } from "../../components/Forms";
import { FailureState, LoadingState } from "../../components/States";
import type { ApiOutcome } from "../../lib/api/client";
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

function ModeBadge({ a }: { a: AskAnswer }) {
  if (a.mode === "live")
    return (
      <p className="ask-mode ask-mode--live" data-testid="ask-mode" data-mode="live">
        <strong>Live</strong>: a model picked and ordered these panels; the server validated them against the
        facts.
      </p>
    );
  return (
    <p className="ask-mode ask-mode--replay" data-testid="ask-mode" data-mode="replay">
      <strong>Replay</strong>: {a.reason ? REASON_TEXT[a.reason] : "Dockside built this screen in code"}.
    </p>
  );
}

export function AskTab() {
  const t = useTrade();
  const [question, setQuestion] = useState("");
  const [pending, setPending] = useState(false);
  const [outcome, setOutcome] = useState<ApiOutcome<AskAnswer> | null>(null);

  const ask = async (q: string) => {
    const text = q.trim();
    if (!text || pending) return;
    setQuestion(text);
    setPending(true);
    try {
      setOutcome(await t.api.ask(t.tradeId, text));
    } finally {
      setPending(false);
    }
  };
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void ask(question);
  };

  return (
    <div className="ask" data-testid="ask-tab">
      <form className="ask-form" onSubmit={onSubmit} aria-label="Ask about this trade">
        <Field
          id="ask-question"
          label="Your question"
          help="Your role comes from your session, not from what you type. Up to 500 characters."
        >
          {(aria) => (
            <input
              {...aria}
              type="text"
              value={question}
              maxLength={MAX_QUESTION}
              onChange={(e) => setQuestion(e.target.value)}
              autoComplete="off"
            />
          )}
        </Field>
        <div className="btn-row">
          <button type="submit" className="btn btn--primary" disabled={pending || question.trim() === ""}>
            Ask
          </button>
        </div>
        <fieldset className="ask-examples">
          <legend>Try a question</legend>
          <div className="btn-row">
            {DEMO_QUESTIONS.map((q) => (
              <button key={q} type="button" className="btn" disabled={pending} onClick={() => void ask(q)}>
                {q}
              </button>
            ))}
          </div>
        </fieldset>
      </form>
      <div aria-live="polite">
        {pending ? <LoadingState what="the answer" /> : null}
        {!pending && outcome && !outcome.ok ? (
          <FailureState
            failure={outcome.error}
            what="Answer"
            onRetry={() => void ask(question)}
            headingLevel={3}
          />
        ) : null}
        {!pending && outcome?.ok ? (
          <div className="ask-result" data-testid="ask-result" data-role={outcome.data.role}>
            <ModeBadge a={outcome.data} />
            <p className="muted">
              Answering as <strong>{ROLE_TEXT[outcome.data.role].label}</strong>. Facts digest{" "}
              <code>{outcome.data.factsDigest.slice(0, 16)}</code>.
            </p>
            <AskFactsContext.Provider value={{ facts: outcome.data.facts, observedAt: outcome.receivedAt }}>
              <Renderer response={outcome.data.program} library={askLibrary} isStreaming={false} />
            </AskFactsContext.Provider>
          </div>
        ) : null}
      </div>
    </div>
  );
}
