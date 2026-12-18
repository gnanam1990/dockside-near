import "../../lib/openui-private";
import {
  type AskFacts,
  amountCardProps,
  answerProps,
  DESCRIPTIONS,
  holdNoticeProps,
  inspectionResultProps,
  NEVER_TEXT,
  nextStepProps,
  noteProps,
  paymentTimelineProps,
  ROLE_TEXT,
  releaseStatusProps,
  roleSummaryProps,
  STEP_TEXT,
  TIMELINE_TEXT,
} from "@dockside/ask";
import { createLibrary, defineComponent } from "@openuidev/react-lang";
import { ArrowRight } from "lucide-react";
import { createContext, type ReactNode, useContext } from "react";
import { Link } from "../../app/router";
import { StatusIcon } from "../../components/Icon";
import { StatusBadge } from "../../components/Status";
import type { IconName } from "../../lib/status";
import { formatUtc } from "../../lib/format";
import { BLOCKERS, Near } from "./common";

/*
 * React renderers for the Ask spec (@dockside/ask). A program carries references only; each
 * component looks its figures up in AskFactsContext, which the API computed from the trade
 * projection. A reference the facts do not hold renders nothing. No component has a button or an
 * action: NextStep is a link to an existing trade tab, where the person signs for themselves.
 */

export interface AskHost {
  readonly facts: AskFacts;
  /** When the API computed the facts (status badges show their source and time). */
  readonly observedAt: number;
}

export const AskFactsContext = createContext<AskHost | null>(null);
const useHost = () => useContext(AskFactsContext);
const SOURCE = "trade projection (Ask facts)";

/*
 * Placement (UI-SPEC §6, answer first): the Answer head states the verdict, any Note sits directly
 * under it, then wide record blocks (release, timeline, holds) take the main column and compact
 * fact blocks (next step, amount, inspection, role) the side column. With only one kind of block
 * the blocks share one row (compact) or one column (wide). The program's order is kept inside
 * each group; nothing is added or dropped.
 */
const WIDE = new Set(["ReleaseStatus", "PaymentTimeline", "HoldNotice"]);

type Node = { readonly typeName?: unknown };
const typeOf = (n: unknown): string =>
  n && typeof n === "object" && typeof (n as Node).typeName === "string" ? String((n as Node).typeName) : "";

export function placeBlocks(blocks: unknown): {
  notes: unknown[];
  wide: unknown[];
  compact: unknown[];
  layout: "split" | "strip" | "stack";
} {
  const list = Array.isArray(blocks) ? blocks : [];
  const notes = list.filter((b) => typeOf(b) === "Note");
  const wide = list.filter((b) => WIDE.has(typeOf(b)));
  const compact = list.filter((b) => typeOf(b) !== "Note" && !WIDE.has(typeOf(b)));
  const layout = wide.length && compact.length ? "split" : wide.length ? "stack" : "strip";
  return { notes, wide, compact, layout };
}

/** One word and icon for where release stands, from the facts alone (never from the model). */
function releaseState(f: AskFacts): { tone: string; icon: IconName; label: string } {
  const r = f.release;
  if (r.paid) return { tone: "positive", icon: "paid", label: "Paid, confirmed by the contract" };
  if (r.frozen) return { tone: "negative", icon: "locked", label: "Frozen by an incident" };
  if (r.blockers.length > 0) {
    const n = r.blockers.length;
    return {
      tone: "warning",
      icon: "blocked",
      label: `Release blocked: ${n} condition${n === 1 ? "" : "s"}`,
    };
  }
  return { tone: "neutral", icon: "pending", label: "Not paid yet, nothing blocks release" };
}

const Answer = defineComponent({
  name: "Answer",
  description: DESCRIPTIONS.Answer,
  props: answerProps,
  component: function AnswerView({ props, renderNode }) {
    const h = useHost();
    const { notes, wide, compact, layout } = placeBlocks(props.blocks);
    const state = h ? releaseState(h.facts) : null;
    return (
      <section className="ask-answer" aria-labelledby="ask-answer-title" data-testid="ask-answer">
        <header className="ask-hero" data-testid="answer-hero">
          {h ? (
            <p className="ask-hero__over">
              Answer for the {ROLE_TEXT[h.facts.role.role].label.toLowerCase()}
            </p>
          ) : null}
          <h3 id="ask-answer-title">{props.title}</h3>
          {h && state ? (
            <p className="ask-hero__meta">
              <span className={`status tone-${state.tone}`} data-release-state={state.tone}>
                <StatusIcon name={state.icon} className="status__icon" />
                <span className="status__label">{state.label}</span>
              </span>
              <span className="ask-hero__trade">
                Trade <code className="ask-hero__code">{h.facts.tradeId}</code>
              </span>
            </p>
          ) : null}
        </header>
        {notes.length ? <div className="ask-notes">{renderNode(notes)}</div> : null}
        <div className={`ask-body ask-body--${layout}`} data-layout={layout}>
          {wide.length ? <div className="ask-main">{renderNode(wide)}</div> : null}
          {compact.length ? <div className="ask-side">{renderNode(compact)}</div> : null}
        </div>
      </section>
    );
  },
});

const NOTE_LOOK: Record<"info" | "warn" | "ok", { icon: IconName; word: string }> = {
  info: { icon: "review", word: "Note:" },
  warn: { icon: "blocked", word: "Important:" },
  ok: { icon: "complete", word: "Confirmed:" },
};

/** A ruled ledger box with an overline label, like the trade document's fact boxes. */
function Block({
  label,
  testId,
  className,
  children,
  ...data
}: {
  label: string;
  testId: string;
  className?: string;
  children: ReactNode;
  [data: `data-${string}`]: string | undefined;
}) {
  return (
    <section className={`ask-block${className ? ` ${className}` : ""}`} data-testid={testId} {...data}>
      <h4 className="ask-block__label">{label}</h4>
      {children}
    </section>
  );
}

const Note = defineComponent({
  name: "Note",
  description: DESCRIPTIONS.Note,
  props: noteProps,
  component: function NoteView({ props }) {
    const tone = props.tone ?? "info";
    const look = NOTE_LOOK[tone];
    return (
      <p className={`ask-note ask-note--${tone}`} data-tone={tone}>
        <StatusIcon name={look.icon} className="ask-note__icon" />
        <span>
          <strong className="ask-note__word">{look.word}</strong> {props.text}
        </span>
      </p>
    );
  },
});

const RoleSummary = defineComponent({
  name: "RoleSummary",
  description: DESCRIPTIONS.RoleSummary,
  props: roleSummaryProps,
  component: function RoleSummaryView({ props }) {
    const h = useHost();
    if (!h || h.facts.role.id !== props.roleId) return null;
    const role = ROLE_TEXT[h.facts.role.role];
    return (
      <Block label="Your role" testId="ask-role" data-role={h.facts.role.role}>
        <p className="ask-figure ask-figure--text">{role.label}</p>
        <p>{role.may}</p>
        <p className="ask-meta">
          Taken from your signed-in session and the trade's bound parties. {NEVER_TEXT}
        </p>
      </Block>
    );
  },
});

const ReleaseStatus = defineComponent({
  name: "ReleaseStatus",
  description: DESCRIPTIONS.ReleaseStatus,
  props: releaseStatusProps,
  component: function ReleaseStatusView({ props }) {
    const h = useHost();
    if (!h || h.facts.release.id !== props.releaseId) return null;
    const r = h.facts.release;
    return (
      <Block label="Release status" testId="ask-release" data-paid={String(r.paid)}>
        {r.paid ? (
          <p>
            <StatusBadge
              dimension="releaseIntentState"
              value="PAID"
              source={SOURCE}
              observedAt={h.observedAt}
            />{" "}
            Contract confirmed the payment.
          </p>
        ) : r.intentState ? (
          <p>
            Release intent:{" "}
            <StatusBadge
              dimension="releaseIntentState"
              value={r.intentState}
              source={SOURCE}
              observedAt={h.observedAt}
            />
          </p>
        ) : (
          <p>No release intent holds the value yet.</p>
        )}
        {r.frozen ? (
          <p className="ask-note ask-note--warn">
            <StatusIcon name="locked" className="ask-note__icon" />
            <span>
              <strong className="ask-note__word">Frozen:</strong> An incident froze this trade.
            </span>
          </p>
        ) : null}
        {r.blockers.length === 0 ? (
          <p className="ask-meta">No condition blocks release right now (source: release readiness).</p>
        ) : (
          <ul className="ask-rows" aria-label="Conditions that block release">
            {r.blockers.map((b) => (
              <li key={b} data-blocker={b} className="ask-row">
                <StatusIcon name="blocked" className="ask-row__icon ask-row__icon--warning" />
                <span className="ask-row__text">
                  {BLOCKERS[b]?.text ?? "Condition reported by the backend."}
                  <code className="ask-row__code">{b}</code>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Block>
    );
  },
});

const InspectionResult = defineComponent({
  name: "InspectionResult",
  description: DESCRIPTIONS.InspectionResult,
  props: inspectionResultProps,
  component: function InspectionResultView({ props }) {
    const h = useHost();
    if (!h || h.facts.inspection.id !== props.inspectionId) return null;
    const i = h.facts.inspection;
    return (
      <Block label="Inspection" testId="ask-inspection">
        {i.decision ? (
          <>
            <p>
              <StatusBadge
                dimension="inspectionDecision"
                value={i.decision}
                source={SOURCE}
                observedAt={h.observedAt}
              />
            </p>
            {i.reasonCodes.length ? (
              <p className="ask-meta">
                Reason codes: <code>{i.reasonCodes.join(", ")}</code>
              </p>
            ) : null}
          </>
        ) : (
          <p className="ask-empty-fact">
            <StatusIcon name="not-run" className="ask-row__icon" />
            <span>No inspector decision is signed over the current evidence yet.</span>
          </p>
        )}
      </Block>
    );
  },
});

const PaymentTimeline = defineComponent({
  name: "PaymentTimeline",
  description: DESCRIPTIONS.PaymentTimeline,
  props: paymentTimelineProps,
  component: function PaymentTimelineView({ props }) {
    const h = useHost();
    if (!h || h.facts.timeline.id !== props.timelineId) return null;
    const steps = h.facts.timeline.steps;
    const current = steps.findIndex((s) => !s.done);
    const done = steps.filter((s) => s.done).length;
    return (
      <Block label="From agreement to payment" testId="ask-timeline" data-paid={String(h.facts.release.paid)}>
        <p className="ask-meta">
          {done} of {steps.length} steps done.
        </p>
        <ol className="ask-timeline">
          {steps.map((s, i) => {
            const state = s.done ? "done" : i === current ? "current" : "waiting";
            return (
              <li
                key={s.key}
                data-step={s.key}
                data-done={String(s.done)}
                data-state={state}
                className={`ask-step ask-step--${state}`}
                aria-current={state === "current" ? "step" : undefined}
              >
                <span className="ask-step__dot">
                  <StatusIcon name={s.done ? "complete" : i === current ? "pending" : "not-run"} />
                </span>
                <span className="ask-step__text">
                  {TIMELINE_TEXT[s.key]}
                  <span className="ask-mark">{s.done ? "Done" : "Waiting"}</span>
                </span>
              </li>
            );
          })}
        </ol>
        {h.facts.release.paid ? <p>Contract confirmed the payment.</p> : null}
      </Block>
    );
  },
});

const HoldNotice = defineComponent({
  name: "HoldNotice",
  description: DESCRIPTIONS.HoldNotice,
  props: holdNoticeProps,
  component: function HoldNoticeView({ props }) {
    const h = useHost();
    if (!h) return null;
    const holds = props.holdIds.flatMap((id) => h.facts.holds.filter((x) => x.id === id));
    if (holds.length === 0) return null;
    return (
      <Block label="Holds that stop release" testId="ask-holds" className="ask-block--holds">
        <ul className="ask-rows">
          {holds.map((x) => (
            <li key={x.id} data-hold={x.id} className="ask-row">
              <StatusIcon name="hold" className="ask-row__icon ask-row__icon--warning" />
              <span className="ask-row__text">
                <StatusBadge
                  dimension="holdState"
                  value={x.status}
                  source={SOURCE}
                  observedAt={h.observedAt}
                  compact
                />{" "}
                <code>{x.reasonCode}</code> set by{" "}
                {x.issuerRole === "RISK_RESOLVER" ? "the risk resolver" : "policy"}, expires{" "}
                {formatUtc(x.expiresAt)}
              </span>
            </li>
          ))}
        </ul>
      </Block>
    );
  },
});

const AmountCard = defineComponent({
  name: "AmountCard",
  description: DESCRIPTIONS.AmountCard,
  props: amountCardProps,
  component: function AmountCardView({ props }) {
    const h = useHost();
    if (!h || h.facts.amount.id !== props.amountId) return null;
    const a = h.facts.amount;
    return (
      <Block label="Escrowed amount" testId="ask-amount">
        <p className="ask-figure">
          <Near yocto={a.amountYocto} network={a.network} />
        </p>
        <p className="ask-meta">
          Payout account (masked): <code className="ask-wrap">{a.destinationMasked}</code>. The payout screen
          shows it in full to the trade's parties.
        </p>
      </Block>
    );
  },
});

const NextStep = defineComponent({
  name: "NextStep",
  description: DESCRIPTIONS.NextStep,
  props: nextStepProps,
  component: function NextStepView({ props }) {
    const h = useHost();
    const step = h?.facts.nextSteps.find((s) => s.id === props.stepId);
    if (!h || !step) return null;
    return (
      <Block label="Your next step" testId="ask-next" className="ask-next" data-step={step.id}>
        <p>
          <Link
            className="btn btn--primary ask-next__link"
            href={`/trades/${encodeURIComponent(h.facts.tradeId)}/${step.tab}`}
          >
            <span>{STEP_TEXT[step.id]}</span>
            <ArrowRight aria-hidden="true" focusable="false" size={18} strokeWidth={1.75} />
          </Link>
        </p>
        <p className="ask-meta">
          This opens an existing Dockside screen. Nothing is signed or sent from here.
        </p>
      </Block>
    );
  },
});

export const askLibrary = createLibrary({
  root: "Answer",
  components: [
    Answer,
    RoleSummary,
    ReleaseStatus,
    InspectionResult,
    PaymentTimeline,
    HoldNotice,
    AmountCard,
    NextStep,
    Note,
  ],
});
