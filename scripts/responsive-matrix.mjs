import { chromium } from "playwright";
import { writeFileSync } from "node:fs";

const BASE_URL = "http://localhost:5174";
const VIEWPORTS = [
  [320, 568], [360, 640], [375, 667], [390, 844], [393, 852], [412, 915], [414, 896], [430, 932],
  [768, 1024], [820, 1180], [834, 1112], [912, 1368],
  [1024, 768], [1280, 800], [1366, 768], [1440, 900], [1536, 864], [1728, 1117], [1920, 1080],
];

const PAGE_BUTTONS = ["Dashboard", "Transactions", "Import", "Categories"];

function severityFrom(metrics) {
  if (metrics.overflowX > 0) return "critical";
  if (metrics.offscreenCount > 0) return "high";
  return "none";
}

async function collectMetrics(page, pageName, viewport) {
  return page.evaluate(({ pageName, viewport }) => {
    const [vw, vh] = viewport;
    const doc = document.documentElement;
    const body = document.body;
    const root = document.getElementById("root");
    const header = document.querySelector("header");
    const main = document.querySelector("main");
    const footer = document.querySelector("footer");
    const modal = document.querySelector("[role='dialog']") || [...document.querySelectorAll("div")].find((n) => {
      const s = window.getComputedStyle(n);
      return s.position === "fixed" && s.maxHeight.includes("90");
    });

    const overflowX = Math.max(doc.scrollWidth - vw, body.scrollWidth - vw, 0);
    const bodyOverflowX = Math.max(body.scrollWidth - vw, 0);
    const rootOverflowX = root ? Math.max(root.scrollWidth - vw, 0) : 0;
    const mainOverflowX = main ? Math.max(main.scrollWidth - vw, 0) : 0;

    const candidates = [
      ...document.querySelectorAll("button, input, select, textarea, nav, table, [role='button'], [role='textbox']"),
    ].filter((el) => {
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    });

    const offscreen = candidates.filter((el) => {
      const r = el.getBoundingClientRect();
      const verticallyRelevant = r.bottom > 0 && r.top < vh;
      if (!verticallyRelevant) return false;
      return r.left < -1 || r.right > vw + 1;
    });

    return {
      page: pageName,
      viewport: `${vw}x${vh}`,
      overflowX,
      bodyOverflowX,
      rootOverflowX,
      mainOverflowX,
      headerExists: Boolean(header),
      footerExists: Boolean(footer),
      modalOpen: Boolean(modal),
      offscreenCount: offscreen.length,
      offscreenSample: offscreen.slice(0, 3).map((el) => {
        const r = el.getBoundingClientRect();
        const label = el.getAttribute("aria-label") || el.textContent?.trim() || el.tagName;
        return { label: label?.slice(0, 40), left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom) };
      }),
    };
  }, { pageName, viewport });
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();

  const matrix = [];
  const defects = [];

  for (const viewport of VIEWPORTS) {
    const [width, height] = viewport;
    await page.setViewportSize({ width, height });
    await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });

    const username = page.getByRole("textbox", { name: "Username" });
    const onLoginPage = (await username.count()) > 0;

    // Login page checks (when unauth page is shown)
    if (onLoginPage) {
      const loginMetrics = await collectMetrics(page, "Login", viewport);
      matrix.push({ viewport: `${width}x${height}`, page: "Login", ...loginMetrics, status: severityFrom(loginMetrics) === "none" ? "pass" : "fail" });
      if (severityFrom(loginMetrics) !== "none") {
        defects.push({
          severity: severityFrom(loginMetrics),
          viewport: `${width}x${height}`,
          page: "Login",
          issue: "Overflow/offscreen on login page",
          evidence: loginMetrics,
        });
      }
      await username.fill("admin");
      await page.getByRole("textbox", { name: "Password" }).fill("admin");
      await page.getByRole("button", { name: /Launch Dashboard/ }).click();
      await page.waitForTimeout(180);
    } else {
      matrix.push({ viewport: `${width}x${height}`, page: "Login", status: "pass", note: "Authenticated session reused; login page not shown" });
    }

    for (const pageName of PAGE_BUTTONS) {
      await page.getByRole("button", { name: new RegExp(pageName) }).first().click();
      await page.waitForTimeout(150);
      const metrics = await collectMetrics(page, pageName, viewport);
      matrix.push({ viewport: `${width}x${height}`, page: pageName, ...metrics, status: severityFrom(metrics) === "none" ? "pass" : "fail" });
      if (severityFrom(metrics) !== "none") {
        defects.push({
          severity: severityFrom(metrics),
          viewport: `${width}x${height}`,
          page: pageName,
          issue: "Overflow/offscreen in page layout",
          evidence: metrics,
        });
      }

      // Modal checks
      if (pageName === "Transactions") {
        const addBtn = page.getByRole("button", { name: /\+ Add/ }).first();
        if (await addBtn.isVisible()) {
          await addBtn.click();
          await page.waitForTimeout(120);
          const modalMetrics = await collectMetrics(page, "TransactionsModal", viewport);
          matrix.push({ viewport: `${width}x${height}`, page: "TransactionsModal", ...modalMetrics, status: severityFrom(modalMetrics) === "none" ? "pass" : "fail" });
          if (severityFrom(modalMetrics) !== "none") {
            defects.push({
              severity: severityFrom(modalMetrics),
              viewport: `${width}x${height}`,
              page: "TransactionsModal",
              issue: "Overflow/offscreen in add transaction modal",
              evidence: modalMetrics,
            });
          }
          await page.getByRole("button", { name: "Cancel" }).first().click();
          await page.waitForTimeout(80);
        }
      }

      if (pageName === "Categories") {
        const addCatBtn = page.getByRole("button", { name: /\+ Add Category/ }).first();
        if (await addCatBtn.isVisible()) {
          await addCatBtn.click();
          await page.waitForTimeout(120);
          const modalMetrics = await collectMetrics(page, "CategoriesModal", viewport);
          matrix.push({ viewport: `${width}x${height}`, page: "CategoriesModal", ...modalMetrics, status: severityFrom(modalMetrics) === "none" ? "pass" : "fail" });
          if (severityFrom(modalMetrics) !== "none") {
            defects.push({
              severity: severityFrom(modalMetrics),
              viewport: `${width}x${height}`,
              page: "CategoriesModal",
              issue: "Overflow/offscreen in add category modal",
              evidence: modalMetrics,
            });
          }
          await page.getByRole("button", { name: "Cancel" }).first().click();
          await page.waitForTimeout(80);
        }
      }
    }
  }

  await browser.close();
  const critical = defects.filter((d) => d.severity === "critical");
  const high = defects.filter((d) => d.severity === "high");
  const overall = critical.length ? "fail" : high.length ? "warn" : "pass";
  const payload = { overall, defectsCount: defects.length, criticalCount: critical.length, highCount: high.length, defects, matrix };
  writeFileSync("scripts/responsive-matrix-result.clean.json", JSON.stringify(payload, null, 2));
  console.log(JSON.stringify({ overall: payload.overall, defectsCount: payload.defectsCount, criticalCount: payload.criticalCount, highCount: payload.highCount }));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
