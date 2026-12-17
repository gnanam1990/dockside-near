/**
 * M70 Ask screen renderers: a validated program renders through OpenUI's <Renderer> with
 * isStreaming false, and every figure, state and link comes from the facts the API computed.
 * PAID shows only when the facts say paid; the payout account appears masked; nothing renders a
 * button; an invalid program renders nothing rather than breaking the page.
 */
import { buildFacts, classifyIntent, replayProgram, type TradeView } from "@dockside/ask";
import { Renderer } from "@openuidev/react-lang";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("../src/app/router", async () => {
  const { createElement: h } = await import("react");
  return {
    Link: ({ href, children, ...rest }: { href: string; children: unknown }) =>
      h("a", { ...rest, href }, children as never),
  };
});

const { AskFactsContext, askLibrary } = await import("../src/screens/trade/ask-library");

const TRADE = `trd_${"a".repeat(32)}`;
const view = (relations: string[], over: Partial<TradeView> = {}): TradeView => ({
  trade: {
    tradeId: TRADE,
    amountYocto: "5000000000000000000000000",
    network: "near-testnet",
    asset: { kind: "NEAR_NATIVE", network: "near-testnet" },
  },
  viewer: { relations },
  evidence: { status: "COMPLETE" },
  inspection: { inspectionId: `ins_${"c".repeat(32)}`, decision: "PASS", reasonCodes: [] },
  holds: { items: [] },
  release: { liveIntent: null, blockers: ["NO_RELEASE_INTENT", "APPROVAL_MISSING"] },
  operations: [],
  frozen: false,
  ...over,
});
const MASKED = "acct_0123456789abcdef01234567";

function render(
  relations: string[],
  question: string,
  over: Partial<TradeView> = {},
  program?: string,
): string {
  const facts = buildFacts(view(relations, over), { destinationMasked: MASKED });
  const response = program ?? replayProgram(classifyIntent(question), facts);
  return renderToStaticMarkup(
    createElement(
      AskFactsContext.Provider,
      { value: { facts, observedAt: 0 } },
      createElement(Renderer, { response, library: askLibrary, isStreaming: false }),
    ),
  );
}

describe("M70 Ask renderers", () => {
  it("renders the buyer's next step as a link to the fixed release screen, with host figures", () => {
    const html = render(["BUYER"], "What should I do next?");
    expect(html).toContain("Your next decision as the buyer");
    expect(html).toContain(`href="/trades/${TRADE}/release"`);
    expect(html).toContain("Review the release and sign it yourself");
    expect(html).toContain('data-amount="5000000000000000000000000"');
    expect(html).toContain("APPROVAL_MISSING");
    expect(html).not.toMatch(/<button/);
  });

  it("gives the supplier and the inspector their own screens", () => {
    const supplier = render(["SUPPLIER"], "What should I do next?");
    const inspector = render(["INSPECTOR"], "What should I do next?");
    expect(supplier).toContain('data-testid="ask-timeline"');
    expect(supplier).toContain(`href="/trades/${TRADE}/payout"`);
    expect(inspector).toContain('data-testid="ask-inspection"');
    expect(inspector).not.toContain('data-testid="ask-timeline"');
  });

  it("shows PAID only when the facts say so, and the payout account only masked", () => {
    const waiting = render(["SUPPLIER"], "Where is my payment?");
    expect(waiting).toContain('data-paid="false"');
    expect(waiting).not.toContain("Contract confirmed the payment");
    expect(waiting).toContain(MASKED);
    const paid = render(["SUPPLIER"], "Where is my payment?", {
      release: { liveIntent: { state: "PAID" }, blockers: [] },
    });
    expect(paid).toContain('data-paid="true"');
    expect(paid).toContain("Contract confirmed the payment");
  });

  it("renders nothing for a reference the facts do not hold", () => {
    const html = render(["SUPPLIER"], "", {}, 'root = Answer("Mine", [a])\na = NextStep("approve")');
    expect(html).not.toContain("Review the release");
    expect(html).not.toContain("href=");
  });
});
