import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import {
  LineChart, Line, BarChart, Bar, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer
} from "recharts";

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
// SAMPLE SEED DATA
// ============================================================
function generateSeedData() {
  const now = new Date();
  const txs = [];
  const months = 6;
  let id = 1;

  const expenseTemplates = [
    { desc: "Alfamart - Groceries", cat: "food", base: 150000 },
    { desc: "GoPay Top Up - Transport", cat: "transport", base: 50000 },
    { desc: "Indosat IOH - Monthly Plan", cat: "bills", base: 75000 },
    { desc: "Netflix Subscription", cat: "subscriptions", base: 65000 },
    { desc: "Shopee - Shopping", cat: "shopping", base: 250000 },
    { desc: "Warung Makan Padang", cat: "food", base: 35000 },
    { desc: "Biaya administrasi BCA", cat: "fees", base: 17000 },
    { desc: "Grab - Ojek Online", cat: "transport", base: 30000 },
    { desc: "Guardian - Vitamins", cat: "health", base: 120000 },
    { desc: "Penarikan tunai ATM", cat: "cash", base: 500000 },
  ];

  for (let m = months - 1; m >= 0; m--) {
    const d = new Date(now.getFullYear(), now.getMonth() - m, 1);
    const yr = d.getFullYear();
    const mo = d.getMonth();

    // Salary
    txs.push({
      id: `tx-${id++}`, date: `${yr}-${String(mo + 1).padStart(2, "0")}-05`,
      type: "income", amount: 8500000, category: "salary",
      description: "Gaji Bulanan - PT Anugerah Mitrautama", merchant: "PT Anugerah",
      source: "manual", rawRemarks: "GAJI BULANAN",
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    });

    // Random expenses
    const numExp = 8 + Math.floor(Math.random() * 6);
    for (let i = 0; i < numExp; i++) {
      const t = expenseTemplates[Math.floor(Math.random() * expenseTemplates.length)];
      const day = 1 + Math.floor(Math.random() * 27);
      const amount = Math.round(t.base * (0.8 + Math.random() * 0.6) / 1000) * 1000;
      txs.push({
        id: `tx-${id++}`,
        date: `${yr}-${String(mo + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
        type: "expense", amount, category: t.cat,
        description: t.desc, merchant: t.desc.split(" - ")[0],
        source: "manual", rawRemarks: t.desc,
        createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
      });
    }

    // Occasional transfer in
    if (m % 2 === 0) {
      txs.push({
        id: `tx-${id++}`,
        date: `${yr}-${String(mo + 1).padStart(2, "0")}-15`,
        type: "income", amount: 1500000, category: "transfer_in",
        description: "Transfer dari Orang Tua", source: "manual",
        rawRemarks: "TRANSFER DARI IBU",
        createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
      });
    }
  }

  return txs.sort((a, b) => b.date.localeCompare(a.date));
}

// ============================================================
// PERSISTENCE
// ============================================================
const LS_KEYS = { transactions: "finapp_txs", categories: "finapp_cats" };

function loadFromStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch { return fallback; }
}

function saveToStorage(key, data) {
  try { localStorage.setItem(key, JSON.stringify(data)); } catch {}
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

function fingerprint(tx) {
  return `${tx.date}|${tx.amount}|${(tx.rawRemarks || tx.description || "").toLowerCase().trim().slice(0, 40)}`;
}

function uid() {
  return `tx-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function monthKey(dateStr) {
  return dateStr.slice(0, 7);
}

function monthLabel(key) {
  const [y, m] = key.split("-");
  return new Date(+y, +m - 1, 1).toLocaleDateString("id-ID", { month: "short", year: "2-digit" });
}

// ============================================================
// PDF PARSER (browser-safe, pdf.js-free fallback with textarea paste)
// ============================================================
function parseMandiriStatement(text) {
  const lines = text.split("\n").map(l => l.trim()).filter(Boolean);
  const transactions = [];
  const header = {};

  // Extract header info
  const accMatch = text.match(/(\d{3}[-\s]?\d{3}[-\s]?\d{3}[-\s]?\d+)/);
  if (accMatch) header.accountNumber = accMatch[1].replace(/\s/g, "");

  const balanceMatch = text.match(/Saldo Awal[:\s]+([\d.,]+)/i);
  if (balanceMatch) header.openingBalance = parseIDRAmount(balanceMatch[1]);

  const closeMatch = text.match(/Saldo Akhir[:\s]+([\d.,]+)/i);
  if (closeMatch) header.closingBalance = parseIDRAmount(closeMatch[1]);

  const periodMatch = text.match(/(\d{2}[-\/]\d{2}[-\/]\d{4})\s*[-–]\s*(\d{2}[-\/]\d{2}[-\/]\d{4})/);
  if (periodMatch) {
    header.periodStart = periodMatch[1];
    header.periodEnd = periodMatch[2];
  }

  // Transaction row pattern: date, amount (+/-), balance, remarks
  // Typical: 01/01/2024  +1.000.000,00  9.000.000,00  Transfer dari BCA
  const txPattern = /(\d{2}[\/\-]\d{2}[\/\-]\d{4})\s+([-+][\d.,]+)\s+([\d.,]+)\s+(.+?)(?=\d{2}[\/\-]\d{2}[\/\-]\d{4}|$)/gs;
  let match;
  while ((match = txPattern.exec(text)) !== null) {
    const [, rawDate, rawAmount, rawBal, rawRemarks] = match;
    const [d, m, y] = rawDate.split(/[\/\-]/);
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

  // Fallback: line-by-line heuristic
  if (transactions.length === 0) {
    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      const dateMatch = line.match(/^(\d{2})[\/\-](\d{2})[\/\-](\d{4})/);
      if (dateMatch) {
        const date = `${dateMatch[3]}-${dateMatch[2]}-${dateMatch[1]}`;
        const amountMatch = line.match(/([-+][\d.,]{3,})/);
        if (amountMatch) {
          const rawAmount = amountMatch[1];
          const amount = parseIDRAmount(rawAmount);
          let remarks = line.replace(dateMatch[0], "").replace(amountMatch[0], "").trim();
          // Merge continuation lines
          let j = i + 1;
          while (j < lines.length && !lines[j].match(/^\d{2}[\/\-]\d{2}[\/\-]\d{4}/)) {
            const cont = lines[j];
            if (cont.match(/^[\d.,]+$/) || cont.length < 3) { j++; continue; }
            remarks += " " + cont;
            j++;
          }
          remarks = remarks.replace(/\s+/g, " ").trim();
          if (remarks.length > 0 && !isNaN(amount)) {
            const { category, confidence } = autoCategorize(remarks, amount);
            transactions.push({
              id: uid(), date, amount: Math.abs(amount),
              type: amount >= 0 ? "income" : "expense",
              category, description: remarks, rawRemarks: remarks,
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
  const pdfjs = await import("https://esm.sh/pdfjs-dist@4.6.82/build/pdf.min.mjs");
  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjs.getDocument({ data: buffer });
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
function useFinanceStore() {
  const [transactions, setTransactions] = useState(() =>
    loadFromStorage(LS_KEYS.transactions, generateSeedData())
  );
  const [categories, setCategories] = useState(() =>
    loadFromStorage(LS_KEYS.categories, ALL_DEFAULT_CATEGORIES)
  );

  useEffect(() => { saveToStorage(LS_KEYS.transactions, transactions); }, [transactions]);
  useEffect(() => { saveToStorage(LS_KEYS.categories, categories); }, [categories]);

  const addTransaction = useCallback((tx) => {
    setTransactions(prev => [{ ...tx, id: uid(), createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }, ...prev]);
  }, []);

  const updateTransaction = useCallback((id, updates) => {
    setTransactions(prev => prev.map(t => t.id === id ? { ...t, ...updates, updatedAt: new Date().toISOString() } : t));
  }, []);

  const deleteTransaction = useCallback((id) => {
    setTransactions(prev => prev.filter(t => t.id !== id));
  }, []);

  const bulkDelete = useCallback((ids) => {
    setTransactions(prev => prev.filter(t => !ids.has(t.id)));
  }, []);

  const importTransactions = useCallback((txs) => {
    setTransactions(prev => {
      const existing = new Set(prev.map(fingerprint));
      const unique = txs.filter(t => !existing.has(fingerprint(t)));
      return [...unique, ...prev].sort((a, b) => b.date.localeCompare(a.date));
    });
  }, []);

  const addCategory = useCallback((cat) => {
    setCategories(prev => [...prev, { ...cat, id: `cat-${Date.now()}` }]);
  }, []);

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
    const now = new Date();
    const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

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

    const cur = byMonth[currentMonth] || { income: 0, expense: 0, txs: [] };
    const totalIncome = transactions.filter(t => t.type === "income").reduce((s, t) => s + t.amount, 0);
    const totalExpense = transactions.filter(t => t.type === "expense").reduce((s, t) => s + t.amount, 0);

    // Category breakdown for current month
    const catBreakdown = {};
    cur.txs.filter(t => t.type === "expense").forEach(t => {
      catBreakdown[t.category] = (catBreakdown[t.category] || 0) + t.amount;
    });

    const pieData = Object.entries(catBreakdown)
      .map(([id, value]) => ({ id, value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 8);

    return {
      monthlyData, totalIncome, totalExpense,
      netCashflow: totalIncome - totalExpense,
      currentMonthIncome: cur.income,
      currentMonthExpense: cur.expense,
      pieData,
      recentTransactions: transactions.slice(0, 8),
    };
  }, [transactions]);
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
        padding: 28, width: "100%", maxWidth: width, maxHeight: "90vh", overflowY: "auto",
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

  const handleSave = () => {
    if (!form.amount || !form.date || !form.description) return;
    onSave({ ...form, amount: parseFloat(form.amount) });
    onClose();
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Input label="Date" type="date" value={form.date} onChange={e => set("date", e.target.value)} />
        <Select label="Type" value={form.type} onChange={e => set("type", e.target.value)}>
          <option value="income">Income</option>
          <option value="expense">Expense</option>
        </Select>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Input label="Amount (IDR)" type="number" placeholder="0" value={form.amount} onChange={e => set("amount", e.target.value)} />
        <Select label="Category" value={form.category} onChange={e => set("category", e.target.value)}>
          {filteredCats.map(c => <option key={c.id} value={c.id}>{c.icon} {c.name}</option>)}
        </Select>
      </div>
      <Input label="Description *" placeholder="e.g. Makan siang di warung..." value={form.description} onChange={e => set("description", e.target.value)} />
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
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
function DashboardPage({ transactions, categories, analytics }) {
  const getCat = id => categories.find(c => c.id === id);
  const COLORS = categories.map(c => c.color);

  const CustomTooltip = ({ active, payload, label }) => {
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
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
      {/* Stat Cards */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 16 }}>
        <StatCard label="Total Income" value={formatIDR(analytics.totalIncome)} icon="💰" color="#22c55e" />
        <StatCard label="Total Expense" value={formatIDR(analytics.totalExpense)} icon="💸" color="#ef4444" />
        <StatCard label="Net Cashflow" value={formatIDR(analytics.netCashflow)} icon="📊"
          color={analytics.netCashflow >= 0 ? "#22c55e" : "#ef4444"} />
        <StatCard label="This Month" value={formatIDR(analytics.currentMonthIncome - analytics.currentMonthExpense)}
          icon="📅" color="#6366f1"
          sub={`In: ${formatIDR(analytics.currentMonthIncome)} | Out: ${formatIDR(analytics.currentMonthExpense)}`} />
      </div>

      {/* Charts row */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }}>
        {/* Bar chart */}
        <div style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 16, padding: 20 }}>
          <h3 style={{ margin: "0 0 16px", fontSize: 15, color: "#cbd5e1", fontWeight: 600 }}>Monthly Income vs Expense</h3>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={analytics.monthlyData} margin={{ top: 0, right: 0, left: -20, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
              <XAxis dataKey="month" stroke="#475569" tick={{ fill: "#64748b", fontSize: 12 }} />
              <YAxis stroke="#475569" tick={{ fill: "#64748b", fontSize: 11 }} tickFormatter={v => `${(v / 1e6).toFixed(1)}M`} />
              <Tooltip content={<CustomTooltip />} />
              <Bar dataKey="income" fill="#22c55e" radius={[4, 4, 0, 0]} name="Income" />
              <Bar dataKey="expense" fill="#ef4444" radius={[4, 4, 0, 0]} name="Expense" />
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Donut chart */}
        <div style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 16, padding: 20 }}>
          <h3 style={{ margin: "0 0 16px", fontSize: 15, color: "#cbd5e1", fontWeight: 600 }}>Expense by Category (This Month)</h3>
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <ResponsiveContainer width={160} height={160}>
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
            <Tooltip content={<CustomTooltip />} />
            <Line type="monotone" dataKey="net" stroke="#6366f1" strokeWidth={2.5} dot={{ r: 4, fill: "#6366f1" }} name="Net" />
          </LineChart>
        </ResponsiveContainer>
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
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <span style={{ fontSize: 22 }}>{cat?.icon || "💳"}</span>
                  <div>
                    <div style={{ fontSize: 14, color: "#e2e8f0", fontWeight: 500 }}>{tx.description}</div>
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

  const paged = filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
  const totalPages = Math.ceil(filtered.length / PAGE_SIZE);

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
        <div style={{ flex: "1 1 200px" }}>
          <Input placeholder="🔍  Search description, merchant..." value={search} onChange={e => { setSearch(e.target.value); setPage(0); }} />
        </div>
        <select value={filterType} onChange={e => { setFilterType(e.target.value); setPage(0); }} style={{ background: "#1e293b", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 10, padding: "10px 14px", color: "#f1f5f9", fontSize: 13, fontFamily: "inherit" }}>
          <option value="all">All Types</option>
          <option value="income">Income</option>
          <option value="expense">Expense</option>
        </select>
        <select value={filterCat} onChange={e => { setFilterCat(e.target.value); setPage(0); }} style={{ background: "#1e293b", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 10, padding: "10px 14px", color: "#f1f5f9", fontSize: 13, fontFamily: "inherit" }}>
          <option value="all">All Categories</option>
          {categories.map(c => <option key={c.id} value={c.id}>{c.icon} {c.name}</option>)}
        </select>
        <Input type="date" value={filterDateFrom} onChange={e => setFilterDateFrom(e.target.value)} style={{ width: 140 }} />
        <Input type="date" value={filterDateTo} onChange={e => setFilterDateTo(e.target.value)} style={{ width: 140 }} />
        <Btn variant="ghost" onClick={exportCSV}>⬇ CSV</Btn>
        {selected.size > 0 && (
          <Btn variant="danger" onClick={() => { onBulkDelete(selected); setSelected(new Set()); toast(`Deleted ${selected.size} transactions`, "success"); }}>
            🗑 Delete {selected.size}
          </Btn>
        )}
        <Btn onClick={() => { setEditTx(null); setShowForm(true); }}>+ Add</Btn>
      </div>

      {/* Table */}
      <div style={{ background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 16, overflow: "hidden" }}>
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

        {/* Pagination */}
        {totalPages > 1 && (
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px 16px", borderTop: "1px solid rgba(255,255,255,0.06)", fontSize: 13, color: "#64748b" }}>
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
          onSave={tx => { editTx ? (onEdit(editTx.id, tx), toast("Updated!", "success")) : (onAdd(tx), toast("Added!", "success")); }}
          onClose={() => { setShowForm(false); setEditTx(null); }} />
      </Modal>
    </div>
  );
}

// ============================================================
// IMPORT PAGE
// ============================================================
function ImportPage({ categories, onImport, toast }) {
  const [stage, setStage] = useState("upload"); // upload | parsing | preview | done
  const [parsedData, setParsedData] = useState(null);
  const [editableRows, setEditableRows] = useState([]);
  const [rawText, setRawText] = useState("");
  const [dragging, setDragging] = useState(false);
  const [loadingFile, setLoadingFile] = useState(false);
  const fileRef = useRef();

  const getCat = id => categories.find(c => c.id === id);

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

  const confirmImport = () => {
    onImport(editableRows);
    toast(`Imported ${editableRows.length} transactions!`, "success");
    setStage("done");
    setRawText("");
    setParsedData(null);
    setEditableRows([]);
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
      <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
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
    <div style={{ display: "flex", flexDirection: "column", gap: 20, maxWidth: 700 }}>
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
          borderRadius: 16, padding: "32px 24px", textAlign: "center", cursor: "pointer",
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
        rows={10}
        style={{
          background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.1)",
          borderRadius: 12, padding: 16, color: "#e2e8f0", fontSize: 13, fontFamily: "monospace",
          resize: "vertical", outline: "none", width: "100%", boxSizing: "border-box",
        }}
      />

      <Btn onClick={handleParse} style={{ alignSelf: "flex-start" }}>
        {loadingFile ? "Loading file..." : "⚙️ Parse Statement"}
      </Btn>
    </div>
  );
}

// ============================================================
// CATEGORIES PAGE
// ============================================================
function CategoriesPage({ categories, onAdd, toast }) {
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ name: "", type: "expense", color: "#6366f1", icon: "📦" });

  const expCats = categories.filter(c => c.type === "expense");
  const incCats = categories.filter(c => c.type === "income");

  const CatSection = ({ cats, title }) => (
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

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <h2 style={{ margin: 0, fontSize: 20, color: "#f1f5f9" }}>Categories</h2>
        <Btn onClick={() => setShowAdd(true)}>+ Add Category</Btn>
      </div>

      <CatSection cats={expCats} title="Expense Categories" />
      <CatSection cats={incCats} title="Income Categories" />

      <Modal open={showAdd} onClose={() => setShowAdd(false)} title="Add Category" width={400}>
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <Input label="Name" value={form.name} onChange={e => setForm(p => ({ ...p, name: e.target.value }))} />
          <Select label="Type" value={form.type} onChange={e => setForm(p => ({ ...p, type: e.target.value }))}>
            <option value="expense">Expense</option>
            <option value="income">Income</option>
          </Select>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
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
export default function App() {
  const store = useFinanceStore();
  const analytics = useAnalytics(store.transactions);
  const { toasts, show: toast } = useToast();
  const [page, setPage] = useState("dashboard");

  const NAV = [
    { id: "dashboard", label: "Dashboard", icon: "📊" },
    { id: "transactions", label: "Transactions", icon: "💳" },
    { id: "import", label: "Import PDF", icon: "📥" },
    { id: "categories", label: "Categories", icon: "🏷️" },
  ];

  return (
    <div style={{
      minHeight: "100vh", background: "#060b14",
      fontFamily: "'DM Sans', system-ui, sans-serif", color: "#f1f5f9",
    }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Sans:ital,opsz,wght@0,9..40,300;0,9..40,400;0,9..40,500;0,9..40,600;0,9..40,700;1,9..40,400&display=swap');
        * { box-sizing: border-box; }
        ::-webkit-scrollbar { width: 6px; height: 6px; }
        ::-webkit-scrollbar-track { background: transparent; }
        ::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.12); border-radius: 3px; }
        input[type="checkbox"] { accent-color: #6366f1; width: 15px; height: 15px; cursor: pointer; }
        select option { background: #1e293b; }
        @keyframes slideIn { from { opacity:0; transform:translateX(20px); } to { opacity:1; transform:translateX(0); } }
      `}</style>

      {/* Ambient BG */}
      <div style={{
        position: "fixed", inset: 0, pointerEvents: "none", zIndex: 0,
        background: "radial-gradient(ellipse 80% 60% at 20% 0%, rgba(99,102,241,0.08) 0%, transparent 60%), radial-gradient(ellipse 60% 40% at 80% 100%, rgba(34,197,94,0.05) 0%, transparent 60%)",
      }} />

      <div style={{ position: "relative", zIndex: 1, display: "flex", flexDirection: "column", minHeight: "100vh" }}>
        {/* Header */}
        <header style={{
          borderBottom: "1px solid rgba(255,255,255,0.07)",
          background: "rgba(6,11,20,0.85)", backdropFilter: "blur(12px)",
          position: "sticky", top: 0, zIndex: 100,
        }}>
          <div style={{ maxWidth: 1280, margin: "0 auto", padding: "0 24px", display: "flex", alignItems: "center", justifyContent: "space-between", height: 60 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span style={{ fontSize: 22 }}>💎</span>
              <span style={{ fontWeight: 800, fontSize: 18, letterSpacing: "-0.03em", color: "#f1f5f9" }}>FinTrack</span>
              <span style={{ fontSize: 12, padding: "2px 8px", borderRadius: 99, background: "rgba(99,102,241,0.2)", color: "#a5b4fc", fontWeight: 600 }}>ID</span>
            </div>

            <nav style={{ display: "flex", gap: 4 }}>
              {NAV.map(n => (
                <button key={n.id} onClick={() => setPage(n.id)} style={{
                  background: page === n.id ? "rgba(99,102,241,0.2)" : "none",
                  border: "none", borderRadius: 10, padding: "6px 16px",
                  color: page === n.id ? "#a5b4fc" : "#64748b",
                  cursor: "pointer", fontSize: 14, fontWeight: 600, fontFamily: "inherit",
                  display: "flex", alignItems: "center", gap: 6, transition: "all 0.15s",
                }}>
                  {n.icon} {n.label}
                </button>
              ))}
            </nav>

            <div style={{ fontSize: 13, color: "#475569" }}>
              {store.transactions.length} txs
            </div>
          </div>
        </header>

        {/* Main */}
        <main style={{ maxWidth: 1280, margin: "0 auto", padding: "28px 24px", width: "100%", flex: 1 }}>
          {page === "dashboard" && (
            <DashboardPage transactions={store.transactions} categories={store.categories} analytics={analytics} />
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

        {/* Footer */}
        <footer style={{ borderTop: "1px solid rgba(255,255,255,0.05)", padding: "16px 24px", textAlign: "center", fontSize: 12, color: "#334155" }}>
          FinTrack ID — Personal Finance Dashboard · Data stored locally in your browser
        </footer>
      </div>

      <ToastContainer toasts={toasts} />
    </div>
  );
}
