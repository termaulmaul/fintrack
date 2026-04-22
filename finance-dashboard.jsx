import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import {
  LineChart, Line, BarChart, Bar, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer
} from "recharts";
import { financeRepository } from "./src/repositories/financeRepository";

// ============================================================
// DATA TYPES (as JSDoc for runtime clarity)
// ============================================================
/**
 * @typedef {'income'|'expense'} TxType
 * @typedef {'manual'|'pdf-import'} TxSource
 * @typedef {{ id:string, date:string, type:TxType, amount:number, category:string,
 *   subcategory?:string, description:string, merchant?:string, rawRemarks?:string,
 *   source:TxSource, importSessionId?:string, runningBalance?:number,
 *   accountNumber?:string, bankName?:string, referenceNumber?:string,
 *   createdAt:string, updatedAt:string }} Transaction
 * @typedef {{ id:string, name:string, type:TxType, color:string, icon:string }} Category
 */

// ============================================================
// CONSTANTS & DEFAULTS
// ============================================================
const DEFAULT_EXPENSE_CATEGORIES = [
  { id: "food", name: "Food & Groceries", type: "expense", color: "#f97316", icon: "🍔" },
  { id: "transport", name: "Transport", type: "expense", color: "#3b82f6", icon: "🚗" },
  { id: "bills", name: "Bills & Utilities", type: "expense", color: "#8b5cf6", icon: "⚡" },
  { id: "shopping", name: "Shopping", type: "expense", color: "#ec4899", icon: "🛍️" },
  { id: "health", name: "Health", type: "expense", color: "#10b981", icon: "💊" },
  { id: "subscriptions", name: "Subscriptions", type: "expense", color: "#6366f1", icon: "📱" },
  { id: "transfer", name: "Transfer Out", type: "expense", color: "#64748b", icon: "↗️" },
  { id: "fees", name: "Bank Fees", type: "expense", color: "#ef4444", icon: "💳" },
  { id: "cash", name: "Cash Withdrawal", type: "expense", color: "#a78bfa", icon: "💵" },
  { id: "entertainment", name: "Entertainment", type: "expense", color: "#f59e0b", icon: "🎮" },
  { id: "education", name: "Education", type: "expense", color: "#06b6d4", icon: "📚" },
  { id: "other_exp", name: "Other", type: "expense", color: "#6b7280", icon: "📦" },
];
const DEFAULT_INCOME_CATEGORIES = [
  { id: "salary", name: "Salary", type: "income", color: "#22c55e", icon: "💼" },
  { id: "transfer_in", name: "Transfer In", type: "income", color: "#84cc16", icon: "↙️" },
  { id: "cashback", name: "Cashback", type: "income", color: "#fbbf24", icon: "💰" },
  { id: "refund", name: "Refund", type: "income", color: "#34d399", icon: "↩️" },
  { id: "sales", name: "Sales", type: "income", color: "#38bdf8", icon: "🛒" },
  { id: "bonus", name: "Bonus", type: "income", color: "#a3e635", icon: "🎁" },
  { id: "other_inc", name: "Other Income", type: "income", color: "#4ade80", icon: "💡" },
];

const ALL_DEFAULT_CATEGORIES = [...DEFAULT_EXPENSE_CATEGORIES, ...DEFAULT_INCOME_CATEGORIES];

// Auto-categorization rules
const CATEGORIZATION_RULES = [
  { patterns: [/transfer dari/i, /^dari /i, /bi fast dari/i, /masuk dari/i], category: "transfer_in", type: "income" },
  { patterns: [/transfer ke/i, /bi fast ke/i, /keluar ke/i], category: "transfer", type: "expense" },
  { patterns: [/pembayaran qr/i, /qris/i], category: "shopping", type: "expense" },
  { patterns: [/shopee/i, /tokopedia/i, /lazada/i, /blibli/i, /bukalapak/i, /itemku/i], category: "shopping", type: "expense" },
  { patterns: [/gopay/i, /ovo/i, /dana/i, /doku/i, /ipaymu/i, /linkaja/i], category: "bills", type: "expense" },
  { patterns: [/indosat/i, /telkomsel/i, /xl /i, /tri /i, /ioh/i, /by\.u/i], category: "bills", type: "expense" },
  { patterns: [/pln /i, /listrik/i, /pdam/i, /gas bumi/i], category: "bills", type: "expense" },
  { patterns: [/alfamart/i, /indomaret/i, /sembako/i, /warung/i, /bakery/i, /coffee/i, /restoran/i, /makan/i, /cafe/i], category: "food", type: "expense" },
  { patterns: [/guardian/i, /apotek/i, /kimia farma/i, /klinik/i, /rs /i, /rumah sakit/i], category: "health", type: "expense" },
  { patterns: [/biaya administrasi/i, /biaya transaksi/i, /transfer fee/i, /admin fee/i], category: "fees", type: "expense" },
  { patterns: [/penarikan tunai/i, /tarik tunai/i, /atm/i, /cash withdrawal/i], category: "cash", type: "expense" },
  { patterns: [/cashback/i, /shopback/i, /refund/i, /pengembalian/i, /kembali/i], category: "cashback", type: "income" },
  { patterns: [/gaji/i, /salary/i, /payroll/i, /thr/i], category: "salary", type: "income" },
  { patterns: [/netflix/i, /spotify/i, /youtube premium/i, /disney/i, /vidio/i], category: "subscriptions", type: "expense" },
  { patterns: [/grab/i, /gojek/i, /ojek/i, /taxi/i, /transjakarta/i, /kereta/i, /bus /i], category: "transport", type: "expense" },
  { patterns: [/udemy/i, /coursera/i, /spp/i, /uang sekolah/i, /buku/i], category: "education", type: "expense" },
];

function autoCategorize(remarks, amount) {
  const type = amount >= 0 ? "income" : "expense";
  for (const rule of CATEGORIZATION_RULES) {
    if (rule.patterns.some(p => p.test(remarks))) {
      return { category: rule.category, confidence: 0.85 };
    }
  }
  return { category: type === "income" ? "other_inc" : "other_exp", confidence: 0.3 };
}

// ============================================================
// UTILITIES
// ============================================================
function formatIDR(n) {
  return new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(n);
}

function parseIDRAmount(str) {
  return parseFloat(str.replace(/\./g, "").replace(",", ".")) || 0;
}

const MONTH_MAP = {
  jan: "01",
  feb: "02",
  mar: "03",
  apr: "04",
  mei: "05",
  may: "05",
  jun: "06",
  jul: "07",
  agu: "08",
  ags: "08",
  aug: "08",
  sep: "09",
  okt: "10",
  oct: "10",
  nov: "11",
  des: "12",
  dec: "12",
};

function parseDateToken(raw) {
  const slash = raw.match(/^(\d{2})[/-](\d{2})[/-](\d{4})$/);
  if (slash) return `${slash[3]}-${slash[2]}-${slash[1]}`;
  const month = raw.match(/^(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})$/);
  if (!month) return null;
  const mm = MONTH_MAP[month[2].toLowerCase()];
  if (!mm) return null;
  return `${month[3]}-${mm}-${String(month[1]).padStart(2, "0")}`;
}

function fingerprint(tx) {
  return `${tx.date}|${tx.amount}|${(tx.rawRemarks || tx.description || "").toLowerCase().trim().slice(0, 40)}`;
}

function uid() {
  return `tx-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function useViewport() {
  const [width, setWidth] = useState(() => (typeof window === "undefined" ? 1280 : window.innerWidth));
  useEffect(() => {
    const onResize = () => setWidth(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  return width;
}

function monthKey(dateStr) {
  return dateStr.slice(0, 7);
}

function monthLabel(key) {
  const [y, m] = key.split("-");
  return new Date(+y, +m - 1, 1).toLocaleDateString("id-ID", { month: "short", year: "2-digit" });
}

function ChartTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div style={{ background: "#1e293b", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 10, padding: "10px 14px", fontSize: 13 }}>
      <div style={{ color: "#94a3b8", marginBottom: 6 }}>{label}</div>
      {payload.map(p => (
        <div key={p.name} style={{ color: p.color, fontWeight: 600 }}>
          {p.name}: {formatIDR(p.value)}
        </div>
      ))}
    </div>
  );
}

function CategorySection({ cats, title }) {
  return (
    <div>
      <h3 style={{ fontSize: 14, color: "#64748b", margin: "0 0 12px", textTransform: "uppercase", letterSpacing: "0.08em" }}>{title}</h3>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: 10 }}>
        {cats.map(c => (
          <div key={c.id} style={{
            background: `${c.color}11`, border: `1px solid ${c.color}33`,
            borderRadius: 12, padding: "14px 16px", display: "flex", alignItems: "center", gap: 12,
          }}>
            <span style={{ fontSize: 24 }}>{c.icon}</span>
            <div>
              <div style={{ fontWeight: 600, color: "#e2e8f0", fontSize: 14 }}>{c.name}</div>
              <div style={{ fontSize: 11, color: c.color, marginTop: 2 }}>{c.type}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ============================================================
// PDF PARSER (browser-safe, pdf.js-free fallback with textarea paste)
// ============================================================
function parseMandiriStatement(text) {
  const lines = text.split("\n").map(l => l.trim()).filter(Boolean);
  const normalizedText = text.replace(/\s+/g, " ").trim();
  const transactions = [];
  const header = {};

  // Extract header info
  const accMatch = text.match(/(\d{3}[-\s]?\d{3}[-\s]?\d{3}[-\s]?\d+)/);
  if (accMatch) header.accountNumber = accMatch[1].replace(/\s/g, "");

  const balanceMatch = text.match(/Saldo Awal[:\s]+([\d.,]+)/i);
  if (balanceMatch) header.openingBalance = parseIDRAmount(balanceMatch[1]);

  const closeMatch = text.match(/Saldo Akhir[:\s]+([\d.,]+)/i);
  if (closeMatch) header.closingBalance = parseIDRAmount(closeMatch[1]);

  const periodMatch = text.match(/(\d{2}[/-]\d{2}[/-]\d{4})\s*[-–]\s*(\d{2}[/-]\d{2}[/-]\d{4})/);
  if (periodMatch) {
    header.periodStart = periodMatch[1];
    header.periodEnd = periodMatch[2];
  }

  // Transaction row pattern: date, amount (+/-), balance, remarks
  // Typical: 01/01/2024  +1.000.000,00  9.000.000,00  Transfer dari BCA
  const txPattern = /(\d{2}[/-]\d{2}[/-]\d{4})\s+([-+][\d.,]+)\s+([\d.,]+)\s+(.+?)(?=\d{2}[/-]\d{2}[/-]\d{4}|$)/gs;
  let match;
  while ((match = txPattern.exec(text)) !== null) {
    const [, rawDate, rawAmount, rawBal, rawRemarks] = match;
    const [d, m, y] = rawDate.split(/[-/]/);
    const date = `${y}-${m}-${d}`;
    const amount = parseIDRAmount(rawAmount);
    const balance = parseIDRAmount(rawBal);
    const remarks = rawRemarks.replace(/\s+/g, " ").trim();
    if (!date || isNaN(amount)) continue;

    const { category, confidence } = autoCategorize(remarks, amount);
    transactions.push({
      id: uid(), date, amount: Math.abs(amount),
      type: amount >= 0 ? "income" : "expense",
      category, description: remarks, rawRemarks: remarks,
      runningBalance: balance, source: "pdf-import",
      confidence, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    });
  }

  // Fallback 0: dense parser for flattened PDF text from pdfjs.
  if (transactions.length === 0) {
    const start = normalizedText.search(/Keterangan\s+Remarks/i);
    const dense = start >= 0 ? normalizedText.slice(start) : normalizedText;
    const rowPattern = /(.+?)\s+(\d{1,3}(?:\.\d{3})*,\d{2})\s+\d+\s+([+-]\d{1,3}(?:\.\d{3})*,\d{2})\s+\d{2}:\d{2}:\d{2}\sWIB\s+(\d{1,2}\s[A-Za-z]{3}\s\d{4})(?=\s+.+?\s+\d{1,3}(?:\.\d{3})*,\d{2}\s+\d+\s+[+-]\d{1,3}(?:\.\d{3})*,\d{2}\s+\d{2}:\d{2}:\d{2}\sWIB\s+\d{1,2}\s[A-Za-z]{3}\s\d{4}|$)/g;
    let m;
    while ((m = rowPattern.exec(dense)) !== null) {
      const remarks = m[1].replace(/^Keterangan\s+Remarks/i, "").replace(/\s+/g, " ").trim();
      const runningBalance = parseIDRAmount(m[2]);
      const amount = parseIDRAmount(m[3]);
      const date = parseDateToken(m[4]);
      if (!date || isNaN(amount)) continue;
      const { category, confidence } = autoCategorize(remarks, amount);
      transactions.push({
        id: uid(),
        date,
        amount: Math.abs(amount),
        type: amount >= 0 ? "income" : "expense",
        category,
        description: remarks || "(no description)",
        rawRemarks: remarks || "(no description)",
        runningBalance: isNaN(runningBalance) ? undefined : runningBalance,
        source: "pdf-import",
        confidence,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
    }
  }

  // Fallback A: Mandiri e-statement line parser.
  // Real extracted rows end with "...<running-balance><row-no> <signed-amount><time>WIB"
  // then the date appears on next line as "02 Jan 2026".
  if (transactions.length === 0) {
    const noiseLine = /^(No|Date|Tanggal|Saldo|Balance|Nominal|Amount|Keterangan|Remarks|e-Statement|Nama\/Name|Cabang\/Branch|Periode\/Period|Mata Uang\/Currency|Tabungan|PT Bank|Mandiri Call|\d+\sof\s\d+|\d+\sdari)$/i;
    const rows = [];
    let remarkBuffer = [];
    let pending = null;
    for (const line of lines) {
      if (noiseLine.test(line)) continue;
      const parsedDate = parseDateToken(line);
      if (parsedDate && pending) {
        rows.push({ ...pending, date: parsedDate, remarks: remarkBuffer.join(" ").trim() });
        pending = null;
        remarkBuffer = [];
        continue;
      }

      if (/WIB$/i.test(line)) {
        const signed = line.match(/([+-]\d{1,3}(?:\.\d{3})*,\d{2})\s*(\d{2}:\d{2}:\d{2}\s*WIB)$/i);
        if (!signed) {
          remarkBuffer.push(line);
          continue;
        }
        const rawAmount = signed[1];
        const beforeAmount = line.slice(0, signed.index).trim();
        const balMatch = beforeAmount.match(/(\d{1,3}(?:\.\d{3})*,\d{2})\s*\d*$/);
        const rawBal = balMatch ? balMatch[1] : null;
        pending = { rawAmount, rawBal };
        continue;
      }

      if (line.length > 2 && !/^\d+$/.test(line)) remarkBuffer.push(line);
    }

    rows.forEach((row) => {
      const amount = parseIDRAmount(row.rawAmount);
      const balance = row.rawBal ? parseIDRAmount(row.rawBal) : undefined;
      if (!row.date || isNaN(amount)) return;
      const remarks = row.remarks.replace(/\s+/g, " ").trim();
      const { category, confidence } = autoCategorize(remarks, amount);
      transactions.push({
        id: uid(),
        date: row.date,
        amount: Math.abs(amount),
        type: amount >= 0 ? "income" : "expense",
        category,
        description: remarks || "(no description)",
        rawRemarks: remarks || "(no description)",
        runningBalance: balance,
        source: "pdf-import",
        confidence,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
    });
  }

  // Fallback B: old generic line-by-line heuristic
  if (transactions.length === 0) {
    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      const dateCandidate = line.match(/^(\d{2}[/-]\d{2}[/-]\d{4}|\d{1,2}\s+[A-Za-z]{3}\s+\d{4})/);
      if (dateCandidate) {
        const date = parseDateToken(dateCandidate[1]);
        const amountMatch = line.match(/([-+][\d.,]{3,})/);
        if (date && amountMatch) {
          const rawAmount = amountMatch[1];
          const amount = parseIDRAmount(rawAmount);
          let remarks = line.replace(dateCandidate[1], "").replace(amountMatch[0], "").trim();
          let j = i + 1;
          while (j < lines.length && !lines[j].match(/^(\d{2}[/-]\d{2}[/-]\d{4}|\d{1,2}\s+[A-Za-z]{3}\s+\d{4})/)) {
            const cont = lines[j];
            if (cont.match(/^[\d.,]+$/) || cont.length < 3) { j++; continue; }
            remarks += " " + cont;
            j++;
          }
          remarks = remarks.replace(/\s+/g, " ").trim();
          if (!isNaN(amount)) {
            const { category, confidence } = autoCategorize(remarks, amount);
            transactions.push({
              id: uid(), date, amount: Math.abs(amount),
              type: amount >= 0 ? "income" : "expense",
              category, description: remarks || "(no description)", rawRemarks: remarks || "(no description)",
              source: "pdf-import", confidence,
              createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
            });
          }
          i = j;
          continue;
        }
      }
      i++;
    }
  }

  return { header, transactions };
}

async function extractTextFromPDF(file) {
  const pdfjs = await import("pdfjs-dist");
  const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjs.getDocument({ data: buffer, useWorkerFetch: false });
  const pdf = await loadingTask.promise;
  const parts = [];
  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const textContent = await page.getTextContent();
    const pageText = textContent.items.map((i) => i.str).join(" ");
    parts.push(pageText);
  }
  return parts.join("\n");
}

// ============================================================
// HOOKS
// ============================================================
function useFinanceStore(owner) {
  const [transactions, setTransactions] = useState([]);
  const [categories, setCategories] = useState(ALL_DEFAULT_CATEGORIES);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        await financeRepository.initialize({
          seedCategories: ALL_DEFAULT_CATEGORIES,
          seedTransactions: [],
          owner,
        });
        const [dbTxs, dbCats] = await Promise.all([
          financeRepository.getTransactions(owner),
          financeRepository.getCategories(owner),
        ]);
        if (!active) return;
        setTransactions(dbTxs);
        setCategories(dbCats.length ? dbCats : ALL_DEFAULT_CATEGORIES);
      } catch {
        if (!active) return;
        setTransactions([]);
        setCategories(ALL_DEFAULT_CATEGORIES);
      }
    })();
    return () => { active = false; };
  }, [owner]);

  const addTransaction = useCallback(async (tx) => {
    const next = { ...tx, id: uid(), createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
    await financeRepository.addTransaction(next, owner);
    setTransactions(prev => [next, ...prev]);
  }, [owner]);

  const updateTransaction = useCallback(async (id, updates) => {
    const patched = { ...updates, updatedAt: new Date().toISOString() };
    await financeRepository.updateTransaction(id, patched, owner);
    setTransactions(prev => prev.map(t => t.id === id ? { ...t, ...patched } : t));
  }, [owner]);

  const deleteTransaction = useCallback(async (id) => {
    await financeRepository.deleteTransaction(id, owner);
    setTransactions(prev => prev.filter(t => t.id !== id));
  }, [owner]);

  const bulkDelete = useCallback(async (ids) => {
    await financeRepository.bulkDeleteTransactions(Array.from(ids), owner);
    setTransactions(prev => prev.filter(t => !ids.has(t.id)));
  }, [owner]);

  const importTransactions = useCallback(async (txs) => {
    const existing = new Set(transactions.map(fingerprint));
    const unique = txs.filter(t => !existing.has(fingerprint(t)));
    if (!unique.length) return 0;
    await financeRepository.importTransactions(unique, owner);
    setTransactions(prev => [...unique, ...prev].sort((a, b) => b.date.localeCompare(a.date)));
    return unique.length;
  }, [transactions, owner]);

  const addCategory = useCallback(async (cat) => {
    const next = { ...cat, id: `cat-${Date.now()}` };
    await financeRepository.addCategory(next, owner);
    setCategories(prev => [...prev, next]);
  }, [owner]);

  return {
    transactions, categories,
    addTransaction, updateTransaction, deleteTransaction, bulkDelete,
    importTransactions, addCategory
  };
}

// ============================================================
// ANALYTICS HOOK
// ============================================================
function useAnalytics(transactions) {
  return useMemo(() => {
    const byMonth = {};
    transactions.forEach(tx => {
      const mk = monthKey(tx.date);
      if (!byMonth[mk]) byMonth[mk] = { income: 0, expense: 0, txs: [] };
      byMonth[mk].txs.push(tx);
      if (tx.type === "income") byMonth[mk].income += tx.amount;
      else byMonth[mk].expense += tx.amount;
    });

    const months = Object.keys(byMonth).sort();
    const monthlyData = months.map(mk => ({
      month: monthLabel(mk),
      income: byMonth[mk].income,
      expense: byMonth[mk].expense,
      net: byMonth[mk].income - byMonth[mk].expense,
    }));

    const totalIncome = transactions.filter(t => t.type === "income").reduce((s, t) => s + t.amount, 0);
    const totalExpense = transactions.filter(t => t.type === "expense").reduce((s, t) => s + t.amount, 0);
    const periodTxCount = transactions.length;

    // Category breakdown for currently filtered period
    const catBreakdown = {};
    transactions.filter(t => t.type === "expense").forEach(t => {
      catBreakdown[t.category] = (catBreakdown[t.category] || 0) + t.amount;
    });

    const pieData = Object.entries(catBreakdown)
      .map(([id, value]) => ({ id, value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 8);

    const sortedDates = transactions.map(t => t.date).filter(Boolean).sort();
    const firstDate = sortedDates[0];
    const lastDate = sortedDates[sortedDates.length - 1];
    const observedDays = firstDate && lastDate
      ? Math.max(1, Math.ceil((new Date(`${lastDate}T00:00:00`) - new Date(`${firstDate}T00:00:00`)) / (1000 * 60 * 60 * 24)) + 1)
      : 0;
    const observedMonthsEquivalent = observedDays > 0 ? Math.max(observedDays / 30.44, 1) : 0;
    const avgMonthlyExpense = observedMonthsEquivalent > 0 ? totalExpense / observedMonthsEquivalent : 0;
    const annualExpenseEstimate = avgMonthlyExpense * 12;
    const withdrawalRate = 0.04;
    const financialFreedomTarget = withdrawalRate > 0 ? annualExpenseEstimate / withdrawalRate : 0;

    const freedomConfidence = observedDays >= 180 ? "high" : observedDays >= 60 ? "medium" : "low";
    const freedomConfidenceLabel = freedomConfidence === "high"
      ? "High confidence"
      : freedomConfidence === "medium"
        ? "Medium confidence"
        : "Low confidence (short period)";

    return {
      monthlyData, totalIncome, totalExpense,
      netCashflow: totalIncome - totalExpense,
      periodIncome: totalIncome,
      periodExpense: totalExpense,
      periodTxCount,
      pieData,
      recentTransactions: transactions.slice(0, 8),
      observedDays,
      avgMonthlyExpense,
      annualExpenseEstimate,
      withdrawalRate,
      financialFreedomTarget,
      freedomConfidence,
      freedomConfidenceLabel,
    };
  }, [transactions]);
}

function inDateRange(date, mode, from, to) {
  const d = new Date(`${date}T00:00:00`);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (mode === "all") return true;
  if (mode === "month") {
    return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
  }
  if (mode === "30d") {
    const start = new Date(today);
    start.setDate(start.getDate() - 29);
    return d >= start && d <= today;
  }
  if (mode === "year") {
    return d.getFullYear() === now.getFullYear();
  }
  if (mode === "custom") {
    if (!from && !to) return true;
    if (from && d < new Date(`${from}T00:00:00`)) return false;
    if (to && d > new Date(`${to}T23:59:59`)) return false;
    return true;
  }
  return true;
}

// ============================================================
// COMPONENTS
// ============================================================

// Toast system
function useToast() {
  const [toasts, setToasts] = useState([]);
  const show = useCallback((msg, type = "success") => {
    const id = Date.now();
    setToasts(p => [...p, { id, msg, type }]);
    setTimeout(() => setToasts(p => p.filter(t => t.id !== id)), 3500);
  }, []);
  return { toasts, show };
}

function ToastContainer({ toasts }) {
  return (
    <div style={{ position: "fixed", bottom: 24, right: 24, zIndex: 9999, display: "flex", flexDirection: "column", gap: 8 }}>
      {toasts.map(t => (
        <div key={t.id} style={{
          padding: "12px 20px", borderRadius: 12, fontSize: 14, fontWeight: 500,
          background: t.type === "error" ? "#ef4444" : t.type === "info" ? "#3b82f6" : "#22c55e",
          color: "#fff", boxShadow: "0 8px 32px rgba(0,0,0,0.4)",
          animation: "slideIn 0.3s ease",
        }}>
          {t.msg}
        </div>
      ))}
    </div>
  );
}

// Stat Card
function StatCard({ label, value, sub, color = "#22c55e", icon }) {
  return (
    <div style={{
      background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)",
      borderRadius: 16, padding: "20px 24px", display: "flex", flexDirection: "column", gap: 8,
      backdropFilter: "blur(8px)",
    }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span style={{ fontSize: 13, color: "#94a3b8", fontWeight: 500, letterSpacing: "0.05em", textTransform: "uppercase" }}>{label}</span>
        {icon && <span style={{ fontSize: 20 }}>{icon}</span>}
      </div>
      <div style={{ fontSize: 26, fontWeight: 700, color, fontVariantNumeric: "tabular-nums", letterSpacing: "-0.02em" }}>
        {value}
      </div>
      {sub && <div style={{ fontSize: 12, color: "#64748b" }}>{sub}</div>}
    </div>
  );
}

// Category badge
function CatBadge({ cat, size = "sm" }) {
  if (!cat) return null;
  return (
    <span style={{
      display: "inline-flex", alignItems: "center", gap: 4, padding: size === "sm" ? "2px 8px" : "4px 12px",
      borderRadius: 999, fontSize: size === "sm" ? 11 : 13, fontWeight: 600,
      background: `${cat.color}22`, color: cat.color, border: `1px solid ${cat.color}44`,
    }}>
      {cat.icon} {cat.name}
    </span>
  );
}

// Modal
function Modal({ open, onClose, title, children, width = 560 }) {
  if (!open) return null;
  return (
    <div style={{
      position: "fixed", inset: 0, background: "rgba(0,0,0,0.7)", zIndex: 1000,
      display: "flex", alignItems: "center", justifyContent: "center", padding: 16,
    }} onClick={onClose}>
      <div style={{
        background: "#0f172a", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 20,
        padding: "clamp(16px, 2.5vw, 28px)", width: "100%", maxWidth: width, maxHeight: "90vh", overflowY: "auto",
        boxShadow: "0 24px 64px rgba(0,0,0,0.6)",
      }} onClick={e => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24 }}>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: "#f1f5f9" }}>{title}</h2>
          <button onClick={onClose} style={{ background: "none", border: "none", color: "#64748b", cursor: "pointer", fontSize: 22, lineHeight: 1 }}>×</button>
        </div>
        {children}
      </div>
    </div>
  );
}

// Input
function Input({ label, ...props }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      {label && <label style={{ fontSize: 13, color: "#94a3b8", fontWeight: 500 }}>{label}</label>}
      <input {...props} style={{
        background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)",
        borderRadius: 10, padding: "10px 14px", color: "#f1f5f9", fontSize: 14, outline: "none",
        width: "100%", boxSizing: "border-box", fontFamily: "inherit",
        ...props.style,
      }} />
    </div>
  );
}

function Select({ label, children, ...props }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      {label && <label style={{ fontSize: 13, color: "#94a3b8", fontWeight: 500 }}>{label}</label>}
      <select {...props} style={{
        background: "#1e293b", border: "1px solid rgba(255,255,255,0.1)",
        borderRadius: 10, padding: "10px 14px", color: "#f1f5f9", fontSize: 14, outline: "none",
        width: "100%", fontFamily: "inherit",
        ...props.style,
      }}>
        {children}
      </select>
    </div>
  );
}

function Btn({ children, variant = "primary", ...props }) {
  const styles = {
    primary: { background: "#6366f1", color: "#fff" },
    ghost: { background: "rgba(255,255,255,0.06)", color: "#cbd5e1" },
    danger: { background: "#ef4444", color: "#fff" },
    success: { background: "#22c55e", color: "#fff" },
  };
  return (
    <button {...props} style={{
      ...styles[variant], border: "none", borderRadius: 10, padding: "10px 20px",
      fontSize: 14, fontWeight: 600, cursor: "pointer", fontFamily: "inherit",
      display: "inline-flex", alignItems: "center", gap: 6,
      transition: "opacity 0.15s", ...(props.style || {}),
    }}
      onMouseEnter={e => e.currentTarget.style.opacity = "0.85"}
      onMouseLeave={e => e.currentTarget.style.opacity = "1"}
    >
      {children}
    </button>
  );
}

// ============================================================
// TRANSACTION FORM
// ============================================================
function TransactionForm({ categories, onSave, initial = {}, onClose }) {
  const vw = useViewport();
  const isNarrow = vw < 720;
  const [form, setForm] = useState({
    date: new Date().toISOString().slice(0, 10),
    type: "expense", amount: "", category: "other_exp",
    description: "", merchant: "", notes: "", paymentMethod: "",
    ...initial,
  });

  const filteredCats = categories.filter(c => c.type === form.type);

  const set = (k, v) => setForm(p => {
    const next = { ...p, [k]: v };
    if (k === "type") next.category = v === "expense" ? "other_exp" : "other_inc";
    return next;
  });

  const handleSave = async () => {
    if (!form.amount || !form.date || !form.description) return;
    await onSave({ ...form, amount: parseFloat(form.amount) });
    onClose();
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "grid", gridTemplateColumns: isNarrow ? "1fr" : "1fr 1fr", gap: 12 }}>
        <Input label="Date" type="date" value={form.date} onChange={e => set("date", e.target.value)} />
        <Select label="Type" value={form.type} onChange={e => set("type", e.target.value)}>
          <option value="income">Income</option>
          <option value="expense">Expense</option>
        </Select>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: isNarrow ? "1fr" : "1fr 1fr", gap: 12 }}>
        <Input label="Amount (IDR)" type="number" placeholder="0" value={form.amount} onChange={e => set("amount", e.target.value)} />
        <Select label="Category" value={form.category} onChange={e => set("category", e.target.value)}>
          {filteredCats.map(c => <option key={c.id} value={c.id}>{c.icon} {c.name}</option>)}
        </Select>
      </div>
      <Input label="Description *" placeholder="e.g. Makan siang di warung..." value={form.description} onChange={e => set("description", e.target.value)} />
      <div style={{ display: "grid", gridTemplateColumns: isNarrow ? "1fr" : "1fr 1fr", gap: 12 }}>
        <Input label="Merchant" placeholder="e.g. Alfamart" value={form.merchant} onChange={e => set("merchant", e.target.value)} />
        <Select label="Payment Method" value={form.paymentMethod} onChange={e => set("paymentMethod", e.target.value)}>
          <option value="">Select...</option>
          <option>Cash</option><option>Transfer</option><option>QRIS</option>
          <option>Debit Card</option><option>Credit Card</option><option>GoPay</option><option>OVO</option>
        </Select>
      </div>
      <Input label="Notes (optional)" placeholder="Additional notes..." value={form.notes} onChange={e => set("notes", e.target.value)} />
      <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 8 }}>
        <Btn variant="ghost" onClick={onClose}>Cancel</Btn>
        <Btn variant={form.type === "income" ? "success" : "primary"} onClick={handleSave}>
          {initial.id ? "Update" : "Add"} Transaction
        </Btn>
      </div>
    </div>
  );
}

// ============================================================
// DASHBOARD PAGE
// ============================================================
function DashboardPage({ categories, analytics, dateFilter, setDateFilter }) {
  const vw = useViewport();
  const isMobile = vw < 640;
  const isTablet = vw < 1024;
  const getCat = id => categories.find(c => c.id === id);
  const COLORS = categories.map(c => c.color);
  const rangeLabel = dateFilter.mode === "month"
    ? "This Month"
    : dateFilter.mode === "30d"
      ? "Last 30 Days"
      : dateFilter.mode === "year"
        ? "This Year"
        : dateFilter.mode === "custom"
          ? "Custom Range"
          : "All Time";

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
        <Select value={dateFilter.mode} onChange={e => setDateFilter(p => ({ ...p, mode: e.target.value }))} style={{ maxWidth: isMobile ? "100%" : 220, width: isMobile ? "100%" : "auto" }}>
          <option value="month">This Month</option>
          <option value="30d">Last 30 Days</option>
          <option value="year">This Year</option>
          <option value="all">All Time</option>
          <option value="custom">Custom Range</option>
        </Select>
        {dateFilter.mode === "custom" && (
          <>
            <Input type="date" value={dateFilter.from} onChange={e => setDateFilter(p => ({ ...p, from: e.target.value }))} style={{ width: isMobile ? "100%" : 160, minWidth: isMobile ? "100%" : 0 }} />
            <Input type="date" value={dateFilter.to} onChange={e => setDateFilter(p => ({ ...p, to: e.target.value }))} style={{ width: isMobile ? "100%" : 160, minWidth: isMobile ? "100%" : 0 }} />
          </>
        )}
      </div>
      {/* Stat Cards */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 14 }}>
        <StatCard label="Total Income" value={formatIDR(analytics.totalIncome)} icon="💰" color="#22c55e" />
        <StatCard label="Total Expense" value={formatIDR(analytics.totalExpense)} icon="💸" color="#ef4444" />
        <StatCard label="Net Cashflow" value={formatIDR(analytics.netCashflow)} icon="📊"
          color={analytics.netCashflow >= 0 ? "#22c55e" : "#ef4444"} />
        <StatCard label={rangeLabel} value={formatIDR(analytics.periodIncome - analytics.periodExpense)}
          icon="📅" color="#6366f1"
          sub={`In: ${formatIDR(analytics.periodIncome)} | Out: ${formatIDR(analytics.periodExpense)}`} />
      </div>

      {/* Charts row */}
      <div style={{ display: "grid", gridTemplateColumns: `repeat(auto-fit, minmax(${isMobile ? 260 : 320}px, 1fr))`, gap: 16 }}>
        {/* Bar chart */}
        <div style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 16, padding: 20 }}>
          <h3 style={{ margin: "0 0 16px", fontSize: 15, color: "#cbd5e1", fontWeight: 600 }}>Monthly Income vs Expense</h3>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={analytics.monthlyData} margin={{ top: 0, right: 0, left: -20, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
              <XAxis dataKey="month" stroke="#475569" tick={{ fill: "#64748b", fontSize: 12 }} />
              <YAxis stroke="#475569" tick={{ fill: "#64748b", fontSize: 11 }} tickFormatter={v => `${(v / 1e6).toFixed(1)}M`} />
              <Tooltip content={<ChartTooltip />} />
              <Bar dataKey="income" fill="#22c55e" radius={[4, 4, 0, 0]} name="Income" />
              <Bar dataKey="expense" fill="#ef4444" radius={[4, 4, 0, 0]} name="Expense" />
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Donut chart */}
        <div style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 16, padding: 20 }}>
          <h3 style={{ margin: "0 0 16px", fontSize: 15, color: "#cbd5e1", fontWeight: 600 }}>{`Expense by Category (${rangeLabel})`}</h3>
          <div style={{ display: "flex", flexDirection: isTablet ? "column" : "row", alignItems: "center", gap: 16 }}>
            <div style={{ width: isTablet ? "100%" : 180, maxWidth: isTablet ? 260 : 180, height: 180 }}>
              <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={analytics.pieData} cx="50%" cy="50%" innerRadius={45} outerRadius={72}
                  dataKey="value" paddingAngle={2}>
                  {analytics.pieData.map((entry, i) => {
                    const cat = getCat(entry.id);
                    return <Cell key={i} fill={cat?.color || COLORS[i % COLORS.length]} />;
                  })}
                </Pie>
                <Tooltip formatter={(v) => formatIDR(v)} />
              </PieChart>
            </ResponsiveContainer>
            </div>
            <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 6 }}>
              {analytics.pieData.slice(0, 6).map(entry => {
                const cat = getCat(entry.id);
                return (
                  <div key={entry.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12 }}>
                    <span style={{ color: cat?.color || "#fff" }}>{cat?.icon} {cat?.name || entry.id}</span>
                    <span style={{ color: "#94a3b8", fontWeight: 600 }}>{formatIDR(entry.value)}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Cashflow line chart */}
      <div style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 16, padding: 20 }}>
        <h3 style={{ margin: "0 0 16px", fontSize: 15, color: "#cbd5e1", fontWeight: 600 }}>Net Cashflow Trend</h3>
        <ResponsiveContainer width="100%" height={180}>
          <LineChart data={analytics.monthlyData} margin={{ top: 0, right: 0, left: -20, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
            <XAxis dataKey="month" stroke="#475569" tick={{ fill: "#64748b", fontSize: 12 }} />
            <YAxis stroke="#475569" tick={{ fill: "#64748b", fontSize: 11 }} tickFormatter={v => `${(v / 1e6).toFixed(1)}M`} />
            <Tooltip content={<ChartTooltip />} />
            <Line type="monotone" dataKey="net" stroke="#6366f1" strokeWidth={2.5} dot={{ r: 4, fill: "#6366f1" }} name="Net" />
          </LineChart>
        </ResponsiveContainer>
      </div>

      {/* Financial Freedom card */}
      <div style={{ background: "rgba(99,102,241,0.08)", border: "1px solid rgba(99,102,241,0.24)", borderRadius: 16, padding: 20 }}>
        <h3 style={{ margin: "0 0 8px", fontSize: 15, color: "#cbd5e1", fontWeight: 700 }}>Financial Freedom Target</h3>
        <div style={{ fontSize: 26, fontWeight: 800, color: "#a5b4fc", letterSpacing: "-0.02em", marginBottom: 8 }}>
          {formatIDR(analytics.financialFreedomTarget)}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10 }}>
          <div style={{ fontSize: 12, color: "#94a3b8" }}>
            Avg Monthly Expense
            <div style={{ color: "#e2e8f0", fontSize: 14, fontWeight: 700 }}>{formatIDR(analytics.avgMonthlyExpense)}</div>
          </div>
          <div style={{ fontSize: 12, color: "#94a3b8" }}>
            Annual Expense (Estimate)
            <div style={{ color: "#e2e8f0", fontSize: 14, fontWeight: 700 }}>{formatIDR(analytics.annualExpenseEstimate)}</div>
          </div>
          <div style={{ fontSize: 12, color: "#94a3b8" }}>
            Rule
            <div style={{ color: "#e2e8f0", fontSize: 14, fontWeight: 700 }}>{`${(analytics.withdrawalRate * 100).toFixed(0)}% withdrawal (25x)`}</div>
          </div>
          <div style={{ fontSize: 12, color: "#94a3b8" }}>
            Reliability
            <div style={{ color: analytics.freedomConfidence === "high" ? "#22c55e" : analytics.freedomConfidence === "medium" ? "#f59e0b" : "#f97316", fontSize: 14, fontWeight: 700 }}>
              {analytics.freedomConfidenceLabel}
            </div>
          </div>
        </div>
        <div style={{ marginTop: 10, fontSize: 11, color: "#64748b" }}>
          Based on filtered data only · observed {analytics.observedDays} day(s) · {analytics.periodTxCount} transaction(s)
        </div>
      </div>

      {/* Recent transactions */}
      <div style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 16, padding: 20 }}>
        <h3 style={{ margin: "0 0 16px", fontSize: 15, color: "#cbd5e1", fontWeight: 600 }}>Recent Transactions</h3>
        <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
          {analytics.recentTransactions.map(tx => {
            const cat = getCat(tx.category);
            return (
              <div key={tx.id} style={{
                display: "flex", alignItems: "center", justifyContent: "space-between",
                padding: "12px 0", borderBottom: "1px solid rgba(255,255,255,0.05)",
              }}>
                <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0, flex: 1 }}>
                  <span style={{ fontSize: 22 }}>{cat?.icon || "💳"}</span>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontSize: 14, color: "#e2e8f0", fontWeight: 500, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{tx.description}</div>
                    <div style={{ fontSize: 12, color: "#475569" }}>{tx.date} · {cat?.name}</div>
                  </div>
                </div>
                <div style={{ fontWeight: 700, fontSize: 15, color: tx.type === "income" ? "#22c55e" : "#ef4444", fontVariantNumeric: "tabular-nums" }}>
                  {tx.type === "income" ? "+" : "-"}{formatIDR(tx.amount)}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ============================================================
// TRANSACTIONS PAGE
// ============================================================
function TransactionsPage({ transactions, categories, onAdd, onEdit, onDelete, onBulkDelete, toast }) {
  const vw = useViewport();
  const isMobile = vw < 640;
  const isSmallTablet = vw < 960;
  const [search, setSearch] = useState("");
  const [filterType, setFilterType] = useState("all");
  const [filterCat, setFilterCat] = useState("all");
  const [filterDateFrom, setFilterDateFrom] = useState("");
  const [filterDateTo, setFilterDateTo] = useState("");
  const [sort, setSort] = useState({ key: "date", dir: "desc" });
  const [selected, setSelected] = useState(new Set());
  const [page, setPage] = useState(0);
  const [showForm, setShowForm] = useState(false);
  const [editTx, setEditTx] = useState(null);
  const PAGE_SIZE = 20;

  const getCat = id => categories.find(c => c.id === id);

  const filtered = useMemo(() => {
    let txs = transactions.filter(tx => {
      if (filterType !== "all" && tx.type !== filterType) return false;
      if (filterCat !== "all" && tx.category !== filterCat) return false;
      if (filterDateFrom && tx.date < filterDateFrom) return false;
      if (filterDateTo && tx.date > filterDateTo) return false;
      if (search) {
        const q = search.toLowerCase();
        if (!tx.description?.toLowerCase().includes(q) &&
          !tx.merchant?.toLowerCase().includes(q) &&
          !tx.rawRemarks?.toLowerCase().includes(q)) return false;
      }
      return true;
    });

    txs.sort((a, b) => {
      let av = a[sort.key], bv = b[sort.key];
      if (typeof av === "string") av = av.toLowerCase();
      if (typeof bv === "string") bv = bv.toLowerCase();
      return sort.dir === "asc" ? (av > bv ? 1 : -1) : (av < bv ? 1 : -1);
    });

    return txs;
  }, [transactions, search, filterType, filterCat, filterDateFrom, filterDateTo, sort]);

  const totalPages = Math.ceil(filtered.length / PAGE_SIZE);
  const safePage = Math.min(page, Math.max(totalPages - 1, 0));
  const paged = filtered.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);

  const toggleSort = (key) => {
    setSort(s => s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: "desc" });
  };

  const toggleSelect = (id) => {
    setSelected(p => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n; });
  };

  const exportCSV = () => {
    const header = ["Date", "Type", "Amount", "Category", "Description", "Merchant", "Source"];
    const rows = filtered.map(t => [t.date, t.type, t.amount, t.category, t.description, t.merchant || "", t.source]);
    const csv = [header, ...rows].map(r => r.map(v => `"${v}"`).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "transactions.csv";
    a.click();
    toast("Exported to CSV", "success");
  };

  const SortIcon = ({ col }) => (
    <span style={{ opacity: sort.key === col ? 1 : 0.3, marginLeft: 4, fontSize: 11 }}>
      {sort.key === col ? (sort.dir === "asc" ? "▲" : "▼") : "⬍"}
    </span>
  );

  const thStyle = { padding: "10px 12px", color: "#64748b", fontSize: 12, fontWeight: 600, textAlign: "left", whiteSpace: "nowrap", cursor: "pointer", userSelect: "none" };
  const tdStyle = { padding: "12px 12px", fontSize: 13, color: "#cbd5e1", borderBottom: "1px solid rgba(255,255,255,0.04)" };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      {/* Controls */}
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-end" }}>
        <div style={{ flex: "1 1 220px", minWidth: isMobile ? "100%" : 220 }}>
          <Input placeholder="🔍  Search description, merchant..." value={search} onChange={e => { setSearch(e.target.value); setPage(0); }} />
        </div>
        <select value={filterType} onChange={e => { setFilterType(e.target.value); setPage(0); }} style={{ background: "#1e293b", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 10, padding: "10px 14px", color: "#f1f5f9", fontSize: 13, fontFamily: "inherit", minWidth: isMobile ? "calc(50% - 6px)" : 140, flex: isMobile ? "1 1 calc(50% - 6px)" : "0 0 auto" }}>
          <option value="all">All Types</option>
          <option value="income">Income</option>
          <option value="expense">Expense</option>
        </select>
        <select value={filterCat} onChange={e => { setFilterCat(e.target.value); setPage(0); }} style={{ background: "#1e293b", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 10, padding: "10px 14px", color: "#f1f5f9", fontSize: 13, fontFamily: "inherit", minWidth: isMobile ? "100%" : 180, flex: isMobile ? "1 1 100%" : "0 0 auto" }}>
          <option value="all">All Categories</option>
          {categories.map(c => <option key={c.id} value={c.id}>{c.icon} {c.name}</option>)}
        </select>
        <Input type="date" value={filterDateFrom} onChange={e => { setFilterDateFrom(e.target.value); setPage(0); }} style={{ width: isMobile ? "calc(50% - 6px)" : 140 }} />
        <Input type="date" value={filterDateTo} onChange={e => { setFilterDateTo(e.target.value); setPage(0); }} style={{ width: isMobile ? "calc(50% - 6px)" : 140 }} />
        <Btn variant="ghost" onClick={exportCSV}>⬇ CSV</Btn>
        {selected.size > 0 && (
          <Btn variant="danger" onClick={() => { onBulkDelete(selected); setSelected(new Set()); toast(`Deleted ${selected.size} transactions`, "success"); }}>
            🗑 Delete {selected.size}
          </Btn>
        )}
        <Btn onClick={() => { setEditTx(null); setShowForm(true); }}>+ Add</Btn>
      </div>

      {/* Data view */}
      <div style={{ background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 16, overflow: "hidden" }}>
        {isSmallTablet ? (
          <div style={{ display: "flex", flexDirection: "column" }}>
            {paged.length === 0 && (
              <div style={{ textAlign: "center", padding: 28, color: "#64748b", fontSize: 13 }}>
                No transactions found. Try adjusting filters.
              </div>
            )}
            {paged.map(tx => {
              const cat = getCat(tx.category);
              return (
                <div key={tx.id} style={{ borderBottom: "1px solid rgba(255,255,255,0.06)", padding: "12px 14px", display: "flex", flexDirection: "column", gap: 10 }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                      <input type="checkbox" checked={selected.has(tx.id)} onChange={() => toggleSelect(tx.id)} />
                      <span style={{ fontSize: 12, color: "#94a3b8" }}>{tx.date}</span>
                      <span style={{ padding: "2px 8px", borderRadius: 6, fontSize: 10, fontWeight: 700, background: tx.type === "income" ? "#22c55e22" : "#ef444422", color: tx.type === "income" ? "#22c55e" : "#ef4444" }}>{tx.type.toUpperCase()}</span>
                    </div>
                    <div style={{ fontWeight: 700, fontSize: 13, color: tx.type === "income" ? "#22c55e" : "#ef4444", whiteSpace: "nowrap" }}>
                      {tx.type === "income" ? "+" : "-"}{formatIDR(tx.amount)}
                    </div>
                  </div>
                  <div style={{ fontSize: 13, color: "#e2e8f0", fontWeight: 600, lineHeight: 1.35 }}>{tx.description}</div>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                      {cat ? <CatBadge cat={cat} /> : <span style={{ color: "#94a3b8", fontSize: 12 }}>{tx.category}</span>}
                      <span style={{ fontSize: 11, padding: "2px 6px", borderRadius: 6, background: "rgba(255,255,255,0.07)", color: "#94a3b8" }}>{tx.source}</span>
                    </div>
                    <div style={{ display: "flex", gap: 6 }}>
                      <button onClick={() => { setEditTx(tx); setShowForm(true); }} style={{ background: "none", border: "none", color: "#6366f1", cursor: "pointer", fontSize: 16 }} title="Edit">✏️</button>
                      <button onClick={() => { onDelete(tx.id); toast("Deleted", "success"); }} style={{ background: "none", border: "none", color: "#ef4444", cursor: "pointer", fontSize: 16 }} title="Delete">🗑️</button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead style={{ background: "rgba(255,255,255,0.03)" }}>
              <tr>
                <th style={{ ...thStyle, width: 36 }}>
                  <input type="checkbox" checked={selected.size === paged.length && paged.length > 0}
                    onChange={e => setSelected(e.target.checked ? new Set(paged.map(t => t.id)) : new Set())} />
                </th>
                {[["date", "Date"], ["type", "Type"], ["amount", "Amount"], ["category", "Category"], ["description", "Description"], ["merchant", "Merchant"], ["source", "Source"]].map(([key, label]) => (
                  <th key={key} style={thStyle} onClick={() => toggleSort(key)}>
                    {label}<SortIcon col={key} />
                  </th>
                ))}
                <th style={thStyle}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {paged.length === 0 && (
                <tr><td colSpan={9} style={{ ...tdStyle, textAlign: "center", padding: 40, color: "#475569" }}>
                  No transactions found. Try adjusting filters.
                </td></tr>
              )}
              {paged.map(tx => {
                const cat = getCat(tx.category);
                return (
                  <tr key={tx.id} style={{ transition: "background 0.1s" }}
                    onMouseEnter={e => e.currentTarget.style.background = "rgba(255,255,255,0.03)"}
                    onMouseLeave={e => e.currentTarget.style.background = "transparent"}>
                    <td style={tdStyle}><input type="checkbox" checked={selected.has(tx.id)} onChange={() => toggleSelect(tx.id)} /></td>
                    <td style={tdStyle}>{tx.date}</td>
                    <td style={tdStyle}><span style={{ padding: "2px 8px", borderRadius: 6, fontSize: 11, fontWeight: 700, background: tx.type === "income" ? "#22c55e22" : "#ef444422", color: tx.type === "income" ? "#22c55e" : "#ef4444" }}>{tx.type.toUpperCase()}</span></td>
                    <td style={{ ...tdStyle, fontWeight: 700, color: tx.type === "income" ? "#22c55e" : "#ef4444", fontVariantNumeric: "tabular-nums" }}>
                      {tx.type === "income" ? "+" : "-"}{formatIDR(tx.amount)}
                    </td>
                    <td style={tdStyle}>{cat ? <CatBadge cat={cat} /> : tx.category}</td>
                    <td style={{ ...tdStyle, maxWidth: 220 }}><span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", display: "block" }}>{tx.description}</span></td>
                    <td style={tdStyle}>{tx.merchant || "—"}</td>
                    <td style={tdStyle}><span style={{ fontSize: 11, padding: "2px 6px", borderRadius: 6, background: "rgba(255,255,255,0.07)", color: "#94a3b8" }}>{tx.source}</span></td>
                    <td style={tdStyle}>
                      <div style={{ display: "flex", gap: 6 }}>
                        <button onClick={() => { setEditTx(tx); setShowForm(true); }} style={{ background: "none", border: "none", color: "#6366f1", cursor: "pointer", fontSize: 16 }} title="Edit">✏️</button>
                        <button onClick={() => { onDelete(tx.id); toast("Deleted", "success"); }} style={{ background: "none", border: "none", color: "#ef4444", cursor: "pointer", fontSize: 16 }} title="Delete">🗑️</button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, padding: "12px 16px", borderTop: "1px solid rgba(255,255,255,0.06)", fontSize: 13, color: "#64748b" }}>
            <span>{filtered.length} transactions</span>
            <div style={{ display: "flex", gap: 8 }}>
              <Btn variant="ghost" style={{ padding: "6px 14px" }} onClick={() => setPage(p => Math.max(0, p - 1))} disabled={page === 0}>← Prev</Btn>
              <span style={{ padding: "6px 12px", color: "#94a3b8" }}>{page + 1} / {totalPages}</span>
              <Btn variant="ghost" style={{ padding: "6px 14px" }} onClick={() => setPage(p => Math.min(totalPages - 1, p + 1))} disabled={page >= totalPages - 1}>Next →</Btn>
            </div>
          </div>
        )}
      </div>

      {/* Add/Edit Modal */}
      <Modal open={showForm} onClose={() => { setShowForm(false); setEditTx(null); }}
        title={editTx ? "Edit Transaction" : "Add Transaction"}>
        <TransactionForm categories={categories} initial={editTx || {}}
          onSave={async (tx) => {
            try {
              if (editTx) {
                await onEdit(editTx.id, tx);
                toast("Updated!", "success");
              } else {
                await onAdd(tx);
                toast("Added!", "success");
              }
            } catch {
              toast("Failed to save transaction", "error");
            }
          }}
          onClose={() => { setShowForm(false); setEditTx(null); }} />
      </Modal>
    </div>
  );
}

// ============================================================
// IMPORT PAGE
// ============================================================
function ImportPage({ categories, onImport, toast }) {
  const vw = useViewport();
  const isMobile = vw < 640;
  const isDesktop = vw >= 1024;
  const [stage, setStage] = useState("upload"); // upload | parsing | preview | done
  const [parsedData, setParsedData] = useState(null);
  const [editableRows, setEditableRows] = useState([]);
  const [rawText, setRawText] = useState("");
  const [dragging, setDragging] = useState(false);
  const [loadingFile, setLoadingFile] = useState(false);
  const fileRef = useRef();

  const handleParse = () => {
    if (!rawText.trim()) { toast("Paste some statement text first!", "error"); return; }
    setStage("parsing");
    setTimeout(() => {
      const result = parseMandiriStatement(rawText);
      setParsedData(result);
      setEditableRows(result.transactions.map(t => ({ ...t })));
      setStage("preview");
    }, 600);
  };

  const handleFile = async (file) => {
    if (!file) return;
    try {
      setLoadingFile(true);
      if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
        const text = await extractTextFromPDF(file);
        setRawText(text);
        toast(`PDF loaded: ${file.name}`, "success");
        return;
      }
      if (file.type === "text/plain" || file.name.toLowerCase().endsWith(".txt")) {
        const text = await file.text();
        setRawText(text);
        toast(`Text loaded: ${file.name}`, "success");
        return;
      }
      toast("Unsupported file type. Use PDF or TXT.", "error");
    } catch {
      toast("Failed parsing PDF. Try paste text mode.", "error");
    } finally {
      setLoadingFile(false);
    }
  };

  const handleDrop = async (e) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files[0];
    await handleFile(file);
  };

  const updateRow = (i, key, val) => {
    setEditableRows(p => p.map((r, ri) => ri === i ? { ...r, [key]: val } : r));
  };

  const confirmImport = async () => {
    try {
      const importedCount = await onImport(editableRows);
      toast(`Imported ${importedCount || 0} transactions!`, "success");
      setStage("done");
      setRawText("");
      setParsedData(null);
      setEditableRows([]);
    } catch {
      toast("Import failed to persist to Supabase.", "error");
    }
  };

  if (stage === "done") return (
    <div style={{ textAlign: "center", padding: 60 }}>
      <div style={{ fontSize: 64, marginBottom: 16 }}>✅</div>
      <h2 style={{ color: "#22c55e", margin: "0 0 8px" }}>Import Complete!</h2>
      <p style={{ color: "#64748b" }}>All transactions saved.</p>
      <Btn onClick={() => setStage("upload")} style={{ marginTop: 16 }}>Import Another</Btn>
    </div>
  );

  if (stage === "parsing") return (
    <div style={{ textAlign: "center", padding: 60 }}>
      <div style={{ fontSize: 48, marginBottom: 16 }}>⚙️</div>
      <p style={{ color: "#94a3b8" }}>Parsing statement...</p>
    </div>
  );

  if (stage === "preview" && parsedData) {
    const totalIncome = editableRows.filter(t => t.type === "income").reduce((s, t) => s + t.amount, 0);
    const totalExpense = editableRows.filter(t => t.type === "expense").reduce((s, t) => s + t.amount, 0);
    const lowConf = editableRows.filter(t => t.confidence < 0.5).length;

    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 20, width: "100%", maxWidth: 1040, marginInline: "auto" }}>
        {/* Summary */}
        <div style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 16, padding: 20 }}>
          <h3 style={{ margin: "0 0 16px", fontSize: 15, color: "#cbd5e1" }}>Import Summary</h3>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 12 }}>
            <StatCard label="Transactions" value={editableRows.length} icon="📋" color="#6366f1" />
            <StatCard label="Total Income" value={formatIDR(totalIncome)} icon="💰" color="#22c55e" />
            <StatCard label="Total Expense" value={formatIDR(totalExpense)} icon="💸" color="#ef4444" />
            <StatCard label="Low Confidence" value={lowConf} icon="⚠️" color="#f59e0b" sub="Need review" />
            {parsedData.header.openingBalance && <StatCard label="Opening Balance" value={formatIDR(parsedData.header.openingBalance)} icon="🏦" color="#94a3b8" />}
            {parsedData.header.closingBalance && <StatCard label="Closing Balance" value={formatIDR(parsedData.header.closingBalance)} icon="🏦" color="#94a3b8" />}
          </div>
        </div>

        {/* Editable preview */}
        <div style={{ background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 16, overflow: "hidden" }}>
          <div style={{ padding: "12px 16px", borderBottom: "1px solid rgba(255,255,255,0.06)", fontSize: 13, color: "#64748b" }}>
            Review and edit before importing. Yellow rows = low confidence.
          </div>
          <div style={{ overflowX: "auto", maxHeight: 400 }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead style={{ background: "rgba(255,255,255,0.03)", position: "sticky", top: 0 }}>
                <tr>
                  {["Date", "Type", "Amount", "Category", "Description", "Confidence"].map(h => (
                    <th key={h} style={{ padding: "10px 12px", color: "#64748b", fontSize: 12, fontWeight: 600, textAlign: "left" }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {editableRows.map((row, i) => {
                  const isLow = row.confidence < 0.5;
                  return (
                    <tr key={i} style={{ background: isLow ? "rgba(245, 158, 11, 0.06)" : "transparent" }}>
                      <td style={{ padding: "8px 12px" }}>
                        <input type="date" value={row.date} onChange={e => updateRow(i, "date", e.target.value)}
                          style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 6, padding: "4px 8px", color: "#f1f5f9", fontSize: 12, fontFamily: "inherit" }} />
                      </td>
                      <td style={{ padding: "8px 12px" }}>
                        <select value={row.type} onChange={e => updateRow(i, "type", e.target.value)}
                          style={{ background: "#1e293b", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 6, padding: "4px 8px", color: "#f1f5f9", fontSize: 12, fontFamily: "inherit" }}>
                          <option value="income">income</option>
                          <option value="expense">expense</option>
                        </select>
                      </td>
                      <td style={{ padding: "8px 12px", fontWeight: 700, color: row.type === "income" ? "#22c55e" : "#ef4444", fontVariantNumeric: "tabular-nums", fontSize: 13 }}>
                        {formatIDR(row.amount)}
                      </td>
                      <td style={{ padding: "8px 12px" }}>
                        <select value={row.category} onChange={e => updateRow(i, "category", e.target.value)}
                          style={{ background: "#1e293b", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 6, padding: "4px 8px", color: "#f1f5f9", fontSize: 12, fontFamily: "inherit" }}>
                          {categories.map(c => <option key={c.id} value={c.id}>{c.icon} {c.name}</option>)}
                        </select>
                      </td>
                      <td style={{ padding: "8px 12px", maxWidth: 220 }}>
                        <input value={row.description} onChange={e => updateRow(i, "description", e.target.value)}
                          style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 6, padding: "4px 8px", color: "#f1f5f9", fontSize: 12, width: "100%", fontFamily: "inherit" }} />
                      </td>
                      <td style={{ padding: "8px 12px" }}>
                        <div style={{
                          display: "inline-flex", alignItems: "center", gap: 4, padding: "2px 8px", borderRadius: 99,
                          background: isLow ? "#f59e0b22" : "#22c55e22",
                          color: isLow ? "#f59e0b" : "#22c55e", fontSize: 11, fontWeight: 700,
                        }}>
                          {isLow ? "⚠️" : "✓"} {Math.round((row.confidence || 0) * 100)}%
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div style={{ display: "flex", gap: 12, justifyContent: "flex-end" }}>
          <Btn variant="ghost" onClick={() => setStage("upload")}>← Back</Btn>
          <Btn variant="success" onClick={confirmImport}>✓ Import {editableRows.length} Transactions</Btn>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20, width: "100%", maxWidth: 1040, marginInline: "auto" }}>
      <div style={{ background: "rgba(99,102,241,0.1)", border: "1px solid rgba(99,102,241,0.3)", borderRadius: 12, padding: "14px 18px", fontSize: 14, color: "#a5b4fc" }}>
        💡 <strong>How it works:</strong> Copy-paste your bank statement text (from PDF viewer or e-banking export), and the parser will extract all transactions automatically.
      </div>

      {/* Drop zone */}
      <div
        onDragOver={e => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        onClick={() => fileRef.current?.click()}
        style={{
          border: `2px dashed ${dragging ? "#6366f1" : "rgba(255,255,255,0.15)"}`,
          borderRadius: 16, padding: isMobile ? "24px 14px" : "32px 24px", textAlign: "center", cursor: "pointer",
          background: dragging ? "rgba(99,102,241,0.08)" : "rgba(255,255,255,0.02)",
          transition: "all 0.2s",
        }}>
        <div style={{ fontSize: 40, marginBottom: 12 }}>📄</div>
        <div style={{ color: "#94a3b8", fontSize: 14 }}>Drop PDF here (requires browser PDF.js support)</div>
        <div style={{ color: "#475569", fontSize: 12, marginTop: 4 }}>or use text paste below</div>
        <input
          ref={fileRef}
          type="file"
          accept=".pdf,.txt"
          style={{ display: "none" }}
          onChange={async (e) => {
            const file = e.target.files?.[0];
            await handleFile(file);
            e.target.value = "";
          }}
        />
      </div>

      <div style={{ position: "relative", display: "flex", alignItems: "center", gap: 12 }}>
        <div style={{ flex: 1, height: 1, background: "rgba(255,255,255,0.08)" }} />
        <span style={{ color: "#475569", fontSize: 13 }}>OR paste text</span>
        <div style={{ flex: 1, height: 1, background: "rgba(255,255,255,0.08)" }} />
      </div>

      <textarea
        value={rawText}
        onChange={e => setRawText(e.target.value)}
        placeholder={`Paste your bank statement text here...\n\nExample:\n01/01/2024  +8.500.000,00  9.000.000,00  GAJI BULANAN PT ANUGERAH\n02/01/2024  -150.000,00  8.850.000,00  Alfamart sembako\n03/01/2024  -75.000,00  8.775.000,00  INDOSAT IOH...`}
        rows={isDesktop ? 12 : 10}
        style={{
          background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.1)",
          borderRadius: 12, padding: 16, color: "#e2e8f0", fontSize: 13, fontFamily: "monospace",
          resize: "vertical", outline: "none", width: "100%", boxSizing: "border-box",
        }}
      />

      <Btn onClick={handleParse} style={{ alignSelf: isMobile ? "stretch" : "flex-start", justifyContent: "center" }}>
        {loadingFile ? "Loading file..." : "⚙️ Parse Statement"}
      </Btn>
    </div>
  );
}

// ============================================================
// CATEGORIES PAGE
// ============================================================
function CategoriesPage({ categories, onAdd, toast }) {
  const vw = useViewport();
  const isMobile = vw < 640;
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ name: "", type: "expense", color: "#6366f1", icon: "📦" });

  const expCats = categories.filter(c => c.type === "expense");
  const incCats = categories.filter(c => c.type === "income");

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
        <h2 style={{ margin: 0, fontSize: 20, color: "#f1f5f9" }}>Categories</h2>
        <Btn onClick={() => setShowAdd(true)}>+ Add Category</Btn>
      </div>

      <CategorySection cats={expCats} title="Expense Categories" />
      <CategorySection cats={incCats} title="Income Categories" />

      <Modal open={showAdd} onClose={() => setShowAdd(false)} title="Add Category" width={400}>
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <Input label="Name" value={form.name} onChange={e => setForm(p => ({ ...p, name: e.target.value }))} />
          <Select label="Type" value={form.type} onChange={e => setForm(p => ({ ...p, type: e.target.value }))}>
            <option value="expense">Expense</option>
            <option value="income">Income</option>
          </Select>
          <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: 12 }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <label style={{ fontSize: 13, color: "#94a3b8" }}>Color</label>
              <input type="color" value={form.color} onChange={e => setForm(p => ({ ...p, color: e.target.value }))}
                style={{ width: "100%", height: 40, borderRadius: 8, border: "1px solid rgba(255,255,255,0.1)", background: "transparent", cursor: "pointer" }} />
            </div>
            <Input label="Icon (emoji)" value={form.icon} onChange={e => setForm(p => ({ ...p, icon: e.target.value }))} />
          </div>
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
            <Btn variant="ghost" onClick={() => setShowAdd(false)}>Cancel</Btn>
            <Btn onClick={() => { if (form.name) { onAdd(form); toast("Category added!", "success"); setShowAdd(false); } }}>Add</Btn>
          </div>
        </div>
      </Modal>
    </div>
  );
}

// ============================================================
// MAIN APP
// ============================================================
export default function App({ onLogout }) {
  const vw = useViewport();
  const isMobile = vw < 640;
  const mobileNavBehavior = vw < 900;
  const store = useFinanceStore("admin");
  const [dateFilter, setDateFilter] = useState({ mode: "month", from: "", to: "" });
  const filteredTransactions = useMemo(
    () => store.transactions.filter(t => inDateRange(t.date, dateFilter.mode, dateFilter.from, dateFilter.to)),
    [store.transactions, dateFilter],
  );
  const analytics = useAnalytics(filteredTransactions);
  const { toasts, show: toast } = useToast();
  const [page, setPage] = useState("dashboard");
  const [headerVisible, setHeaderVisible] = useState(true);
  const [headerCompact, setHeaderCompact] = useState(false);

  useEffect(() => {
    if (!mobileNavBehavior) return;
    let lastY = window.scrollY;
    let ticking = false;

    const update = () => {
      const y = window.scrollY;
      const delta = y - lastY;
      const absDelta = Math.abs(delta);
      const nearTop = y < 18;

      if (nearTop) {
        setHeaderVisible(true);
        setHeaderCompact(false);
      } else {
        if (y > 36) setHeaderCompact(true);
        if (absDelta > 6) {
          if (delta > 0 && y > 140) setHeaderVisible(false);
          if (delta < 0) setHeaderVisible(true);
        }
      }
      lastY = y;
      ticking = false;
    };

    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(update);
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [mobileNavBehavior]);

  const effectiveHeaderVisible = mobileNavBehavior ? headerVisible : true;
  const effectiveHeaderCompact = mobileNavBehavior ? headerCompact : false;

  const NAV = [
    { id: "dashboard", label: "Dashboard", icon: "◉" },
    { id: "transactions", label: "Transactions", icon: "⇌" },
    { id: "import", label: "Import", icon: "↥" },
    { id: "categories", label: "Categories", icon: "◈" },
  ];

  return (
    <div style={{ minHeight: "100vh", position: "relative", display: "flex", flexDirection: "column", width: "100%" }}>
      <style>{`
        @keyframes navGlow { 0%,100%{box-shadow:0 0 0 0 rgba(124,156,255,0)} 50%{box-shadow:0 0 24px -6px rgba(124,156,255,0.55)} }
      `}</style>

      <header style={{
        position: "sticky", top: 0, zIndex: 100,
        borderBottom: "1px solid var(--border)",
        background: "linear-gradient(180deg, rgba(5,7,13,0.85), rgba(5,7,13,0.65))",
        backdropFilter: "blur(14px) saturate(140%)",
        WebkitBackdropFilter: "blur(14px) saturate(140%)",
        transform: mobileNavBehavior ? (effectiveHeaderVisible ? "translateY(0)" : "translateY(-105%)") : "translateY(0)",
        opacity: mobileNavBehavior ? (effectiveHeaderVisible ? 1 : 0.92) : 1,
        transition: "transform .26s ease, opacity .2s ease, background .2s ease",
      }}>
        <div style={{
          width: "100%", padding: isMobile
            ? (effectiveHeaderCompact ? "6px 10px" : "10px 12px")
            : "0 clamp(14px, 2.4vw, 32px)",
          display: "flex", alignItems: isMobile ? "stretch" : "center", justifyContent: "space-between",
          minHeight: effectiveHeaderCompact && isMobile ? 52 : 62, gap: isMobile ? (effectiveHeaderCompact ? 6 : 8) : 12, flexWrap: "wrap",
          flexDirection: isMobile ? "column" : "row",
          transition: "padding .22s ease, min-height .22s ease, gap .22s ease",
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, width: isMobile ? "100%" : "auto", justifyContent: isMobile ? "space-between" : "flex-start" }}>
            <span style={{
              fontSize: 20, color: "#7c9cff",
              textShadow: "0 0 14px rgba(124,156,255,0.6)",
            }}>◈</span>
            <span style={{ fontWeight: 700, fontSize: 17, letterSpacing: "-0.02em" }}>FinTrack</span>
            <span className="neon-text" style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.14em" }}>/ID</span>
          </div>

          <nav style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr 1fr" : "repeat(4, auto)", gap: 4, padding: 4, borderRadius: 12, border: "1px solid var(--border)", background: "rgba(255,255,255,0.03)", width: isMobile ? "100%" : "auto" }}>
            {NAV.map(n => {
              const active = page === n.id;
              return (
                <button
                  key={n.id}
                  onClick={() => setPage(n.id)}
                  style={{
                    display: "flex", alignItems: "center", justifyContent: "center", gap: isMobile ? 6 : 8,
                    padding: isMobile ? "8px 6px" : "7px 14px", borderRadius: 9,
                    border: "1px solid transparent",
                    background: active
                      ? "linear-gradient(135deg, rgba(124,156,255,0.22), rgba(168,85,247,0.18))"
                      : "transparent",
                    color: active ? "#e0e7ff" : "var(--text-mute)",
                    borderColor: active ? "rgba(124,156,255,0.35)" : "transparent",
                    fontSize: isMobile ? 12 : 13, fontWeight: 600, cursor: "pointer",
                    transition: "all .18s ease",
                    boxShadow: active ? "0 10px 28px -14px rgba(124,156,255,0.6)" : "none",
                    minWidth: 0,
                  }}
                  onMouseEnter={e => { if (!active) e.currentTarget.style.color = "#cbd5e1"; }}
                  onMouseLeave={e => { if (!active) e.currentTarget.style.color = "var(--text-mute)"; }}
                >
                  <span style={{ fontSize: 14 }}>{n.icon}</span> {n.label}
                </button>
              );
            })}
          </nav>

          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, fontSize: 12.5, color: "var(--text-mute)", width: isMobile ? "100%" : "auto" }}>
            <span style={{
              padding: "4px 10px", borderRadius: 99,
              border: "1px solid var(--border)",
              background: "rgba(34,197,94,0.08)",
              color: "#86efac", fontWeight: 600, letterSpacing: "0.04em",
            }}>● {store.transactions.length} txs</span>
            <button onClick={onLogout} style={{
              background: "transparent", border: "1px solid var(--border)",
              color: "var(--text-dim)", borderRadius: 9, padding: "6px 12px",
              fontSize: 12, cursor: "pointer", transition: "all .15s",
            }}
              onMouseEnter={e => { e.currentTarget.style.color = "#fecaca"; e.currentTarget.style.borderColor = "rgba(239,68,68,0.4)"; }}
              onMouseLeave={e => { e.currentTarget.style.color = "var(--text-dim)"; e.currentTarget.style.borderColor = "var(--border)"; }}
            >Logout</button>
          </div>
        </div>
      </header>

      <main style={{
        width: "100%", padding: "clamp(16px, 2.4vw, 28px)", flex: 1,
        animation: "fadeUp .28s ease",
      }}>
        {page === "dashboard" && (
          <DashboardPage categories={store.categories} analytics={analytics} dateFilter={dateFilter} setDateFilter={setDateFilter} />
        )}
        {page === "transactions" && (
          <TransactionsPage
            transactions={store.transactions} categories={store.categories}
            onAdd={store.addTransaction} onEdit={store.updateTransaction}
            onDelete={store.deleteTransaction} onBulkDelete={store.bulkDelete}
            toast={toast}
          />
        )}
        {page === "import" && (
          <ImportPage categories={store.categories} onImport={store.importTransactions} toast={toast} />
        )}
        {page === "categories" && (
          <CategoriesPage categories={store.categories} onAdd={store.addCategory} toast={toast} />
        )}
      </main>

      <footer style={{
        borderTop: "1px solid var(--border)",
        padding: "14px clamp(14px, 2.4vw, 32px)",
        textAlign: "center", fontSize: 12, color: "var(--text-mute)",
      }}>
        FinTrack ID · Supabase persisted · v2026
      </footer>

      <ToastContainer toasts={toasts} />
    </div>
  );
}
