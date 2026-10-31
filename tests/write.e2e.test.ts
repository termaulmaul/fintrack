import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { readFileSync, readdirSync } from "fs";
import { parsePdfBuffer } from "../src/lib/statement-parser";
import { calculateYearsToFire, PORTFOLIO_PROFILES } from "../finance-dashboard.jsx";
import { chromium, type Browser, type Page } from "playwright";

// Write-path E2E. Refuses to run unless the target is a local Supabase stack, so production is never written.
const BASE = process.env.E2E_BASE_URL ?? "";
const SB_URL = process.env.E2E_SUPABASE_URL ?? "";
const SB_KEY = process.env.E2E_SUPABASE_KEY ?? "";
const USER = "admin";
const PASS = process.env.E2E_PASSWORD ?? "";
const LOCAL = /^http:\/\/(127\.0\.0\.1|localhost):\d+/.test(SB_URL);
const ON = Boolean(BASE && PASS && SB_KEY && LOCAL && process.env.E2E_ALLOW_WRITES === "1");
const TIMEOUT = 90_000;
const PDF_9 = new URL("../pdf/MANDIRI_09_Sep.pdf", import.meta.url).pathname;

let browser: Browser;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const idr = (s: string) => Number(s.replace(/\./g, ""));

async function rest(method: string, path: string, body?: unknown): Promise<any[]> {
  const res = await fetch(`${SB_URL}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: SB_KEY,
      Authorization: `Bearer ${SB_KEY}`,
      "Content-Type": "application/json",
      Prefer: "return=representation",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${await res.text()}`);
  const text = await res.text();
  return text ? JSON.parse(text) : [];
}

// PostgREST returns at most 1000 rows per request, so page through the owner's rows.
async function txs(): Promise<any[]> {
  const out: any[] = [];
  for (let from = 0; ; from += 1000) {
    const res = await fetch(`${SB_URL}/rest/v1/transactions?select=*&owner=eq.${USER}&order=created_at.asc,id.asc`, {
      headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, Range: `${from}-${from + 999}` },
    });
    if (!res.ok) throw new Error(`GET transactions -> ${res.status}`);
    const page = await res.json();
    out.push(...page);
    if (page.length < 1000) return out;
  }
}
const cats = () => rest("GET", `categories?select=*&owner=eq.${USER}`);

// Clean slate for admin in the local DB; the app re-seeds default categories on first login.
async function resetAdmin() {
  await rest("DELETE", `transactions?owner=eq.${USER}`);
  await rest("DELETE", `categories?owner=eq.${USER}`);
  await rest("DELETE", `user_budgets?owner=eq.${USER}`);
}

async function newPage(vp = { width: 1440, height: 900 }): Promise<Page> {
  return (await browser.newContext({ viewport: vp })).newPage();
}

async function login(page: Page): Promise<Page> {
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

async function openTab(page: Page, name: string) {
  await page.getByRole("tab", { name }).click();
  await sleep(500);
}

const rowCount = (page: Page) => page.locator('button[title="Edit"]').count();

describe.skipIf(!ON)("FinTrack write-path E2E (local Supabase only)", () => {
  beforeAll(async () => {
    browser = await chromium.launch({ headless: true });
  }, TIMEOUT);

  afterAll(async () => {
    await browser?.close();
    if (ON) await resetAdmin();
  });

  test(
    "add expense: DB row, list row and category/merchant/payment are stored as entered",
    async () => {
      await resetAdmin();
      const page = await login(await newPage());
      await openTab(page, "Transactions");
      await page.getByRole("button", { name: /\+ Add/ }).click();
      await page.locator('input[type="number"]').fill("25000");
      await page.getByPlaceholder("e.g. Makan siang di warung...").fill("E2E makan siang");
      await page.getByPlaceholder("e.g. Alfamart").fill("E2E Warung");
      await page.locator("select").filter({ hasText: "Select..." }).selectOption({ label: "QRIS" });
      await page.getByRole("button", { name: "Add Transaction" }).click();
      await sleep(1500);

      const rows = await txs();
      expect(rows.length).toBe(1);
      expect(rows[0]).toMatchObject({
        description: "E2E makan siang",
        merchant: "E2E Warung",
        type: "expense",
        payment_method: "qris",
        source: "manual",
      });
      expect(Number(rows[0].amount)).toBe(25000);
      expect(await page.innerText("body")).toContain("E2E makan siang");
    },
    TIMEOUT,
  );

  test(
    "add income: DB type is income and All Time total income equals the database",
    async () => {
      await resetAdmin();
      const page = await login(await newPage());
      await openTab(page, "Transactions");
      await page.getByRole("button", { name: /\+ Add/ }).click();
      await page.locator("select").filter({ hasText: "Expense" }).first().selectOption("income");
      await page.locator('input[type="number"]').fill("100000");
      await page.getByPlaceholder("e.g. Makan siang di warung...").fill("E2E gaji");
      await page.getByRole("button", { name: "Add Transaction" }).click();
      await sleep(1500);

      const rows = await txs();
      expect(rows.map((r: any) => r.type)).toEqual(["income"]);
      await openTab(page, "Dashboard");
      await page.getByRole("combobox").selectOption("All Time");
      await sleep(800);
      const shown = idr((await page.innerText("body")).match(/Total Income\s*Rp\s*([\d.]+)/i)![1]);
      expect(shown).toBe(100000);
    },
    TIMEOUT,
  );

  test(
    "edit transaction: changed amount and category are saved to the database",
    async () => {
      await resetAdmin();
      const page = await login(await newPage());
      await rest("POST", "transactions", [
        { id: "e2e-edit-1", owner: USER, date: "2026-10-01", type: "expense", amount: 10000, category: "food", description: "E2E edit me", source: "manual", raw_remarks: "E2E edit me" },
      ]);
      await page.reload();
      await page.getByText("Total Income").waitFor({ timeout: TIMEOUT });
      await openTab(page, "Transactions");
      await page.locator('button[title="Edit"]').first().click();
      await page.locator('input[type="number"]').fill("30000");
      const form = page.getByPlaceholder("e.g. Makan siang di warung...").locator("xpath=ancestor::*[.//select][1]");
      await form.locator("select").filter({ hasText: "Belanja & Keperluan" }).selectOption("shopping");
      await page.getByRole("button", { name: "Update Transaction" }).click();
      await sleep(1500);

      const [row] = await txs();
      expect(Number(row.amount)).toBe(30000);
      expect(row.category).toBe("shopping");
    },
    TIMEOUT,
  );

  test(
    "delete transaction through the confirmation dialog removes the database row",
    async () => {
      await resetAdmin();
      const page = await login(await newPage());
      await rest("POST", "transactions", [
        { id: "e2e-del-1", owner: USER, date: "2026-10-02", type: "expense", amount: 5000, category: "food", description: "E2E delete me", source: "manual", raw_remarks: "E2E delete me" },
      ]);
      await page.reload();
      await page.getByText("Total Income").waitFor({ timeout: TIMEOUT });
      await openTab(page, "Transactions");
      await page.locator('button[title="Delete"]').first().click();
      await page.getByRole("button", { name: "Delete", exact: true }).click();
      await sleep(1500);

      expect((await txs()).length).toBe(0);
    },
    TIMEOUT,
  );

  test(
    "bulk delete removes every selected row",
    async () => {
      await resetAdmin();
      const page = await login(await newPage());
      await rest("POST", "transactions", [
        { id: "e2e-bulk-1", owner: USER, date: "2026-10-03", type: "expense", amount: 1000, category: "food", description: "E2E bulk 1", source: "manual", raw_remarks: "E2E bulk 1" },
        { id: "e2e-bulk-2", owner: USER, date: "2026-10-04", type: "expense", amount: 2000, category: "food", description: "E2E bulk 2", source: "manual", raw_remarks: "E2E bulk 2" },
        { id: "e2e-bulk-3", owner: USER, date: "2026-10-05", type: "expense", amount: 3000, category: "food", description: "E2E bulk 3", source: "manual", raw_remarks: "E2E bulk 3" },
      ]);
      await page.reload();
      await page.getByText("Total Income").waitFor({ timeout: TIMEOUT });
      await openTab(page, "Transactions");
      const boxes = page.locator('input[type="checkbox"]');
      await boxes.nth(1).check();
      await boxes.nth(2).check();
      await page.getByRole("button", { name: /Delete 2/ }).click();
      await sleep(400);
      const confirm = page.getByRole("button", { name: "Delete", exact: true });
      if (await confirm.count()) await confirm.click();
      await sleep(1500);

      const left = await txs();
      expect(left.map((r: any) => r.description)).toEqual(["E2E bulk 1"]);
    },
    TIMEOUT,
  );

  test(
    "filters narrow the list to the same rows the database returns",
    async () => {
      await resetAdmin();
      const page = await login(await newPage());
      await rest("POST", "transactions", [
        { id: "e2e-f-1", owner: USER, date: "2026-10-06", type: "expense", amount: 10000, category: "food", description: "E2E filter A", payment_method: "QRIS", source: "manual", raw_remarks: "E2E filter A" },
        { id: "e2e-f-2", owner: USER, date: "2026-10-07", type: "income", amount: 50000, category: "other_inc", description: "E2E filter B", payment_method: "Bank Transfer", source: "manual", raw_remarks: "E2E filter B" },
        { id: "e2e-f-3", owner: USER, date: "2026-10-08", type: "expense", amount: 20000, category: "shopping", description: "E2E filter C", payment_method: "Kartu Debit", source: "manual", raw_remarks: "E2E filter C" },
      ]);
      await page.reload();
      await page.getByText("Total Income").waitFor({ timeout: TIMEOUT });
      await openTab(page, "Transactions");
      const all = await txs();

      await page.locator("select").filter({ hasText: "All Types" }).selectOption("income");
      await sleep(400);
      expect(await rowCount(page)).toBe(all.filter((r: any) => r.type === "income").length);

      await page.locator("select").filter({ hasText: "All Types" }).selectOption("all");
      await page.locator("select").filter({ hasText: "All Categories" }).selectOption("shopping");
      await sleep(400);
      expect(await rowCount(page)).toBe(all.filter((r: any) => r.category === "shopping").length);

      await page.locator("select").filter({ hasText: "All Categories" }).selectOption("all");
      await page.locator("select").filter({ hasText: "All Payment Methods" }).selectOption({ label: "QRIS" });
      await sleep(400);
      expect(await rowCount(page)).toBe(all.filter((r: any) => r.payment_method === "QRIS").length);

      await page.locator("select").filter({ hasText: "All Payment Methods" }).selectOption("all");
      await page.getByPlaceholder(/Search description/).fill("filter C");
      await sleep(400);
      expect(await rowCount(page)).toBe(1);
    },
    TIMEOUT,
  );

  test(
    "CSV export has a header plus one line per transaction",
    async () => {
      await resetAdmin();
      const page = await login(await newPage());
      await rest("POST", "transactions", [
        { id: "e2e-csv-1", owner: USER, date: "2026-10-09", type: "expense", amount: 4000, category: "food", description: "E2E csv a", source: "manual", raw_remarks: "E2E csv a" },
        { id: "e2e-csv-2", owner: USER, date: "2026-10-10", type: "income", amount: 6000, category: "other_inc", description: "E2E csv b", source: "manual", raw_remarks: "E2E csv b" },
      ]);
      await page.reload();
      await page.getByText("Total Income").waitFor({ timeout: TIMEOUT });
      await openTab(page, "Transactions");
      const [download] = await Promise.all([
        page.waitForEvent("download"),
        page.getByRole("button", { name: /CSV/ }).click(),
      ]);
      const text = await Bun.file(await download.path()!).text();
      const lines = text.trim().split("\n");
      expect(lines.length).toBe(3);
      expect(lines[1]).toContain("E2E csv");
    },
    TIMEOUT,
  );

  test(
    "add category and edit its name: both saved to the database",
    async () => {
      await resetAdmin();
      const page = await login(await newPage());
      await openTab(page, "Categories");
      await page.getByRole("button", { name: /\+ Add Category/ }).click();
      await page.locator("input:not([type]):visible").first().fill("E2E Kategori");
      await page.getByRole("button", { name: "Add", exact: true }).click();
      await sleep(1200);
      const added = (await cats()).find((c: any) => c.name === "E2E Kategori");
      expect(added?.type).toBe("expense");

      await page.locator('button[title="Edit category"]').last().click();
      await page.locator("input:not([type]):visible").first().fill("E2E Kategori Ubah");
      await page.getByRole("button", { name: "Save", exact: true }).click();
      await sleep(1200);
      expect((await cats()).some((c: any) => c.name === "E2E Kategori Ubah")).toBe(true);
    },
    TIMEOUT,
  );

  test(
    "living-cost item added on the dashboard is stored and changes the standard budget",
    async () => {
      await resetAdmin();
      const page = await login(await newPage());
      await page.getByRole("button", { name: /Rincian Standar Biaya Hidup/ }).click();
      await page.getByRole("button", { name: /Tambah Biaya Baru/ }).click();
      await page.getByPlaceholder("Contoh: Makan Siang Harian / MRT PP / Kos").fill("E2E Biaya");
      await page.getByPlaceholder("Contoh: 30000").fill("100000");
      await page.getByRole("button", { name: "Simpan Biaya" }).click();
      await sleep(1500);

      const [budget] = await rest("GET", `user_budgets?select=budget_data&owner=eq.${USER}`);
      expect(JSON.stringify(budget?.budget_data ?? {})).toContain("E2E Biaya");
      await page.reload();
      await page.getByText("Total Income").waitFor({ timeout: TIMEOUT });
      await page.getByRole("button", { name: /Rincian Standar Biaya Hidup/ }).click();
      expect(await page.innerText("body")).toContain("E2E Biaya");
    },
    TIMEOUT,
  );

  test(
    "lifestyle Lean scales the living-cost target to 75% of Standard",
    async () => {
      await resetAdmin();
      const page = await login(await newPage());
      const target = () => page.evaluate(() => (document.body.textContent ?? "").match(/Biaya Hidup Bulanan Target\s*Rp\s*([\d.]+)/)?.[1] ?? "");
      const standard = idr(await target());
      await page.getByRole("button", { name: /^Lean/ }).click();
      await sleep(500);
      expect(idr(await target())).toBe(Math.round(standard * 0.75));
    },
    TIMEOUT,
  );

  test(
    "real asset value saved in the dashboard shows the correct progress against the freedom target",
    async () => {
      await resetAdmin();
      const page = await login(await newPage());
      await page.getByRole("spinbutton", { name: "Update aset riil" }).fill("5000000");
      await page.getByRole("button", { name: "Simpan Aset" }).click();
      await sleep(500);
      await page.reload();
      await page.getByText("Total Income").waitFor({ timeout: TIMEOUT });
      const body = await page.innerText("body");
      const freedom = idr(body.match(/Freedom Target\s*Rp\s*([\d.]+)/i)![1]);
      const pct = Number(body.match(/Progres Aset[\s\S]{0,200}?(\d+\.\d)%/i)?.[1] ?? NaN);
      expect(body).toMatch(/Rp\s*5\.000\.000/);
      expect(Math.round((5000000 / freedom) * 1000) / 10).toBeCloseTo(pct, 1);
    },
    TIMEOUT,
  );

  test(
    "living-cost items: add, edit and delete change the standard total by amount x quantity",
    async () => {
      await resetAdmin();
      const page = await login(await newPage());
      const total = async () => idr((await page.innerText("body")).match(/Rincian Standar Biaya Hidup Pokok \(Rp\s*([\d.]+)\/bln\)/i)![1]);
      await page.getByRole("button", { name: /Rincian Standar Biaya Hidup/ }).click();
      await sleep(400);
      const base = await total();

      await page.getByRole("button", { name: /Tambah Biaya Baru/ }).click();
      await page.getByPlaceholder("Contoh: Makan Siang Harian / MRT PP / Kos").fill("E2E Biaya Dua");
      await page.getByPlaceholder("Contoh: 30000").fill("50000");
      await page.getByRole("button", { name: "Simpan Biaya" }).click();
      await sleep(600);
      expect(await total()).toBe(base + 50000 * 20);

      await page.getByRole("button", { name: /✏️ Edit$/ }).last().click();
      await page.getByPlaceholder("Contoh: 30000").fill("60000");
      await page.getByRole("button", { name: "Simpan Biaya" }).click();
      await sleep(600);
      expect(await total()).toBe(base + 60000 * 20);

      // the item delete uses a native window.confirm
      page.once("dialog", (d) => d.accept());
      await page.getByRole("button", { name: /🗑️ Hapus$/ }).last().click();
      await sleep(800);
      expect(await total()).toBe(base);
    },
    TIMEOUT,
  );

  test(
    "Basis Biaya switches the living-cost target between Standar and the average of actual spending",
    async () => {
      await resetAdmin();
      const page = await login(await newPage());
      await rest("POST", "transactions", [
        { id: "e2e-basis-1", owner: USER, date: "2026-10-03", type: "expense", amount: 300000, category: "food", description: "E2E basis a", source: "manual", raw_remarks: "E2E basis a" },
      ]);
      await page.reload();
      await page.getByText("Total Income").waitFor({ timeout: TIMEOUT });
      await page.waitForLoadState("networkidle");
      const text = async () => (await page.innerText("body")).replace(/\s+/g, " ");
      const read = async (re: RegExp) => idr((await text()).match(re)![1]);
      // the average appears once the data requests finish; poll until it is non-zero
      let avg = 0;
      for (let i = 0; i < 60 && avg <= 0; i++) { await sleep(250); avg = await read(/Rata-Rata Mutasi Rp ([\d.]+)/i); }
      expect(avg).toBeGreaterThan(0);
      await page.getByRole("button", { name: /Rata-Rata Mutasi/ }).click();
      // the target card recalculates after the click; poll until it reflects the average
      let target = NaN;
      for (let i = 0; i < 60 && target !== avg; i++) { await sleep(250); target = await read(/Biaya Hidup Target \(Rp ([\d.]+)\)/i); }
      expect(target).toBe(avg);
    },
    TIMEOUT,
  );

  test(
    "This Year totals equal the database sums for 2026",
    async () => {
      await resetAdmin();
      const page = await login(await newPage());
      await rest("POST", "transactions", [
        { id: "e2e-y-1", owner: USER, date: "2026-03-01", type: "income", amount: 700000, category: "other_inc", description: "E2E year in", source: "manual", raw_remarks: "E2E year in" },
        { id: "e2e-y-2", owner: USER, date: "2026-04-01", type: "expense", amount: 200000, category: "food", description: "E2E year out", source: "manual", raw_remarks: "E2E year out" },
        { id: "e2e-y-3", owner: USER, date: "2025-12-31", type: "income", amount: 999000, category: "other_inc", description: "E2E last year", source: "manual", raw_remarks: "E2E last year" },
      ]);
      await page.reload();
      await page.getByText("Total Income").waitFor({ timeout: TIMEOUT });
      await page.getByRole("combobox").selectOption("This Year");
      await sleep(800);
      const body = await page.innerText("body");
      const rows = await txs();
      const year = rows.filter((r: any) => r.date.startsWith("2026"));
      expect(idr(body.match(/Total Income\s*Rp\s*([\d.]+)/i)![1])).toBe(year.filter((r: any) => r.type === "income").reduce((a: number, r: any) => a + Number(r.amount), 0));
      expect(idr(body.match(/Total Expense\s*Rp\s*([\d.]+)/i)![1])).toBe(year.filter((r: any) => r.type === "expense").reduce((a: number, r: any) => a + Number(r.amount), 0));
    },
    TIMEOUT,
  );

  test(
    "adding a transaction without an amount is rejected and stores nothing",
    async () => {
      await resetAdmin();
      const page = await login(await newPage());
      await openTab(page, "Transactions");
      await page.getByRole("button", { name: /\+ Add/ }).click();
      await page.getByPlaceholder("e.g. Makan siang di warung...").fill("E2E tanpa jumlah");
      await page.getByRole("button", { name: "Add Transaction" }).click();
      await sleep(1200);
      expect((await txs()).length).toBe(0);
    },
    TIMEOUT,
  );

  test(
    "Parse Statement on pasted text previews the parsed rows without saving",
    async () => {
      await resetAdmin();
      const page = await login(await newPage());
      await openTab(page, "Import");
      await page.getByPlaceholder(/Paste your bank statement text here/).fill("01/01/2024 -150.000,00 8.850.000,00 Alfamart sembako\n03/01/2024 -75.000,00 8.775.000,00 INDOSAT IOH");
      await page.getByRole("button", { name: /Parse Statement/ }).click();
      // pasted text goes straight to the confirm button (no review step)
      const confirmBtn = page.getByRole("button", { name: /Import \d+ Transactions/ });
      await confirmBtn.waitFor({ timeout: TIMEOUT });
      expect(await confirmBtn.innerText()).toContain("Import 2 Transactions");
      expect((await txs()).length).toBe(0);
    },
    TIMEOUT,
  );

  test(
    "category edit changes type and icon and saves them to the database",
    async () => {
      await resetAdmin();
      const page = await login(await newPage());
      await openTab(page, "Categories");
      await page.locator('button[title="Edit category"]').first().click();
      const name = await page.locator("input:not([type]):visible").first().inputValue();
      await page.locator("select").first().selectOption("income");
      await page.locator("input:not([type]):visible").nth(1).fill("🧪");
      await page.getByRole("button", { name: "Save", exact: true }).click();
      await sleep(1200);
      const saved = (await cats()).find((c: any) => c.name === name);
      expect(saved).toMatchObject({ type: "income", icon: "🧪" });
    },
    TIMEOUT,
  );

  test(
    "category edit changes color and saves it to the database",
    async () => {
      await resetAdmin();
      const page = await login(await newPage());
      await openTab(page, "Categories");
      await page.locator('button[title="Edit category"]').first().click();
      const name = await page.locator("input:not([type]):visible").first().inputValue();
      await page.locator('input[type="color"]:visible').fill("#22c55e");
      await page.getByRole("button", { name: "Save", exact: true }).click();
      await sleep(1200);
      const saved = (await cats()).find((c: any) => c.name === name);
      expect(saved?.color).toBe("#22c55e");
    },
    TIMEOUT,
  );

  test(
    "a changed category color is used by the Dashboard expense chart",
    async () => {
      await resetAdmin();
      const page = await login(await newPage());
      const food = (await cats()).find((c: any) => c.id === "food");
      await rest("POST", "transactions", [
        { id: "e2e-chart-1", owner: USER, date: "2026-10-05", type: "expense", amount: 50000, category: "food", description: "E2E chart", source: "manual", raw_remarks: "E2E chart" },
      ]);
      await page.reload();
      await page.getByText("Total Income").waitFor({ timeout: TIMEOUT });
      await page.waitForLoadState("networkidle");
      const sectorFills = async () => {
        await page.locator("path.recharts-sector").first().waitFor({ timeout: TIMEOUT }); // Recharts draws after its container is measured
        return page.locator("path.recharts-sector").evaluateAll((els) => els.map((e) => e.getAttribute("fill")));
      };
      const before = await sectorFills();
      expect(before.length).toBe(1);
      expect(before[0]).not.toBe("#22c55e");

      await openTab(page, "Categories");
      // innermost card that holds this name and its edit button (the grid ancestor also contains the name)
      const card = `//div[.//div[normalize-space()="${food.name}"] and .//button[@title="Edit category"]]`;
      await page.locator(`xpath=${card}[not(.//div[.//div[normalize-space()="${food.name}"]][.//button[@title="Edit category"]])]//button[@title="Edit category"]`).click();
      await page.locator('input[type="color"]:visible').fill("#22c55e");
      await page.getByRole("button", { name: "Save", exact: true }).click();
      await sleep(1200);

      await openTab(page, "Dashboard");
      await page.waitForLoadState("networkidle");
      expect(await sectorFills()).toEqual(["#22c55e"]);
    },
    TIMEOUT,
  );

  test(
    "each portfolio strategy: allocation amounts, monthly yields and passive income follow the profile formulas",
    async () => {
      await resetAdmin();
      const page = await login(await newPage());
      const text = async () => (await page.innerText("body")).replace(/\u00a0/g, " ");
      for (const profile of Object.values(PORTFOLIO_PROFILES)) {
        const label = profile.name.replace(/^\S+\s/, "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        await page.getByRole("button", { name: new RegExp(label) }).first().click();
        await sleep(500);
        const body = await text();
        const target = idr(body.match(/Freedom Target\s*Rp\s*([\d.]+)/i)![1]);
        const passive = idr(body.match(/Passive Income Portofolio\s*Rp\s*([\d.]+)/i)![1]);
        expect(body).toMatch(new RegExp(`${(profile.netReturn * 100).toFixed(1)}%\\s*net compound`));
        const rows = [...body.matchAll(/(\d+)%\s*Rp\s*([\d.]+)\s*APR\s*([\d.]+)%\s*·\s*\+Rp\s*([\d.]+)\/bln/g)];
        expect(rows.length).toBe(profile.allocation.length);
        let monthlySum = 0;
        for (const [i, [, pct, amount, apr, monthly]] of rows.entries()) {
          const asset = profile.allocation[i];
          expect(Number(pct)).toBe(Math.round(asset.weight * 100));
          expect(Math.abs(idr(amount) - Math.round(target * asset.weight))).toBeLessThanOrEqual(1);
          expect(Number(apr)).toBeCloseTo(asset.returnRate * 100, 5);
          expect(Math.abs(idr(monthly) - Math.round((idr(amount) * asset.returnRate) / 12))).toBeLessThanOrEqual(1);
          monthlySum += idr(monthly);
        }
        expect(Math.abs(passive - monthlySum)).toBeLessThanOrEqual(3);
      }
    },
    TIMEOUT,
  );

  test(
    "USD target equals the freedom target divided by the USD/IDR rate shown in the assumptions",
    async () => {
      await resetAdmin();
      const page = await login(await newPage());
      await page.getByRole("button", { name: /Asumsi SWR/ }).click();
      await sleep(500);
      const body = (await page.innerText("body")).replace(/\u00a0/g, " ");
      const freedom = idr(body.match(/Freedom Target\s*Rp\s*([\d.]+)/i)![1]);
      const kurs = Number(body.match(/USD\/IDR Kurs\s*([\d.,]+)/i)![1].replace(/\./g, "").replace(",", "."));
      const usd = Number(body.match(/USD:\s*\$([\d.,]+)/)![1].replace(/,/g, ""));
      expect(kurs).toBeGreaterThan(0);
      expect(Math.abs(usd - Math.round(freedom / kurs))).toBeLessThanOrEqual(1);
    },
    TIMEOUT,
  );

  test(
    "FIRE target, 6-month buffer and projected years match the published formulas",
    async () => {
      await resetAdmin();
      const page = await login(await newPage());
      await page.getByRole("spinbutton", { name: "Update aset riil" }).fill("5000000");
      await page.getByRole("button", { name: "Simpan Aset" }).click();
      await sleep(500);
      await page.reload();
      await page.getByText("Total Income").waitFor({ timeout: TIMEOUT });
      await sleep(800);
      const body = await page.innerText("body");
      const monthly = idr(body.match(/Biaya Hidup Bulanan Target\s*Rp\s*([\d.]+)/i)![1]);
      const freedom = idr(body.match(/Freedom Target\s*Rp\s*([\d.]+)/i)![1]);
      const buffer = idr(body.match(/Buffer 6 Bln:\s*Rp\s*([\d.]+)/i)![1]);
      const surplus = idr(body.match(/Surplus Menabung:\s*Rp\s*([\d.]+)/i)![1]);
      const years = Number(body.match(/Proyeksi FIRE:\s*~([\d.]+)\s*Tahun/i)![1]);
      // 4% safe withdrawal rule with 3.5% inflation on the base target
      expect(freedom).toBe(Math.round((monthly * 12) / 0.04 * 1.035));
      expect(buffer).toBe(monthly * 6);
      expect(years).toBeCloseTo(calculateYearsToFire(freedom, 5000000, surplus, 0.127), 1);
    },
    TIMEOUT,
  );

  test(
    "browser import of all 18 PDFs stores the same rows as the parser, row by row",
    async () => {
      await resetAdmin();
      const page = await login(await newPage());
      await openTab(page, "Import");
      const dir = new URL("../pdf/", import.meta.url).pathname;
      const files = [
        ...readdirSync(dir).filter((f) => f.endsWith(".pdf")),
        ...readdirSync(dir + "izza").filter((f) => f.endsWith(".pdf")).map((f) => "izza/" + f),
      ].sort();
      await page.locator('input[type="file"]').first().setInputFiles(files.map((f) => dir + f));
      await page.getByRole("button", { name: /Review & Import \(\d+ Transactions\)/ }).waitFor({ timeout: TIMEOUT });
      await page.getByRole("button", { name: /Review & Import/ }).click();
      await page.getByRole("button", { name: /^✓ Import \d+ Transactions/ }).click();
      await page.getByText("Import Complete").waitFor({ timeout: TIMEOUT });

      // expected: parser output per file, merged so a row repeats only as often as its most-repeated copy
      const key = (t: any) => `${t.date}|${Number(t.amount)}|${t.type}|${t.description}`;
      const best = new Map<string, number>();
      for (const f of files) {
        const r = await parsePdfBuffer(new Uint8Array(readFileSync(dir + f)), f);
        const local = new Map<string, number>();
        for (const t of r.transactions) local.set(key(t), (local.get(key(t)) ?? 0) + 1);
        for (const [k, n] of local) best.set(k, Math.max(best.get(k) ?? 0, n));
      }
      const got = new Map<string, number>();
      for (const r of await txs()) {
        const k = `${r.date}|${Number(r.amount)}|${r.type}|${r.description}`;
        got.set(k, (got.get(k) ?? 0) + 1);
      }
      const storedRows = await txs();
      const diffs: string[] = [];
      for (const k of new Set([...best.keys(), ...got.keys()])) {
        if ((best.get(k) ?? 0) !== (got.get(k) ?? 0)) {
          const [d, a] = k.split("|");
          const twins = storedRows.filter((r: any) => r.date === d && Number(r.amount) === Number(a)).map((r: any) => r.description.slice(0, 50));
          diffs.push(`${k.slice(0, 90)} | stored same date+amount: ${JSON.stringify(twins)}`);
        }
      }
      const byMonth = (rowsOf: Array<{ date: string }>) => rowsOf.reduce((m: Record<string, number>, r) => { const k = r.date.slice(0, 7); m[k] = (m[k] ?? 0) + 1; return m; }, {});
      const expMonths = byMonth([...best.keys()].map((k) => ({ date: k.split("|")[0] })).flatMap((r) => [r]));
      console.log("MONTHS expected(unique keys)", JSON.stringify(expMonths), "stored", JSON.stringify(byMonth(storedRows)));
      const sum = (m: Map<string, number>) => [...m.values()].reduce((a, b) => a + b, 0);
      expect({ expectedRows: sum(best), storedRows: sum(got), differingKeys: diffs.length, sample: diffs.slice(0, 5) }).toEqual({ expectedRows: sum(best), storedRows: sum(best), differingKeys: 0, sample: [] });
    },
    TIMEOUT * 4,
  );

  test(
    "importing MANDIRI_09 stores 19 rows, and re-importing the same file adds none",
    async () => {
      await resetAdmin();
      const page = await login(await newPage());
      await openTab(page, "Import");
      await page.locator('input[type="file"]').first().setInputFiles(PDF_9);
      await page.getByRole("button", { name: /Review & Import \(19 Transactions\)/ }).click();
      await page.getByRole("button", { name: /^✓ Import 19 Transactions/ }).click();
      await page.getByText("Import Complete").waitFor({ timeout: TIMEOUT });
      const first = await txs();
      expect(first.length).toBe(19);

      await page.getByRole("button", { name: "Import More" }).click();
      await page.locator('input[type="file"]').first().setInputFiles(PDF_9);
      await page.getByRole("button", { name: /Review & Import \(19 Transactions\)/ }).click();
      await page.getByRole("button", { name: /^✓ Import/ }).click();
      await sleep(2000);
      expect((await txs()).length).toBe(19);
    },
    TIMEOUT,
  );
});
