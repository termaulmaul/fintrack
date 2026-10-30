import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium, type Browser, type Page } from "playwright";

// Read-only layout review across phone, tablet and desktop widths. Needs a login (same env as app.e2e).
const BASE = process.env.E2E_BASE_URL ?? "";
const USER = process.env.E2E_USER ?? "";
const PASS = process.env.E2E_PASSWORD ?? "";
const SHOTS = process.env.E2E_SHOTS ?? "";
const ON = Boolean(BASE && USER && PASS);
const TIMEOUT = 90_000;

const VIEWPORTS = [
  { name: "phone-360", width: 360, height: 740 },
  { name: "phone-390", width: 390, height: 844 },
  { name: "tablet-768", width: 768, height: 1024 },
  { name: "laptop-1024", width: 1024, height: 768 },
  { name: "desktop-1440", width: 1440, height: 900 },
  { name: "wide-1920", width: 1920, height: 1080 },
] as const;
const TABS = ["Dashboard", "Transactions", "Import", "Categories"];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let browser: Browser;

// Clipped = an interactive control whose box lies (even partly) outside the viewport.
// Small = a visible button/link under 44px on phones (touch-friendly), 24px elsewhere (WCAG 2.5.8 floor).
const minTarget = (width: number) => (width < 640 ? 44 : 24);
async function audit(page: Page, min: number) {
  return page.evaluate((min: number) => {
    const vw = window.innerWidth;
    const overflow = document.documentElement.scrollWidth - vw;
    const controls = [...document.querySelectorAll("button, a, input, select, textarea")].filter(
      (e) => (e as HTMLElement).offsetParent !== null && (e as HTMLElement).getClientRects().length > 0,
    ) as HTMLElement[];
    const clipped = controls
      .map((e) => ({ r: e.getBoundingClientRect(), label: (e.innerText || e.getAttribute("aria-label") || e.getAttribute("title") || e.tagName).trim().slice(0, 30) }))
      .filter(({ r }) => r.width > 0 && (r.right > vw + 1 || r.left < -1))
      .map(({ label }) => label);
    const small = controls
      .filter((e) => e.tagName === "BUTTON" || e.tagName === "A")
      .map((e) => ({ r: e.getBoundingClientRect(), label: (e.innerText || e.getAttribute("title") || "").trim().slice(0, 24) }))
      .filter(({ r }) => r.width > 0 && (r.width < min || r.height < min))
      .map(({ label }) => label);
    return { overflow, clipped, small, controls: controls.length };
  }, min);
}

async function shot(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: false });
}

describe.skipIf(!ON)("FinTrack responsive review", () => {
  beforeAll(async () => {
    browser = await chromium.launch({ headless: true });
  }, TIMEOUT);

  afterAll(async () => {
    await browser?.close();
  });

  for (const vp of VIEWPORTS) {
    test(
      `login page fits ${vp.name} (${vp.width}px) without overflow or clipped controls`,
      async () => {
        const page = await (await browser.newContext({ viewport: { width: vp.width, height: vp.height } })).newPage();
        await page.goto(BASE);
        await page.getByRole("button", { name: /Launch Dashboard/ }).waitFor({ timeout: TIMEOUT });
        const a = await audit(page, minTarget(vp.width));
        await shot(page, `${vp.name}-login`);
        expect(a.overflow).toBeLessThanOrEqual(1);
        expect(a.clipped).toEqual([]);
        if (vp.width < 640) expect(a.small).toEqual([]);
      },
      TIMEOUT,
    );

    test(
      `every tab fits ${vp.name} (${vp.width}px) without overflow or clipped controls`,
      async () => {
        const page = await (await browser.newContext({ viewport: { width: vp.width, height: vp.height } })).newPage();
        await page.goto(BASE);
        await page.getByRole("textbox", { name: "Username" }).fill(USER);
        await page.getByRole("textbox", { name: "Password" }).fill(PASS);
        await page.getByRole("button", { name: /Launch Dashboard/ }).click();
        await page.getByRole("tab", { name: "Dashboard" }).waitFor({ timeout: TIMEOUT });
        await page.getByText("Total Income").waitFor({ timeout: TIMEOUT });
        const report: Record<string, unknown> = {};
        for (const tab of TABS) {
          await page.getByRole("tab", { name: tab }).click();
          await sleep(600);
          const a = await audit(page, minTarget(vp.width));
          report[tab] = { overflow: a.overflow, clipped: a.clipped.length, small: a.small.length };
          await shot(page, `${vp.name}-${tab}`);
          expect(a.overflow, `${tab} overflows by ${a.overflow}px`).toBeLessThanOrEqual(1);
          expect(a.clipped, `${tab} has clipped controls`).toEqual([]);
          if (vp.width < 640) expect(a.small, `${tab} has small touch targets`).toEqual([]);
        }
        console.log("RESPONSIVE", vp.name, JSON.stringify(report));
      },
      TIMEOUT,
    );
  }
});
