# ADR-0033 — Role-aware Ask screens with OpenUI

- Decision status: accepted
- Date: 2026-12-17
- Affected IDs: M70 (Burn The Chat entry); `POST /v1/trades/:id/ask`; the trade workspace's new Ask tab
- Relates to: ADR-0008 (web UI shell), ADR-0032 (trade-document visual system)

## Context

Dockside has four people on one trade (buyer approver, supplier signer, named inspector, risk resolver), and each
needs a different answer to the same question. The trade workspace already shows everything, but across seven tabs.
The OpenUI "Burn The Chat" buildathon asks for generative UI that does real work. Dockside moves money, so the
generated part must not be able to compute a figure, claim a payment or press a button.

## Decision

1. **A shared, renderer-free spec in `packages/ask`.** Eight components (`RoleSummary`, `ReleaseStatus`,
   `InspectionResult`, `PaymentTimeline`, `HoldNotice`, `AmountCard`, `NextStep`, `Note`) under one `Answer` root,
   defined with `@openuidev/lang-core`. The API uses it for the prompt and the parser; the web app reuses the same
   zod schemas with React renderers (`@openuidev/react-lang`).
2. **Facts by code, references by the program.** `buildFacts` turns the existing trade projection
   (`tradeProjection`) into facts: role, amount, release blockers and intent state, inspection, holds, a payment
   timeline and the role's next steps. A program refers to them by id only.
3. **Role from the session.** The route takes the role from `relationsOf(ctx, terms)`, in a fixed order. The
   question cannot change it, and next steps are computed per role.
4. **No actions.** The library declares none. `NextStep` renders a link to an existing tab. The validator rejects
   any action or expression.
5. **JSON, not a stream, in version 1.** The route table returns JSON, so the route answers
   `{mode, reason, intent, role, program, facts, factsDigest}` and the client renders with `isStreaming={false}`.
6. **Replay by default, live by opt-in.** Without `DOCKSIDE_ASK_MODEL_API_KEY` and `DOCKSIDE_ASK_MODEL_NAME` every
   answer is the code-built program. With them, the API calls an OpenAI-compatible endpoint once, validates the
   program with `createParser` plus Dockside's own fail-closed checks, and falls back to the code-built program on
   any failure. Each principal has six live calls a minute, and the process sixty. The three `DOCKSIDE_ASK_MODEL_*`
   variables are part of the strict startup configuration: the credential is redacted from diagnostics, and
   `DOCKSIDE_ASK_MODEL_BASE_URL` must be https (or http on a loopback host), else startup stops. The provider call
   repeats that check, so the credential is never sent in cleartext.

## Alternatives considered

- **Chat answers in text.** Rejected: text can state a wrong amount or "paid", and it does not show the evidence.
- **Let the model write figures and labels.** Rejected: every number in Dockside must come from the contract or the
  journals. The model writes no text at all: the title and the note must each be copied exactly from the fixed
  sentences the code writes for this role and these facts (`allowedText`). A word filter was not enough: "The supplier
  has the money." has no forbidden word, digit or link, yet states a payment the contract never confirmed.
- **Generated buttons that open signing steps.** Rejected for version 1: a link to the existing tab gives the same
  path with no new action surface.
- **Streaming over SSE.** Deferred: it needs a new non-JSON route type in the API router.

## Consequences

- One more workspace package (`@dockside/ask`) and two OpenUI dependencies, pinned at 1.3.0. lang-core's install
  script is ignored; its runtime telemetry is opt-in and never enabled.
- The web bundle grows by the OpenUI runtime.
- A model outage or a bad program degrades to the replay screen, which is labelled as replay.
- Live mode has been tested only against a fake provider.

## Update 2026-12-18: answer-first placement

- **Decision.** The `Answer` renderer places blocks; the program still chooses them. A navy answer head (the harbour
  rail's colour, the screen's one deep block) holds the title, the viewer's role and one release state taken from the
  facts (paid, frozen, blocked with a count, or not paid with nothing blocking). Any `Note` sits directly under it.
  Record blocks (`ReleaseStatus`, `PaymentTimeline`, `HoldNotice`) take an 8-column main column and fact blocks
  (`NextStep`, `AmountCard`, `InspectionResult`, `RoleSummary`) a 4-column side column; with only fact blocks they
  share one row at one height. A container query on the tab, not the viewport, decides the columns. The program's order
  is kept inside each group, and nothing is added to or dropped from it.
- **States.** A skeleton shaped like the answer while the API works (`aria-busy`), a one-line empty state, and on a
  failed request an alert with a retry that keeps the last good answer visible and marked as such. Replay is a neutral
  outline badge with its reason, never the action colour.
- **Alternatives.** Keeping the program's single-column order (rejected: the verdict sat below the fold and the
  wide screen was half empty); letting the model choose columns (rejected: layout is not a fact and adds nothing to
  validate).
- **Consequences.** The release-state badge is host text computed from the facts, like every other figure. Screens
  in `docs/ui/before` and `docs/ui/after` (synthetic trade, replay mode) record the change.
