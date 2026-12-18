/**
 * UI screenshots of the Ask tab for docs/ui (not a gate). Runs only when DOCKSIDE_UI_SHOTS names an
 * output folder, against the same simulated stack as ask.spec.ts, in replay mode (no model key).
 * Every name, account and trade in the pictures is synthetic.
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { createTrade, type StackInfo } from "./flows";
import { control, enroll, openTab, type Person } from "./stack";

const OUT = process.env["DOCKSIDE_UI_SHOTS"] ?? "";
test.skip(OUT === "", "set DOCKSIDE_UI_SHOTS to an output folder to take the docs/ui screenshots");
test.describe.configure({ mode: "serial" });

const QUESTIONS = [
  ["next", "What should I do next?"],
  ["payment", "Where is my payment?"],
  ["blocked", "Why is release blocked?"],
  ["inspection", "Did the inspection pass?"],
] as const;
const WIDTHS = [
  { name: "375", width: 375, height: 812 },
  { name: "1280", width: 1280, height: 800 },
] as const;

let people: Record<"buyer" | "supplier" | "inspector", Person>;
let risk: Person;
let tradeId = "";

async function shot(page: Page, name: string): Promise<void> {
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
  await page.screenshot({ path: join(OUT, `${name}.jpg`), fullPage: true, type: "jpeg", quality: 78 });
}

test.beforeAll(async ({ browser }) => {
  mkdirSync(OUT, { recursive: true });
  const info = await control<StackInfo>("/control/info");
  const buyer = await enroll(browser, "buyer", "BUYER_APPROVER", "Ada Buyer");
  risk = await enroll(browser, "buyer", "RISK_RESOLVER", "Rae Risk");
  const supplier = await enroll(browser, "supplier", "SUPPLIER_SIGNER", "Sol Supplier");
  const inspector = await enroll(browser, "inspector", "INSPECTOR", "Ivo Inspector");
  people = { buyer, supplier, inspector };
  tradeId = await createTrade(
    info,
    { buyer, supplier, inspector, risk },
    { milestone: "ask-shots", amountNear: "5" },
  );
});

test.afterAll(async () => {
  for (const p of [...Object.values(people ?? {}), risk]) await p?.ctx.close();
});

for (const role of ["buyer", "supplier", "inspector"] as const) {
  test(`Ask screenshots for the ${role}`, async () => {
    const page = people[role].page;
    const errors: string[] = [];
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    page.on("pageerror", (e) => errors.push(e.message));
    for (const w of WIDTHS) {
      await page.setViewportSize({ width: w.width, height: w.height });
      await openTab(page, tradeId, "overview");
      await shot(page, `${role}-trade-${w.name}`);
      await openTab(page, tradeId, "ask");
      await shot(page, `${role}-ask-empty-${w.name}`);
      for (const [key, q] of QUESTIONS) {
        await openTab(page, tradeId, "ask");
        await page.getByLabel("Your question").fill(q);
        await page.getByRole("button", { name: "Ask", exact: true }).click();
        await expect(page.getByTestId("ask-result")).toBeVisible();
        await shot(page, `${role}-ask-${key}-${w.name}`);
      }
      await page.emulateMedia({ colorScheme: "dark" });
      await shot(page, `${role}-ask-inspection-dark-${w.name}`);
      await page.emulateMedia({ colorScheme: "light" });
    }
    expect(errors, "console errors on the trade and Ask screens").toEqual([]);
  });
}
