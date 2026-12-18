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
import { createContext, useContext } from "react";
import { Link } from "../../app/router";
import { StatusBadge } from "../../components/Status";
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

const Answer = defineComponent({
  name: "Answer",
  description: DESCRIPTIONS.Answer,
  props: answerProps,
  component: function AnswerView({ props, renderNode }) {
    return (
      <section className="ask-answer" aria-labelledby="ask-answer-title" data-testid="ask-answer">
        <h3 id="ask-answer-title">{props.title}</h3>
        {renderNode(props.blocks)}
      </section>
    );
  },
});

const Note = defineComponent({
  name: "Note",
  description: DESCRIPTIONS.Note,
  props: noteProps,
  component: function NoteView({ props }) {
    return <p className={`ask-note ask-note--${props.tone ?? "info"}`}>{props.text}</p>;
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
      <section className="ask-block" data-testid="ask-role" data-role={h.facts.role.role}>
        <h4>Your role</h4>
        <p>
          <strong>{role.label}</strong>, taken from your signed-in session and the trade's bound parties.
        </p>
        <p>{role.may}</p>
        <p className="muted">{NEVER_TEXT}</p>
      </section>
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
      <section className="ask-block" data-testid="ask-release" data-paid={String(r.paid)}>
        <h4>Release status</h4>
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
        {r.frozen ? <p className="ask-note ask-note--warn">An incident froze this trade.</p> : null}
        {r.blockers.length === 0 ? (
          <p>No condition blocks release right now (source: release readiness).</p>
        ) : (
          <ul className="checklist">
            {r.blockers.map((b) => (
              <li key={b} data-blocker={b}>
                <code>{b}</code> {BLOCKERS[b]?.text ?? "Condition reported by the backend."}
              </li>
            ))}
          </ul>
        )}
      </section>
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
      <section className="ask-block" data-testid="ask-inspection">
        <h4>Inspection</h4>
        {i.decision ? (
          <p>
            <StatusBadge
              dimension="inspectionDecision"
              value={i.decision}
              source={SOURCE}
              observedAt={h.observedAt}
            />
            {i.reasonCodes.length ? (
              <>
                {" "}
                Reason codes: <code>{i.reasonCodes.join(", ")}</code>
              </>
            ) : null}
          </p>
        ) : (
          <p>No inspector decision is signed over the current evidence yet.</p>
        )}
      </section>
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
    return (
      <section className="ask-block" data-testid="ask-timeline" data-paid={String(h.facts.release.paid)}>
        <h4>From agreement to payment</h4>
        <ol className="checklist ask-timeline">
          {h.facts.timeline.steps.map((s) => (
            <li key={s.key} data-step={s.key} data-done={String(s.done)}>
              <span className={s.done ? "ask-mark ask-mark--done" : "ask-mark"}>
                {s.done ? "Done" : "Waiting"}
              </span>{" "}
              {TIMELINE_TEXT[s.key]}
            </li>
          ))}
        </ol>
        {h.facts.release.paid ? <p>Contract confirmed the payment.</p> : null}
      </section>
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
      <section className="ask-block" data-testid="ask-holds">
        <h4>Holds that stop release</h4>
        <ul className="checklist">
          {holds.map((x) => (
            <li key={x.id} data-hold={x.id}>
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
            </li>
          ))}
        </ul>
      </section>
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
      <section className="ask-block" data-testid="ask-amount">
        <h4>Escrowed amount</h4>
        <p>
          <Near yocto={a.amountYocto} network={a.network} />
        </p>
        <p className="muted">
          Payout account (masked): <code>{a.destinationMasked}</code>. The payout screen shows it in full to
          the trade's parties.
        </p>
      </section>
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
      <section className="ask-block ask-next" data-testid="ask-next" data-step={step.id}>
        <h4>Your next step</h4>
        <p>
          <Link href={`/trades/${encodeURIComponent(h.facts.tradeId)}/${step.tab}`}>
            {STEP_TEXT[step.id]}
          </Link>
        </p>
        <p className="muted">This opens an existing Dockside screen. Nothing is signed or sent from here.</p>
      </section>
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
