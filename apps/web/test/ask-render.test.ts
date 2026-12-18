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

const { AskFactsContext, askLibrary, placeBlocks } = await import("../src/screens/trade/ask-library");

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

  it("puts the answer head first, the note right under it, then the record blocks", () => {
    const html = render(["BUYER"], "What should I do next?");
    const hero = html.indexOf('data-testid="answer-hero"');
    const note = html.indexOf('class="ask-note');
    const release = html.indexOf('data-testid="ask-release"');
    expect(hero).toBeGreaterThan(-1);
    expect(note).toBeGreaterThan(hero);
    expect(release).toBeGreaterThan(note);
    expect(html).toContain('data-layout="split"');
    expect(html).toContain("Answer for the buyer approver");
  });

  it("states where release stands in the answer head from the facts alone", () => {
    const blocked = render(["SUPPLIER"], "Where is my payment?");
    expect(blocked).toContain('data-release-state="warning"');
    expect(blocked).toContain("Release blocked: 2 conditions");
    expect(blocked).not.toContain("Paid, confirmed");
    const paid = render(["SUPPLIER"], "Where is my payment?", {
      release: { liveIntent: { state: "PAID" }, blockers: [] },
    });
    expect(paid).toContain('data-release-state="positive"');
    expect(paid).toContain("Paid, confirmed by the contract");
    expect(paid).not.toMatch(/<button/);
    const clear = render(["SUPPLIER"], "Where is my payment?", {
      release: { liveIntent: null, blockers: [] },
    });
    expect(clear).toContain('data-release-state="neutral"');
    expect(clear).toContain("Not paid yet, nothing blocks release");
  });

  it("marks the first unfinished payment step as the current one", () => {
    const html = render(["SUPPLIER"], "Where is my payment?");
    const current = html.match(/<li[^>]*aria-current="step"[^>]*>/g) ?? [];
    expect(current).toHaveLength(1);
    expect(current[0]).toContain('data-done="false"');
  });

  it("places blocks without adding or dropping any, keeping the program's order in each group", () => {
    const n = (typeName: string) => ({ type: "element", typeName, props: {}, partial: false });
    const blocks = [n("NextStep"), n("ReleaseStatus"), n("Note"), n("AmountCard"), n("HoldNotice")];
    const placed = placeBlocks(blocks);
    expect(placed.layout).toBe("split");
    expect(placed.notes.map((b) => (b as { typeName: string }).typeName)).toEqual(["Note"]);
    expect(placed.wide.map((b) => (b as { typeName: string }).typeName)).toEqual([
      "ReleaseStatus",
      "HoldNotice",
    ]);
    expect(placed.compact.map((b) => (b as { typeName: string }).typeName)).toEqual([
      "NextStep",
      "AmountCard",
    ]);
    expect(placeBlocks([n("InspectionResult"), n("NextStep")]).layout).toBe("strip");
    expect(placeBlocks([n("HoldNotice"), n("ReleaseStatus")]).layout).toBe("stack");
    expect(placeBlocks(undefined)).toEqual({ notes: [], wide: [], compact: [], layout: "strip" });
  });
});
