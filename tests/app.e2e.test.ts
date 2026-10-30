import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium, type Browser, type Page } from "playwright";

// Read-only E2E: values come from env so no credentials live in the repo.
const BASE = process.env.E2E_BASE_URL ?? "";
const USER = process.env.E2E_USER ?? "";
const PASS = process.env.E2E_PASSWORD ?? "";
const SB_URL = process.env.E2E_SUPABASE_URL ?? "";
const SB_KEY = process.env.E2E_SUPABASE_KEY ?? "";
const ON = Boolean(BASE && USER && PASS && SB_URL && SB_KEY);
const SHOTS = process.env.E2E_SHOTS ?? "";

const VIEWPORTS = {
  mobile: { width: 390, height: 844 },
  desktop: { width: 1440, height: 900 },
} as const;
const TABS = ["Dashboard", "Transactions", "Import", "Categories"];
const PDF_9 = new URL("../pdf/MANDIRI_09_Sep.pdf", import.meta.url).pathname;
const TIMEOUT = 60_000;

let browser: Browser;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const idr = (s: string) => Number(s.replace(/\./g, ""));

async function rest(table: string, select: string): Promise<any[]> {
  const rows: any[] = [];
  for (let from = 0; ; from += 1000) {
    const res = await fetch(`${SB_URL}/rest/v1/${table}?select=${select}&owner=eq.${USER}`, {
      headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, Range: `${from}-${from + 999}` },
    });
    if (!res.ok) throw new Error(`${table} ${res.status}`);
    const page = await res.json();
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}

async function openApp(vp: { width: number; height: number }): Promise<Page> {
  const ctx = await browser.newContext({ viewport: vp });
  return ctx.newPage();
}

async function loggedIn(vp: { width: number; height: number }): Promise<Page> {
  const page = await openApp(vp);
  await page.goto(BASE);
  await page.getByRole("textbox", { name: "Username" }).fill(USER);
  await page.getByRole("textbox", { name: "Password" }).fill(PASS);
  await page.getByRole("button", { name: /Launch Dashboard/ }).click();
  await page.getByRole("tab", { name: "Dashboard" }).waitFor({ timeout: TIMEOUT });
  await page.getByText("Total Income").waitFor({ timeout: TIMEOUT });
  // numbers render as zero until the data requests finish; wait for them
  await page.waitForLoadState("networkidle");
  return page;
}

async function shot(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
}

// Calendar month containing today (the dashboard's "This Month" default).
function monthRange() {
  const now = new Date();
  const start = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;
  const next = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const end = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}-01`;
  return { start, end };
}

describe.skipIf(!ON)("FinTrack E2E (read-only)", () => {
  beforeAll(async () => {
    browser = await chromium.launch({ headless: true });
  }, TIMEOUT);

  afterAll(async () => {
    await browser?.close();
  });

  test(
    "wrong password is rejected, right password opens the dashboard",
    async () => {
      const page = await openApp(VIEWPORTS.desktop);
      await page.goto(BASE);
      await page.getByRole("textbox", { name: "Username" }).fill(USER);
      await page.getByRole("textbox", { name: "Password" }).fill("salah-banget");
      await page.getByRole("button", { name: /Launch Dashboard/ }).click();
      await page.getByText("Kredensial salah").waitFor({ timeout: TIMEOUT });

      await page.getByRole("textbox", { name: "Password" }).fill(PASS);
      await page.getByRole("button", { name: /Launch Dashboard/ }).click();
      await page.getByRole("tab", { name: "Dashboard" }).waitFor({ timeout: TIMEOUT });
      expect(await page.evaluate(() => localStorage.getItem("fintrack_user"))).toBe(USER);
    },
    TIMEOUT,
  );

  test(
    "All Time income, expense, net and footer count equal the database",
    async () => {
      const page = await loggedIn(VIEWPORTS.desktop);
      await page.getByRole("combobox").selectOption("All Time");
      await sleep(800);
      const body = await page.innerText("body"); // innerText keeps the value apart from the next element
      const income = idr(body.match(/Total Income\s*Rp\s*([\d.]+)/i)![1]);
      const expense = idr(body.match(/Total Expense\s*Rp\s*([\d.]+)/i)![1]);
      const footer = idr(body.match(/([\d.]+) transactions · Supabase synced/)![1]);

      const txs = await rest("transactions", "type,amount,date,category");
      const sum = (t: string) => txs.filter((r) => r.type === t).reduce((a, r) => a + Number(r.amount), 0);
      expect(income).toBe(sum("income"));
      expect(expense).toBe(sum("expense"));
      expect(footer).toBe(txs.length);
    },
    TIMEOUT,
  );

  test(
    "This Month expense per category equals the database grouped by category",
    async () => {
      const page = await loggedIn(VIEWPORTS.desktop);
      const { start, end } = monthRange();
      const cats = await rest("categories", "id,name");
      const nameById = new Map(cats.map((c) => [c.id, c.name]));
      const txs = (await rest("transactions", "type,amount,date,category")).filter(
        (r) => r.type === "expense" && r.date >= start && r.date < end,
      );
      const expected = new Map<string, number>();
      for (const r of txs) {
        const name = nameById.get(r.category) ?? r.category;
        expected.set(name, (expected.get(name) ?? 0) + Number(r.amount));
      }

      if (expected.size > 0) await page.waitForSelector('[title^="Klik untuk filter transaksi kategori"]', { timeout: TIMEOUT });
      const shown = await page.locator('[title^="Klik untuk filter transaksi kategori"]').evaluateAll((els) =>
        els.map((el) => ({
          name: el.getAttribute("title")!.replace("Klik untuk filter transaksi kategori ", ""),
          text: (el as HTMLElement).innerText,
        })),
      );
      const got = new Map(shown.map((s) => [s.name, idr(s.text.match(/Rp\s*([\d.]+)/)![1])]));
      expect(got.size).toBe(expected.size);
      for (const [name, amount] of expected) expect(got.get(name)).toBe(amount);
    },
    TIMEOUT,
  );

  test(
    "This Month transaction badge equals the database count for the month",
    async () => {
      const page = await loggedIn(VIEWPORTS.desktop);
      const { start, end } = monthRange();
      const txs = await rest("transactions", "date");
      const expected = txs.filter((r) => r.date >= start && r.date < end).length;
      const badge = (await page.innerText("body")).match(/(\d[\d.]*) txs/)![1];
      expect(idr(badge)).toBe(expected);
    },
    TIMEOUT,
  );

  test(
    "every category in the database is listed on the Categories tab",
    async () => {
      const page = await loggedIn(VIEWPORTS.desktop);
      await page.getByRole("tab", { name: "Categories" }).click();
      await sleep(500);
      const body = await page.evaluate(() => document.body.textContent ?? "");
      const cats = await rest("categories", "name");
      for (const c of cats) expect(body).toContain(c.name);
    },
    TIMEOUT,
  );

  test(
    "import preview parses MANDIRI_09 to 19 rows without saving",
    async () => {
      const page = await loggedIn(VIEWPORTS.desktop);
      await page.getByRole("tab", { name: "Import" }).click();
      await page.locator('input[type="file"]').first().setInputFiles(PDF_9);
      const review = page.getByRole("button", { name: /Review & Import \(\d+ Transactions\)/ });
      await review.waitFor({ timeout: TIMEOUT });
      expect(await review.innerText()).toContain("(19 Transactions)");
    },
    TIMEOUT,
  );

  test(
    "This Month net cashflow equals income minus expense from the database",
    async () => {
      const page = await loggedIn(VIEWPORTS.desktop);
      const { start, end } = monthRange();
      const inMonth = (await rest("transactions", "type,amount,date")).filter((r) => r.date >= start && r.date < end);
      const total = (t: string) => inMonth.filter((r) => r.type === t).reduce((a, r) => a + Number(r.amount), 0);
      // the card can still show the previous value right after the data requests finish; poll until it settles
      const expected = total("income") - total("expense");
      let net = NaN;
      for (let i = 0; i < 60 && net !== expected; i++) {
        await sleep(250);
        const shown = (await page.innerText("body")).match(/Net Cashflow\s*(-?Rp\s*-?[\d.]+)/i)?.[1];
        if (shown) net = (shown.includes("-") ? -1 : 1) * idr(shown.match(/[\d.]+/)![0]);
      }
      expect(net).toBe(expected);
    },
    TIMEOUT,
  );

  for (const [name, vp] of Object.entries(VIEWPORTS)) {
    test(
      `no horizontal overflow on every tab at ${name} (${vp.width}px)`,
      async () => {
        const page = await loggedIn(vp);
        for (const tab of TABS) {
          await page.getByRole("tab", { name: tab }).click();
          await sleep(400);
          const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
          expect(overflow, `${tab} overflows by ${overflow}px`).toBeLessThanOrEqual(1);
          await shot(page, `${name}-${tab}`);
        }
      },
      TIMEOUT,
    );
  }
});
