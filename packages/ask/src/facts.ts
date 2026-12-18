/*
 * The facts an Ask screen may show. The API builds them from the same trade projection the trade
 * page reads (GET /v1/trades/:id): code computes every figure, state and next step here, and a
 * generated program only refers to them by id. The role comes from the session's relations to the
 * trade, never from the question.
 */

/** Relations in the order that picks the viewer's role (services/api relationsOf). */
export const ASK_ROLES = [
  "BUYER",
  "SUPPLIER",
  "INSPECTOR",
  "RISK_RESOLVER",
  "BUYER_ORG",
  "SUPPLIER_ORG",
] as const;
export type AskRole = (typeof ASK_ROLES)[number];

/** The part of the trade projection the facts read. */
export interface TradeView {
  readonly trade: {
    readonly tradeId: string;
    /** The projection carries a bigint; the JSON response and the facts carry its decimal string. */
    readonly amountYocto: string | bigint;
    readonly network: string;
    readonly asset: { readonly kind: string; readonly network: string };
  };
  readonly viewer: { readonly relations: readonly string[] };
  readonly evidence: { readonly status: string };
  readonly inspection: {
    readonly inspectionId: string;
    readonly decision: string;
    readonly reasonCodes: readonly string[];
  } | null;
  readonly holds: {
    readonly items: readonly {
      readonly holdId: string;
      readonly status: string;
      readonly reasonCode: string;
      readonly issuerRole: string;
      readonly expiresAt: number;
    }[];
  };
  readonly release: {
    readonly liveIntent: { readonly state: string } | null;
    readonly blockers: readonly string[];
  };
  readonly operations: readonly {
    readonly operationId: string;
    readonly kind: string;
    readonly state: string;
  }[];
  readonly frozen: boolean;
}

export const TIMELINE_KEYS = [
  "AGREED",
  "FUNDED",
  "EVIDENCE",
  "INSPECTED",
  "NO_HOLD",
  "APPROVED",
  "PAID",
] as const;
export type TimelineKey = (typeof TIMELINE_KEYS)[number];

export const STEP_IDS = [
  "fund",
  "approve",
  "upload",
  "payout",
  "receipt",
  "inspect",
  "evidence",
  "holds",
  "overview",
] as const;
export type StepId = (typeof STEP_IDS)[number];

/** Each next step opens one existing trade tab. Nothing on the Ask screen signs or submits. */
export const STEP_TAB: Readonly<Record<StepId, string>> = {
  fund: "overview",
  approve: "release",
  upload: "evidence",
  payout: "payout",
  receipt: "payout",
  inspect: "evidence",
  evidence: "evidence",
  holds: "evidence",
  overview: "overview",
};

export const STEP_TEXT: Readonly<Record<StepId, string>> = {
  fund: "Fund the escrow from your own wallet",
  approve: "Review the release and sign it yourself",
  upload: "Upload the documents that are still missing",
  payout: "Check where your payment will go",
  receipt: "Open the signed payment receipt",
  inspect: "Open the inspector workbench and sign your decision",
  evidence: "See which documents are still missing",
  holds: "Review the holds you are bound to resolve",
  overview: "See everything that blocks release",
};

export const TIMELINE_TEXT: Readonly<Record<TimelineKey, string>> = {
  AGREED: "Both parties signed the agreement",
  FUNDED: "Escrow fully funded",
  EVIDENCE: "Evidence complete and attested",
  INSPECTED: "Inspector signed PASS",
  NO_HOLD: "No hold blocks release",
  APPROVED: "Buyer approved the release",
  PAID: "Paid to the supplier",
};

export const ROLE_TEXT: Readonly<Record<AskRole, { readonly label: string; readonly may: string }>> = {
  BUYER: {
    label: "Buyer approver",
    may: "You fund the escrow from your own wallet and sign the release approval yourself.",
  },
  SUPPLIER: {
    label: "Supplier signer",
    may: "You upload the evidence and receive the payment at the payout account both parties signed.",
  },
  INSPECTOR: {
    label: "Named inspector",
    may: "You sign PASS or FAIL over the current evidence. Your decision is one condition for release.",
  },
  RISK_RESOLVER: {
    label: "Risk/policy resolver",
    may: "You set and resolve holds on this trade with your own key.",
  },
  BUYER_ORG: {
    label: "Buyer organization member",
    may: "You can read this trade. Only the bound buyer approver signs for it.",
  },
  SUPPLIER_ORG: {
    label: "Supplier organization member",
    may: "You can read this trade. Only the bound supplier signer signs for it.",
  },
};

export const NEVER_TEXT = "Dockside never signs, approves, releases or refunds for you.";

export interface AskFacts {
  readonly tradeId: string;
  readonly role: { readonly id: "role"; readonly role: AskRole; readonly relations: readonly AskRole[] };
  readonly amount: {
    readonly id: "amount";
    readonly amountYocto: string;
    readonly network: string;
    readonly assetKind: string;
    readonly destinationMasked: string;
  };
  readonly release: {
    readonly id: "release";
    readonly blockers: readonly string[];
    readonly intentState: string | null;
    readonly paid: boolean;
    readonly frozen: boolean;
  };
  readonly inspection: {
    readonly id: "inspection";
    readonly decision: string | null;
    readonly reasonCodes: readonly string[];
  };
  readonly holds: readonly {
    readonly id: string;
    readonly status: string;
    readonly reasonCode: string;
    readonly issuerRole: string;
    readonly expiresAt: number;
  }[];
  readonly timeline: {
    readonly id: "timeline";
    readonly steps: readonly { key: TimelineKey; done: boolean }[];
  };
  readonly nextSteps: readonly { readonly id: StepId; readonly tab: string }[];
}

/** Release-intent states at or after the buyer's approval (@dockside/release). */
const APPROVED_STATES = new Set([
  "DIRECT_TESTNET_AUTHORIZED",
  "FUNDED_AUTHORIZED",
  "SUBMITTING",
  "PROCESSING",
  "UNKNOWN",
  "REVIEW",
  "RECONCILING",
  "ADJUDICATION",
  "PAID",
]);
const APPROVAL_BLOCKERS = [
  "NO_RELEASE_INTENT",
  "VALUE_NOT_LOCKED",
  "APPROVAL_MISSING",
  "APPROVAL_STALE",
  "APPROVAL_EXPIRED",
  "INTENT_EXPIRED",
  "STALE_HOLDS",
];
const EVIDENCE_BLOCKERS = ["MANIFEST_NOT_CURRENT", "STALE_MANIFEST"];

export function primaryRole(relations: readonly string[]): AskRole {
  const role = ASK_ROLES.find((r) => relations.includes(r));
  if (!role) throw new Error("the session has no relation to this trade");
  return role;
}

function nextSteps(role: AskRole, v: TradeView, paid: boolean, evidenceDone: boolean): StepId[] {
  const blockers = v.release.blockers;
  const out: StepId[] = [];
  const has = (codes: readonly string[]) => codes.some((c) => blockers.includes(c));
  if (role === "BUYER") {
    if (paid) out.push("receipt");
    else if (blockers.includes("NOT_FULLY_FUNDED")) out.push("fund");
    else if (has(APPROVAL_BLOCKERS)) out.push("approve");
  }
  if (role === "SUPPLIER") {
    if (paid) out.push("receipt");
    else if (!evidenceDone) out.push("upload");
    else out.push("payout");
  }
  if (role === "INSPECTOR") {
    if (!evidenceDone) out.push("evidence");
    else if (v.inspection?.decision !== "PASS" || blockers.includes("INSPECTION_NOT_PASS"))
      out.push("inspect");
  }
  if (role === "RISK_RESOLVER" && v.holds.items.some((h) => h.status !== "RESOLVED")) out.push("holds");
  out.push("overview");
  return out;
}

/** Facts for one viewer, computed only from the projection and the masked payout account. */
export function buildFacts(v: TradeView, extra: { readonly destinationMasked: string }): AskFacts {
  const relations = ASK_ROLES.filter((r) => v.viewer.relations.includes(r));
  const role = primaryRole(relations);
  const blockers = [...v.release.blockers];
  const intentState = v.release.liveIntent?.state ?? null;
  const paid = intentState === "PAID" || v.operations.some((o) => o.kind === "RELEASE" && o.state === "PAID");
  const holds = v.holds.items
    .filter((h) => h.status !== "RESOLVED")
    .map((h) => ({
      id: h.holdId,
      status: h.status,
      reasonCode: h.reasonCode,
      issuerRole: h.issuerRole,
      expiresAt: h.expiresAt,
    }));
  const evidenceDone =
    v.evidence.status === "COMPLETE" && !EVIDENCE_BLOCKERS.some((c) => blockers.includes(c));
  const done: Record<TimelineKey, boolean> = {
    AGREED: true,
    FUNDED: !blockers.includes("NOT_FULLY_FUNDED"),
    EVIDENCE: evidenceDone,
    INSPECTED: v.inspection?.decision === "PASS" && !blockers.includes("INSPECTION_NOT_PASS"),
    NO_HOLD: holds.length === 0 && !blockers.includes("HOLD_ACTIVE"),
    APPROVED: intentState !== null && APPROVED_STATES.has(intentState),
    PAID: paid,
  };
  return {
    tradeId: v.trade.tradeId,
    role: { id: "role", role, relations },
    amount: {
      id: "amount",
      amountYocto: String(v.trade.amountYocto),
      network: v.trade.network,
      assetKind: v.trade.asset.kind,
      destinationMasked: extra.destinationMasked,
    },
    release: { id: "release", blockers, intentState, paid, frozen: v.frozen },
    inspection: {
      id: "inspection",
      decision: v.inspection?.decision ?? null,
      reasonCodes: [...(v.inspection?.reasonCodes ?? [])],
    },
    holds,
    timeline: { id: "timeline", steps: TIMELINE_KEYS.map((key) => ({ key, done: done[key] })) },
    nextSteps: nextSteps(role, v, paid, evidenceDone).map((id) => ({ id, tab: STEP_TAB[id] })),
  };
}
