import { createLibrary, defineComponent } from "@openuidev/lang-core";
import { z } from "zod";

/*
 * The Ask screen vocabulary without renderers. The API (prompt, parser, validator) imports this
 * file, and the web app's React renderers reuse the same schemas, so the model, the validator and
 * the browser agree on one list of components.
 *
 * Every component except Note takes references only. The host looks each reference up in the
 * facts the API computed from the trade projection, so the model never writes a figure, an
 * account or a state. There are no actions at all: NextStep is a plain link to a fixed screen.
 */

export const NOTE_TONES = ["info", "warn", "ok"] as const;
export type NoteTone = (typeof NOTE_TONES)[number];

export const MAX_TITLE_CHARS = 80;
export const MAX_NOTE_CHARS = 180;
export const MAX_BLOCKS = 5;

export const noteProps = z.object({
  text: z
    .string()
    .describe(
      "One plain sentence for this person, at most 180 characters, no digits, amounts, names or links",
    ),
  tone: z.enum(NOTE_TONES).optional().describe("info, warn or ok"),
});

export const roleSummaryProps = z.object({
  roleId: z.string().describe("The role reference from the request"),
});

export const releaseStatusProps = z.object({
  releaseId: z.string().describe("The release reference from the request"),
});

export const inspectionResultProps = z.object({
  inspectionId: z.string().describe("The inspection reference from the request"),
});

export const paymentTimelineProps = z.object({
  timelineId: z.string().describe("The payment timeline reference from the request"),
});

export const holdNoticeProps = z.object({
  holdIds: z.array(z.string()).describe("Hold references from the request, most urgent first"),
});

export const amountCardProps = z.object({
  amountId: z.string().describe("The amount reference from the request"),
});

export const nextStepProps = z.object({
  stepId: z
    .string()
    .describe("One next-step reference from the request; the host links it to a fixed screen"),
});

export const DESCRIPTIONS = {
  Answer: "The single root of an answer. Holds one to five blocks in reading order, the most useful first.",
  Note: "One short sentence of guidance for this person. Never repeats figures, states or names.",
  RoleSummary: "Who this person is on the trade, what they may do and what Dockside never does for them.",
  ReleaseStatus: "Whether the escrow can release now, and each condition that still blocks it.",
  InspectionResult: "The named inspector's signed decision and its reason codes, or that none is signed yet.",
  PaymentTimeline: "The steps from agreement to payment, each marked done or waiting by the host.",
  HoldNotice: "Holds that stop release, with the host's reason and expiry for each.",
  AmountCard: "The escrowed amount, its network and the masked payout account.",
  NextStep: "A link to the fixed Dockside screen where this person takes their next step themselves.",
} as const;

const RoleSummarySpec = defineComponent({
  name: "RoleSummary",
  description: DESCRIPTIONS.RoleSummary,
  props: roleSummaryProps,
  component: null,
});
const ReleaseStatusSpec = defineComponent({
  name: "ReleaseStatus",
  description: DESCRIPTIONS.ReleaseStatus,
  props: releaseStatusProps,
  component: null,
});
const InspectionResultSpec = defineComponent({
  name: "InspectionResult",
  description: DESCRIPTIONS.InspectionResult,
  props: inspectionResultProps,
  component: null,
});
const PaymentTimelineSpec = defineComponent({
  name: "PaymentTimeline",
  description: DESCRIPTIONS.PaymentTimeline,
  props: paymentTimelineProps,
  component: null,
});
const HoldNoticeSpec = defineComponent({
  name: "HoldNotice",
  description: DESCRIPTIONS.HoldNotice,
  props: holdNoticeProps,
  component: null,
});
const AmountCardSpec = defineComponent({
  name: "AmountCard",
  description: DESCRIPTIONS.AmountCard,
  props: amountCardProps,
  component: null,
});
const NextStepSpec = defineComponent({
  name: "NextStep",
  description: DESCRIPTIONS.NextStep,
  props: nextStepProps,
  component: null,
});
const NoteSpec = defineComponent({
  name: "Note",
  description: DESCRIPTIONS.Note,
  props: noteProps,
  component: null,
});

export const answerProps = z.object({
  title: z
    .string()
    .describe("Short heading for this person's answer: plain words, no digits, names or amounts"),
  blocks: z
    .array(
      z.union([
        RoleSummarySpec.ref,
        ReleaseStatusSpec.ref,
        InspectionResultSpec.ref,
        PaymentTimelineSpec.ref,
        HoldNoticeSpec.ref,
        AmountCardSpec.ref,
        NextStepSpec.ref,
        NoteSpec.ref,
      ]),
    )
    .describe("One to five blocks in reading order, at most one of each component"),
});

const AnswerSpec = defineComponent({
  name: "Answer",
  description: DESCRIPTIONS.Answer,
  props: answerProps,
  component: null,
});

export const COMPONENT_NAMES = [
  "Answer",
  "RoleSummary",
  "ReleaseStatus",
  "InspectionResult",
  "PaymentTimeline",
  "HoldNotice",
  "AmountCard",
  "NextStep",
  "Note",
] as const;
export type ComponentName = (typeof COMPONENT_NAMES)[number];

/** Renderer-free library: prompt generation and the JSON schema for the parser. */
export const askSpec = createLibrary({
  root: "Answer",
  components: [
    AnswerSpec,
    RoleSummarySpec,
    ReleaseStatusSpec,
    InspectionResultSpec,
    PaymentTimelineSpec,
    HoldNoticeSpec,
    AmountCardSpec,
    NextStepSpec,
    NoteSpec,
  ],
});
