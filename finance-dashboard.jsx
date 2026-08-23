import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import {
  LineChart, Line, BarChart, Bar, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer
} from "recharts";
import { financeRepository } from "./src/repositories/financeRepository";
import { enrichTransaction, inferPaymentMethod, PAYMENT_METHODS, inferCategory, sanitizeStatementNoise } from "./src/lib/transaction-enrichment";

// ============================================================
// DATA TYPES (as JSDoc for runtime clarity)
// ============================================================
/**
 * @typedef {'income'|'expense'} TxType
 * @typedef {'manual'|'pdf-import'} TxSource
 * @typedef {{ id:string, date:string, type:TxType, amount:number, category:string,
 *   subcategory?:string, description:string, merchant?:string, merchantNormalized?:string,
 *   paymentMethod?:string, paymentChannel?:string, institution?:string, counterparty?:string,
 *   parserConfidence?:'high'|'medium'|'low'|'unknown', parserEvidence?:string[], parserVersion?:string,
 *   merchantSource?:'user'|'parser'|'import'|'unknown', paymentMethodSource?:'user'|'parser'|'import'|'unknown', rawRemarks?:string,
 *   source:TxSource, importSessionId?:string, runningBalance?:number,
 *   accountNumber?:string, bankName?:string, referenceNumber?:string,
 *   createdAt:string, updatedAt:string }} Transaction
 * @typedef {{ id:string, name:string, type:TxType, color:string, icon:string }} Category
 */

// ============================================================
// CONSTANTS & DEFAULTS
// ============================================================
const DEFAULT_EXPENSE_CATEGORIES = [
  { id: "food", name: "Makanan & Minuman", type: "expense", color: "#f97316", icon: "🍔" },
  { id: "transport", name: "Transportasi & Bensin", type: "expense", color: "#3b82f6", icon: "🚗" },
  { id: "bills", name: "Tagihan & Listrik / Air", type: "expense", color: "#8b5cf6", icon: "⚡" },
  { id: "shopping", name: "Belanja & Keperluan", type: "expense", color: "#ec4899", icon: "🛍️" },
  { id: "health", name: "Kesehatan & Obat", type: "expense", color: "#10b981", icon: "💊" },
  { id: "subscriptions", name: "Langganan Aplikasi", type: "expense", color: "#6366f1", icon: "📱" },
  { id: "transfer", name: "Transfer Keluar", type: "expense", color: "#64748b", icon: "↗️" },
  { id: "fees", name: "Biaya Admin Bank", type: "expense", color: "#ef4444", icon: "💳" },
  { id: "cash", name: "Tarik Tunai", type: "expense", color: "#a78bfa", icon: "💵" },
  { id: "ewallet", name: "Top Up E-Wallet", type: "expense", color: "#14b8a6", icon: "📱" },
  { id: "entertainment", name: "Hiburan & Rekreasi", type: "expense", color: "#f59e0b", icon: "🎮" },
  { id: "education", name: "Pendidikan & Buku", type: "expense", color: "#06b6d4", icon: "📚" },
  { id: "laundry", name: "Cuci Pakaian (Laundry)", type: "expense", color: "#0ea5e9", icon: "🧺" },
  { id: "travel", name: "Perjalanan & Wisata", type: "expense", color: "#f472b6", icon: "✈️" },
  { id: "housing", name: "Kos & Tempat Tinggal", type: "expense", color: "#78716c", icon: "🏠" },
  { id: "other_exp", name: "Pengeluaran Lainnya", type: "expense", color: "#6b7280", icon: "📦" },
];
const DEFAULT_INCOME_CATEGORIES = [
  { id: "salary", name: "Gaji Pokok", type: "income", color: "#22c55e", icon: "💼" },
  { id: "transfer_in", name: "Transfer Masuk", type: "income", color: "#84cc16", icon: "↙️" },
  { id: "cashback", name: "Cashback & Poin", type: "income", color: "#fbbf24", icon: "💰" },
  { id: "refund", name: "Pengembalian (Refund)", type: "income", color: "#34d399", icon: "↩️" },
  { id: "sales", name: "Penjualan / Usaha", type: "income", color: "#38bdf8", icon: "🛒" },
  { id: "bonus", name: "Bonus & THR", type: "income", color: "#a3e635", icon: "🎁" },
  { id: "other_inc", name: "Pemasukan Lainnya", type: "income", color: "#4ade80", icon: "💡" },
];

const ALL_DEFAULT_CATEGORIES = [...DEFAULT_EXPENSE_CATEGORIES, ...DEFAULT_INCOME_CATEGORIES];
const DEFAULT_FINANCIAL_ASSUMPTIONS = {
  withdrawalRate: 0.04,
  inflationRate: 0.035,
  expectedReturnRate: 0.10,
  taxAndFeeDrag: 0.015,
  emergencyBufferMonths: 6,
  currentInvestableAsset: null,
  currentInvestableAssetConfigured: false,
  targetYears: null,
};

// Auto-categorization rules
// Auto-categorization rules with rich Indonesian context
const CATEGORIZATION_RULES = [
  // Income Rules
  { patterns: [/\b(gaji\w*|payroll\w*|salary\w*|upah\w*|honor\w*|honorarium|income\s+bulanan|penghasilan|hrd|payslip)\b/i], category: "salary", type: "income" },
  { patterns: [/\b(cashback|shopback|promo\s+cashback|reward|poin\s+reward|diskon|potongan|tarik\s+poin)\b/i], category: "cashback", type: "income" },
  { patterns: [/\b(refund|reversal|pengembalian\s+dana|pengembalian|koreksi|retur|batal\s+transaksi)\b/i], category: "refund", type: "income" },
  { patterns: [/\b(penjualan|sales|tokopedia\s+withdrawal|shopee\s+withdrawal|marketplace\s+payout|settlement|proyek|project|hasil\s+jualan|invoice\s+paid)\b/i], category: "sales", type: "income" },
  { patterns: [/\b(bonus|thr\b|tunjangan|insentif|komisi|dividen|bagi\s+hasil|bunga\s+bank|bunga\s+tabungan|interest|yield)\b/i], category: "bonus", type: "income" },
  { patterns: [/\b(transfer\s+dari|transfer\s+antar|bi\s*fast\s+dari|trf\s+dari|masuk\s+dari|terima\s+dana|incoming\s+transfer|dari\s+bank|dari\s+dompet\s+anak\s+bangsa|dari\s+espay|dari\s+airpay|dari\s+sinar\s+digital)\b/i, /^dari\s+/i], category: "transfer_in", type: "income" },

  // Expense Rules
  { patterns: [/\b(biaya\s+admin(?:istrasi)?|admin(?:istrasi)?\s+bank|admin\s+fee|biaya\s+kartu|biaya\s+rekening|biaya\s+bulanan|transfer\s+fee|biaya\s+bi[-\s]*fast|biaya\s+layanan|materai|meterai|bea\s+meterai|pajak\s+bunga|biaya\s+transfer)\b/i], category: "fees", type: "expense" },
  { patterns: [/\b(penarikan\s+tunai|tarik\s+tunai|cash\s+withdrawal|atm\s+withdrawal|penarikan\s+atm)\b/i], category: "cash", type: "expense" },
  { patterns: [/\b(apple\.com\/bill|apple\s+bill|google\s*play|google\s+storage|icloud|canva|chatgpt|openai|anthropic|claude|claude\.ai|claude\s+pro|github|adobe|microsoft\s*365|office\s*365|dropbox|notion|midjourney|cursor|vercel|supabase|netflix|spotify|youtube\s+premium|disney|hotstar|vidio|wetv|iqiyi|viu|prime\s+video|amazon\s+prime|hbo|langganan|subscription|membership)\b/i], category: "subscriptions", type: "expense" },
  { patterns: [/\b(xxi|cinema\s*xxi|21\s*cineplex|cgv|cinepolis|flix|bioskop|mtix|m-tix|steam|playstation|psn|xbox|nintendo|garena|coda\s*shop|codashop|unipin|qpon|coda|codapayments|coda\s+payments|itemku|mobile\s+legends|valorant|genshin|roblox|timezone|amazone|kidzania|karaoke|inul\s+vizta|masterpiece|happy\s+puppy|billiard|bowling|game|hiburan|ansena)\b/i], category: "entertainment", type: "expense" },
  { patterns: [/\b(pln|listrik|token\s+listrik|pdam|pam\s+jaya|tirta|gas\s+bumi|pgn|telkomsel|tsel|by\.u|by\s+u|indosat|im3|ioh|indosat\s+gsm|xl\b|xl\s+axiata|axis\b|smartfren|tri\b|three\b|pulsa|paket\s*data|pasca\s*bayar|pascabayar|halo|prio|indihome|telkom\b|biznet|first\s+media|myrepublic|cbn|oxygen|iconnet|bpjs|bpjs\s+kesehatan|bpjs\s+ketenagakerjaan|pajak|pbb|samsat|pkb|java\s+cell|cellular|konter\b|voucher\b)\b/i], category: "bills", type: "expense" },
  { patterns: [/\b(laundry|loundry|loondry|loondryman|laundryman|sandhang|sandhang\s+wash|cuci\s+baju|cuci\s+kiloan|dry\s+clean|jasa\s+cuci)\b/i], category: "laundry", type: "expense" },
  { patterns: [/\b(kos\b|kost\b|kosan\b|kontrakan|sewa\s+rumah|sewa\s+kos|sewa\s+apartemen|apartemen|ipl\b|iuran\s+warga|maintenance\s*fee|tagihan\s+kos|pengelola\s+gedung)\b/i], category: "housing", type: "expense" },
  { patterns: [/\b(gojek(?!.*gofood)|goride|gocar|grab(?!.*grabfood)|grabbike|grabcar|maxim|indrive|bluebird|blue\s+bird|mybluebird|taxi|mrt|lrt|krl|commuter|kai\b|kereta|transjakarta|busway|damri|jaklingko|spbu|pertamina|shell|bp[-\s]*akr|vivo\b|bensin|pertalite|pertamax|solar|dexlite|tol\b|e-?toll|etoll|jasa\s+marga|parkir|parking|sky\s+parking|secure\s+parking|bengkel|servis\s+motor|service\s+motor|servis\s+mobil|tambal\s+ban|cuci\s+motor|cuci\s+mobil|autoglaze|shop\s*&\s*drive|ahass|yamaha|honda\s+motor|jg\s+motor)\b/i], category: "transport", type: "expense" },
  { patterns: [/\b(apotek|kimia\s+farma|k-?24|century|watsons\s+pharmacy|apotek\s+roxy|halodoc|alodokter|klikdokter|rumah\s+sakit|rs\b|rsud|rsia|klinik|prodia|pramita|lab\b|puskesmas|dokter|dokter\s+gigi|dental|optik|optik\s+melawai|optik\s+seis|optik\s+tunggal|obat|vitamin|farma|asuransi|axa|axa\s+mandiri|prudential|allianz|manulife|cibaraja)\b/i], category: "health", type: "expense" },
  { patterns: [/\b(sekolah|universitas|kampus|kuliah|spp\b|biaya\s+pendidikan|uang\s+kuliah|ukt\b|bimbel|kursus|les\b|ruangguru|zenius|pahamify|dicoding|udemy|coursera|gramedia|buku|toko\s+buku|fotocopy|atk\b|foto\s*kopi|sosopan)\b/i], category: "education", type: "expense" },
  { patterns: [/\b(traveloka|tiket\.com|pegipegi|agoda|booking\.com|airbnb|hotel|hostel|homestay|guesthouse|villa|resort|tiket\s+pesawat|garuda|lion\s+air|citilink|airasia|batik\s+air|super\s+air\s+jet|tour|travel|paspor)\b/i], category: "travel", type: "expense" },
  { patterns: [/\b(gopay|ovo\b|dana\b|linkaja|shopeepay|spay|isaku|i-saku|topup|top\s+up|isi\s+saldo|doku\b|ipaymu|e-?money|emoney|flazz|brizzi|tapcash)\b/i], category: "ewallet", type: "expense" },
  { patterns: [/\b(alfamart|indomaret|idm\b|alfamidi|superindo|hypermart|transmart|hero\b|grand\s+lucky|lotte|farmers?\s+market|ranch\s+market|tiptop|yogya|griya|foodhall|sayurbox|astro\b|segari|familymart|lawson|circle\s*k|midi\b|fmi\b|kopi|coffee|coffe\b|jagocoffee|pepper\s+lunch|kopi\s+kenangan|fore\b|janji\s+jiwa|starbucks|point\s+coffee|tomoro|chatime|mixue|koi\s+the|teguk|haus\b|kopi\s+nako|excelso|jco|j\.co|dunkin|kopte|kulo|starling|jus\b|boba|es\s+teh|teh\s+solo|minuman|warung|warteg|wr\b|wr\.|waroeng|angkringan|sempol|cilor|ketoprak|nasi\s+goreng|rudi\s+jaya|yummy\s+fresh|algo\b|warsun|sedulur|calf|cotr|siboy|food|kuliner|dum\s+pu\s+na|madura\s+mart|buzrisabi|king\s+aloy|jatuh\s+ha|iseller|roti\s+bakar|rb\s+\d+|moh\s+sura|rumah\s+makan|rm\b|rm\.|nasi\s+padang|ampera|sambal|ayam\s+geprek|ayam\s+bakar|ayam\s+penyet|ayam\s+goreng|ayam\b|soto|bakso|baso|mie\s+ayam|mie\b|martabak|roti|bakery|cake|dimsum|seafood|kafe|cafe|restoran|restaurant|resto|warkop|kedai|pecel|gado[- ]gado|bubur|sate|pempek|siomay|somay|batagor|catering|dapur|kitchen|kantin|frozen\s+food|kelontong|sembako|beras|sayur|daging|ikan|telur|snack|kue\b|cireng|cimol|gorengan|mie\s+gacoan|solaria|hokben|kfc|mcd\b|mcdonald|burger\s+king|richeese|yoshinoya|bakmi\s+gm|pizza\s+hut|dominos|marugame|madang|makan|mkn|maksi|bukaan|takjil|sarapan|gofood|grabfood|shopeefood|elud|alwi\s*mewing|chikuro|catering|matchuro|matcha|kebab|bento|sushi|ramen|steak|grill|bebek|lele|donat|esb\s+restaurant|starlink\s+coffe|moonyo)\b/i], category: "food", type: "expense" },
  { patterns: [/\b(shopee|tokopedia|tokped|lazada|blibli|tiktok\s*shop|tiktokshop|bukalapak|zalora|matahari|uniqlo|h&m|zara|pull&bear|bershka|stradivarius|erigo|ramayana|metro\b|sogo|miniso|usupso|kkv|scoop|mr\.?\s*diy|ace\s+hardware|informa|ikea|dekoruma|mitra\s*10|erafone|ibox|erajaya|digimap|urban\s+republic|electronic\s+city|hartono|agres|enterkomputer|bhinneka|sentra\s+ponsel|best\s+denki|courts|iphone|\d+\s*pro\b|\d+\s*pro\s*max\b|ipad|macbook|airpods|apple\s+watch|imac|samsung|galaxy|xiaomi|redmi|poco|oppo|vivo|realme|infinix|tecno|asus|rog|lenovo|acer|laptop|notebook|smartphone|handphone|tablet|smartwatch|tws|headphone|earphone|headset|speaker|monitor|keyboard|mouse|vga|rtx|gtx|gpu|ssd|nvme|harddisk|powerbank|charger|casing\s+hp|tempered\s+glass|kabel\s+data|gadget|elektronik|electronic|urban\s+republic|aisyah\s+hijab|vapestore|gass\s+vapestore|hijab|fashion|jangan\s+lupa\s+senyum|watsons|guardian|sociolla|sephora|make\s+over|wardah|toko|store|shop\b|butik|distro|clothing|vape|vapexpress|hipsterweeds|botani\s+square|mall|plaza|barber|salon|pangkas|midtrans|good\s+fellas)\b/i], category: "shopping", type: "expense" },

  { patterns: [/\b(transfer\s+ke|transfer\s+antar|transfer\s+qr|bi\s*fast\s+ke|trf\s+ke|trf\s+qr|kirim\s+dana|kirim\s+uang|pemindahbukuan\s+ke|fliptech|flip\b|outgoing\s+transfer)\b/i], category: "transfer", type: "expense" },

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

function formatUSD(n) {
  if (n == null || Number.isNaN(n)) return "USD unavailable";
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);
}

function formatPercent(value, digits = 1) {
  if (value == null || Number.isNaN(value)) return "N/A";
  return `${(value * 100).toFixed(digits)}%`;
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

// ============================================================
// PAYMENT METHOD DISPLAY LABELS
// ============================================================
const PAYMENT_METHOD_LABELS = {
  bank_transfer: "Bank Transfer",
  qris: "QRIS",
  debit_card: "Kartu Debit",
  credit_card: "Kartu Kredit",
  cash: "Tunai",
  atm_withdrawal: "Tarik Tunai ATM",
  cash_deposit: "Setor Tunai",
  marketplace: "Marketplace",
  va_transfer: "Virtual Account",
  e_wallet: "E-Wallet",
  auto_debit: "Auto Debit",
  e_money: "E-Money",
  online_banking: "Online Banking",
  gopay: "GoPay",
  ovo: "OVO",
  unknown: "Lainnya",
};

function paymentLabel(method) {
  return PAYMENT_METHOD_LABELS[method] || method || "—";
}

function ChartTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div style={{ background: "var(--tooltip-bg, #1e293b)", border: "1px solid var(--tooltip-border, rgba(255,255,255,0.1))", borderRadius: 10, padding: "10px 14px", fontSize: 13, boxShadow: "0 8px 24px rgba(0,0,0,0.3)" }}>
      <div style={{ color: "var(--tooltip-text, #94a3b8)", marginBottom: 6 }}>{label}</div>
      {payload.map(p => (
        <div key={p.name} style={{ color: p.color, fontWeight: 600 }}>
          {p.name}: {formatIDR(p.value)}
        </div>
      ))}
    </div>
  );
}

function CategorySection({ cats, title, onEdit }) {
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
            <button
              onClick={() => onEdit?.(c)}
              style={{
                marginLeft: "auto",
                background: "none",
                border: "none",
                color: "#94a3b8",
                cursor: "pointer",
                fontSize: 15,
                padding: 0,
              }}
              title="Edit category"
            >
              ✏️
            </button>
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
  const sanitizedFullText = sanitizeStatementNoise(text || "");
  const lines = sanitizedFullText.split("\n").map(l => sanitizeStatementNoise(l.trim())).filter(Boolean);
  const normalizedText = sanitizedFullText.replace(/\s+/g, " ").trim();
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
  while ((match = txPattern.exec(sanitizedFullText)) !== null) {
    const [, rawDate, rawAmount, rawBal, rawRemarks] = match;
    const [d, m, y] = rawDate.split(/[-/]/);
    const date = `${y}-${m}-${d}`;
    const amount = parseIDRAmount(rawAmount);
    const balance = parseIDRAmount(rawBal);
    const remarks = sanitizeStatementNoise(rawRemarks.replace(/\s+/g, " ").trim());
    if (!date || isNaN(amount) || !remarks) continue;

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
      const remarks = sanitizeStatementNoise(m[1].replace(/^Keterangan\s+Remarks/i, "").replace(/\s+/g, " ").trim());
      const runningBalance = parseIDRAmount(m[2]);
      const amount = parseIDRAmount(m[3]);
      const date = parseDateToken(m[4]);
      if (!date || isNaN(amount) || !remarks) continue;
      const { category, confidence } = autoCategorize(remarks, amount);
      transactions.push({
        id: uid(),
        date,
        amount: Math.abs(amount),
        type: amount >= 0 ? "income" : "expense",
        category,
        description: remarks,
        rawRemarks: remarks,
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
        const cleanedRemark = sanitizeStatementNoise(remarkBuffer.join(" ").trim());
        if (cleanedRemark) {
          rows.push({ ...pending, date: parsedDate, remarks: cleanedRemark });
        }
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
      const remarks = sanitizeStatementNoise(row.remarks.replace(/\s+/g, " ").trim());
      if (!remarks) return;
      const { category, confidence } = autoCategorize(remarks, amount);
      transactions.push({
        id: uid(),
        date: row.date,
        amount: Math.abs(amount),
        type: amount >= 0 ? "income" : "expense",
        category,
        description: remarks,
        rawRemarks: remarks,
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
          remarks = sanitizeStatementNoise(remarks.replace(/\s+/g, " ").trim());
          if (!isNaN(amount) && remarks) {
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
    parts.push(sanitizeStatementNoise(pageText));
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
        const effectiveCategories = dbCats.length ? dbCats : ALL_DEFAULT_CATEGORIES;
        setTransactions(dbTxs.map((tx) => enrichTransaction(tx, effectiveCategories)));
        setCategories(effectiveCategories);
      } catch (err) {
        if (!active) return;
        setTransactions([]);
        setCategories(ALL_DEFAULT_CATEGORIES);
      }
    })();
    return () => { active = false; };
  }, [owner]);

  const addTransaction = useCallback(async (tx) => {
    const next = enrichTransaction({ ...tx, id: uid(), createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }, categories);
    await financeRepository.addTransaction(next, owner);
    setTransactions(prev => [next, ...prev]);
  }, [owner, categories]);

  const updateTransaction = useCallback(async (id, updates) => {
    const current = transactions.find((t) => t.id === id) || {};
    // If user explicitly set a category in the form, preserve it — don't let enrichTransaction overwrite
    const mergedUpdates = updates.category && updates.category !== "other_exp" && updates.category !== "other_inc"
      ? { ...updates, categorySource: updates.categorySource || "user" }
      : updates;
    const patched = enrichTransaction({ ...current, ...mergedUpdates, updatedAt: new Date().toISOString() }, categories);
    await financeRepository.updateTransaction(id, patched, owner);
    setTransactions(prev => prev.map(t => t.id === id ? { ...t, ...patched } : t));
  }, [owner, categories, transactions]);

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
    const unique = txs
      .map((tx) => enrichTransaction(tx, categories))
      .filter(t => !existing.has(fingerprint(t)));
    if (!unique.length) return 0;
    await financeRepository.importTransactions(unique, owner);
    setTransactions(prev => [...unique, ...prev].sort((a, b) => b.date.localeCompare(a.date)));
    return unique.length;
  }, [transactions, owner, categories]);

  const addCategory = useCallback(async (cat) => {
    const next = { ...cat, id: `cat-${Date.now()}` };
    await financeRepository.addCategory(next, owner);
    setCategories(prev => [...prev, next]);
  }, [owner]);

  const updateCategory = useCallback(async (id, updates) => {
    await financeRepository.updateCategory(id, updates, owner);
    setCategories(prev => prev.map(c => c.id === id ? { ...c, ...updates } : c));
  }, [owner]);

  return {
    transactions, categories,
    addTransaction, updateTransaction, deleteTransaction, bulkDelete,
    importTransactions, addCategory, updateCategory
  };
}

// ============================================================
// ANALYTICS HOOK
// ============================================================
function parseTxDate(date) {
  if (!date) return null;
  const normalized = typeof date === "string" ? date.slice(0, 10) : String(date).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(normalized)) return null;
  const parsed = new Date(`${normalized}T00:00:00`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function normalizeTransaction(tx, categories) {
  const parsedDate = parseTxDate(tx?.date);
  if (!parsedDate) return null;
  const amount = Number(tx?.amount);
  if (!Number.isFinite(amount) || amount < 0) return null;
  if (tx?.type !== "income" && tx?.type !== "expense") return null;
  return enrichTransaction({ ...tx, date: tx.date.slice(0, 10), amount }, categories);
}

function inDateRange(date, mode, from, to) {
  const d = parseTxDate(date);
  if (!d) return false;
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

function getFilteredTransactions(rawTransactions, dateFilter, categories) {
  const normalized = rawTransactions
    .map((tx) => normalizeTransaction(tx, categories))
    .filter(Boolean);
  return normalized.filter((tx) => inDateRange(tx.date, dateFilter.mode, dateFilter.from, dateFilter.to));
}

function getObservedPeriodStats(transactions) {
  const parsedDates = transactions
    .map((tx) => parseTxDate(tx.date))
    .filter(Boolean);
  if (!parsedDates.length) {
    return {
      minDate: null,
      maxDate: null,
      observedDays: 0,
      activeMonths: 0,
      calendarMonths: 0,
    };
  }
  let min = parsedDates[0];
  let max = parsedDates[0];
  const monthSet = new Set();
  parsedDates.forEach((d) => {
    if (d < min) min = d;
    if (d > max) max = d;
    monthSet.add(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
  });
  const minUtc = Date.UTC(min.getFullYear(), min.getMonth(), min.getDate());
  const maxUtc = Date.UTC(max.getFullYear(), max.getMonth(), max.getDate());
  const observedDays = Math.max(1, Math.floor((maxUtc - minUtc) / (1000 * 60 * 60 * 24)) + 1);
  const activeMonths = monthSet.size;
  const calendarMonths = ((max.getFullYear() - min.getFullYear()) * 12) + (max.getMonth() - min.getMonth()) + 1;
  return {
    minDate: min.toISOString().slice(0, 10),
    maxDate: max.toISOString().slice(0, 10),
    observedDays,
    activeMonths,
    calendarMonths,
  };
}

function calculateReliability({ observedDays, activeMonths, transactionCount }) {
  if (observedDays >= 365 && activeMonths >= 12 && transactionCount >= 100) {
    return { reliability: "high", reliabilityLabel: "High confidence" };
  }
  if (observedDays >= 90 && activeMonths >= 3) {
    return { reliability: "medium", reliabilityLabel: "Medium confidence" };
  }
  return { reliability: "low", reliabilityLabel: "Low confidence" };
}

function getFxSourceQualityLabel(source) {
  if (source === "yahoo-chart" || source === "exchange-rate-api" || source === "exchangerate.host") return "Good";
  if (source === "coingecko-usdc") return "Proxy";
  if (source === "cache-stale") return "Stale";
  if (source === "manual" || source === "static") return "Weak";
  return "Unknown";
}

function getVolatilityRisk(expectedReturnRate) {
  if (expectedReturnRate >= 0.1) return "High";
  if (expectedReturnRate >= 0.06) return "Medium";
  return "Low";
}

function calculateRequiredMonthlyInvestment(target, currentAsset, annualReturnRate, years) {
  if (!Number.isFinite(target) || !Number.isFinite(currentAsset) || !Number.isFinite(years) || years <= 0) return null;
  const remaining = Math.max(0, target - currentAsset);
  if (remaining <= 0) return 0;
  const n = years * 12;
  const r = annualReturnRate / 12;
  if (r <= 0) return remaining / n;
  const growth = Math.pow(1 + r, n);
  return (remaining * r) / (growth - 1);
}

async function getUsdIdrRate() {
  const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  let lastError = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(
        "https://api.coingecko.com/api/v3/simple/price?ids=usd-coin&vs_currencies=idr",
        { cache: "no-store" },
      );
      if (import.meta.env.DEV) console.debug("[usd-idr] coingecko status", res.status);
      if (!res.ok) throw new Error(`coingecko status ${res.status}`);
      const data = await res.json();
      const rate = Number(data?.["usd-coin"]?.idr);
      if (import.meta.env.DEV) console.debug("[usd-idr] coingecko parsed", rate);
      if (!Number.isFinite(rate) || rate <= 0) throw new Error("coingecko invalid price");
      return {
        pair: "USD/IDR",
        rate,
        source: "coingecko-usdc",
        updatedAt: new Date().toISOString(),
        stale: false,
        ttlSeconds: 600,
      };
    } catch (err) {
      lastError = err;
      if (attempt < 3) await delay(500);
    }
  }
  throw lastError ?? new Error("coingecko failed");
}

function useUsdIdrRate() {
  const CACHE_KEY = "fintrack_usd_idr_rate_v2";
  const TTL_MS = 10 * 60 * 1000;
  const now = Date.now();
  let initial = {
    status: "loading",
    source: null,
    rate: null,
    updatedAt: null,
    error: null,
    stale: false,
    ttlSeconds: Math.floor(TTL_MS / 1000),
  };
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const updatedMs = parsed?.updatedAt ? new Date(parsed.updatedAt).getTime() : 0;
      if (parsed?.rate && updatedMs > 0) {
        initial = {
          status: "ok",
          source: parsed.source ?? "cache",
          rate: Number(parsed.rate),
          updatedAt: parsed.updatedAt,
          error: parsed.error ?? null,
          stale: now - updatedMs > TTL_MS,
          ttlSeconds: parsed.ttlSeconds ?? Math.floor(TTL_MS / 1000),
        };
      }
    }
  } catch (err) {}

  const [market, setMarket] = useState({ ...initial });
  useEffect(() => {
    let active = true;
    const load = async () => {
      let data = null;
      try {
        data = await getUsdIdrRate();
      } catch (err) {
        if (import.meta.env.DEV) console.debug("[usd-idr] internal endpoint failed", err);
      }
      if (!active) return;
      const allowedSources = new Set(["coingecko-usdc", "cache-stale"]);
      if (data?.rate && allowedSources.has(String(data?.source))) {
        const updatedMs = data?.updatedAt ? new Date(data.updatedAt).getTime() : Date.now();
        const ttlSeconds = Number.isFinite(Number(data.ttlSeconds)) ? Number(data.ttlSeconds) : Math.floor(TTL_MS / 1000);
        const next = {
          status: "ok",
          source: data.source ?? "internal",
          rate: Number(data.rate),
          updatedAt: data.updatedAt ?? new Date().toISOString(),
          error: null,
          stale: Boolean(data.stale),
          ttlSeconds,
        };
        setMarket(next);
        try { localStorage.setItem(CACHE_KEY, JSON.stringify(next)); } catch (err) {}
        return;
      }
      if (data?.rate && !allowedSources.has(String(data?.source))) {
        if (import.meta.env.DEV) console.debug("[usd-idr] rejected non-coingecko source", data?.source);
      }
      setMarket((prev) => {
        if (prev?.rate) return { ...prev, status: "ok", stale: true };
        return {
          status: "unavailable",
          source: null,
          rate: null,
          updatedAt: null,
          error: "coingecko failed",
          stale: false,
          ttlSeconds: Math.floor(TTL_MS / 1000),
        };
      });
    };
    load();
    const timer = setInterval(load, TTL_MS);
    return () => { active = false; clearInterval(timer); };
  }, []);
  return market;
}

function useFinancialAssumptions() {
  const KEY = "fintrack_financial_assumptions_v1";
  const [assumptions, setAssumptions] = useState(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return { ...DEFAULT_FINANCIAL_ASSUMPTIONS };
      const parsed = JSON.parse(raw);
      return {
        withdrawalRate: Number.isFinite(Number(parsed?.withdrawalRate)) ? Number(parsed.withdrawalRate) : DEFAULT_FINANCIAL_ASSUMPTIONS.withdrawalRate,
        inflationRate: Number.isFinite(Number(parsed?.inflationRate)) ? Number(parsed.inflationRate) : DEFAULT_FINANCIAL_ASSUMPTIONS.inflationRate,
        expectedReturnRate: Number.isFinite(Number(parsed?.expectedReturnRate)) ? Number(parsed.expectedReturnRate) : DEFAULT_FINANCIAL_ASSUMPTIONS.expectedReturnRate,
        taxAndFeeDrag: Number.isFinite(Number(parsed?.taxAndFeeDrag)) ? Number(parsed.taxAndFeeDrag) : DEFAULT_FINANCIAL_ASSUMPTIONS.taxAndFeeDrag,
        emergencyBufferMonths: Number.isFinite(Number(parsed?.emergencyBufferMonths)) ? Number(parsed.emergencyBufferMonths) : DEFAULT_FINANCIAL_ASSUMPTIONS.emergencyBufferMonths,
        currentInvestableAssetConfigured: Boolean(parsed?.currentInvestableAssetConfigured),
        currentInvestableAsset: Boolean(parsed?.currentInvestableAssetConfigured) && Number.isFinite(Number(parsed?.currentInvestableAsset))
          ? Number(parsed.currentInvestableAsset)
          : DEFAULT_FINANCIAL_ASSUMPTIONS.currentInvestableAsset,
        targetYears: Number.isFinite(Number(parsed?.targetYears)) ? Number(parsed.targetYears) : DEFAULT_FINANCIAL_ASSUMPTIONS.targetYears,
      };
    } catch (err) {
      return { ...DEFAULT_FINANCIAL_ASSUMPTIONS };
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(assumptions));
    } catch (err) {}
  }, [assumptions]);
  return { assumptions, setAssumptions };
}

export const USER_BASELINE_BUDGET = {
  monthlyIncome: 7776000,
  monthlyLivingExpense: 3017000,
  targetMonthlySurplus: 4759000,
  savingsRate: 61.2,
  expenseRate: 38.8,
  items: [
    { id: "item_kos", name: "Sewa Kos Bulanan", amount: 1400000, icon: "🏠", category: "housing", note: "Biaya tetap sewa kamar", bucket: "needs" },
    { id: "item_makan", name: "Makan Harian (1×/hari)", amount: 600000, icon: "🍚", category: "food", note: "Rp 30rb × 20 hari kerja", bucket: "needs" },
    { id: "item_kopi", name: "Kopi Nongkrong / Kerja", amount: 320000, icon: "☕", category: "food", note: "Rp 16rb × 20 hari kerja", bucket: "needs" },
    { id: "item_laundry", name: "Laundry & Cuci Pakaian", amount: 210000, icon: "🧺", category: "laundry", note: "Rp 70rb × 3 kali", bucket: "needs" },
    { id: "item_mrt", name: "Ongkos MRT PP (Kantor)", amount: 160000, icon: "🚇", category: "transport", note: "Rp 8rb × 20 hari kerja", bucket: "needs" },
    { id: "item_rokok", name: "Rokok & Hiburan Ringan", amount: 120000, icon: "🚬", category: "other_exp", note: "Rp 30rb × 4 bungkus", bucket: "wants" },
    { id: "item_listrik", name: "Token / Tagihan Listrik", amount: 100000, icon: "⚡", category: "bills", note: "Tagihan listrik bulanan", bucket: "needs" },
    { id: "item_kuota", name: "Paket Data & Kuota HP", amount: 77000, icon: "📶", category: "bills", note: "Internet seluler bulanan", bucket: "needs" },
    { id: "item_galon", name: "Air Galon Minum (Le Minerale)", amount: 30000, icon: "💧", category: "food", note: "Konsumsi air minum kos", bucket: "needs" },
  ],
  needsAmount: 2897000,
  wantsAmount: 120000,
  savingsAmount: 4759000,
};

export function normalizeUserBudget(rawBudget) {
  const monthlyIncome = Number(rawBudget?.monthlyIncome) > 0
    ? Number(rawBudget.monthlyIncome)
    : USER_BASELINE_BUDGET.monthlyIncome;
  const items = Array.isArray(rawBudget?.items) && rawBudget.items.length > 0
    ? rawBudget.items
    : USER_BASELINE_BUDGET.items;

  const normalizedItems = items.map((it, idx) => ({
    id: it.id || `budget_item_${idx}_${Date.now()}`,
    name: it.name?.trim() || "Biaya Hidup",
    amount: Math.max(0, Math.round(Number(it.amount) || 0)),
    icon: it.icon || "💳",
    category: it.category || "other_exp",
    note: it.note || "",
    bucket: it.bucket === "wants" ? "wants" : "needs",
  }));

  const monthlyLivingExpense = normalizedItems.reduce((sum, it) => sum + it.amount, 0);
  const targetMonthlySurplus = Math.max(0, monthlyIncome - monthlyLivingExpense);
  const savingsRate = monthlyIncome > 0 ? +((targetMonthlySurplus / monthlyIncome) * 100).toFixed(1) : 0;
  const expenseRate = monthlyIncome > 0 ? +((monthlyLivingExpense / monthlyIncome) * 100).toFixed(1) : 0;

  const needsAmount = normalizedItems.filter((it) => it.bucket === "needs").reduce((s, it) => s + it.amount, 0);
  const wantsAmount = normalizedItems.filter((it) => it.bucket === "wants").reduce((s, it) => s + it.amount, 0);
  const savingsAmount = targetMonthlySurplus;

  return {
    monthlyIncome,
    monthlyLivingExpense,
    targetMonthlySurplus,
    savingsRate,
    expenseRate,
    items: normalizedItems,
    needsAmount,
    wantsAmount,
    savingsAmount,
  };
}

export const PORTFOLIO_PROFILES = {
  tradfi: {
    id: "tradfi",
    name: "🏛️ TradFi Konservatif",
    tagline: "SBN Ritel + Saham Dividen IDX",
    expectedGrossReturn: 0.075,
    taxAndDrag: 0.010,
    netReturn: 0.065,
    riskLevel: "Low Risk",
    riskColor: "#22c55e",
    description: "Kombinasi obligasi negara (SBN) dan saham dividen bluechip domestik untuk keamanan modal maksimal.",
    allocation: [
      { id: "sbn", name: "SBN / Obligasi Negara (ORI/SR/FR)", weight: 0.60, returnRate: 0.065, color: "#38bdf8", icon: "🛡️", note: "Fixed income aman negara" },
      { id: "indo_div", name: "Saham Dividen IDX (BBCA/BMRI/ASII)", weight: 0.40, returnRate: 0.090, color: "#22c55e", icon: "🇮🇩", note: "Dividen cashflow tunai IDR" },
    ],
  },
  balanced: {
    id: "balanced",
    name: "🌍 Global Balanced (Index)",
    tagline: "US S&P 500 + Indo Stocks + SBN",
    expectedGrossReturn: 0.098,
    taxAndDrag: 0.013,
    netReturn: 0.085,
    riskLevel: "Moderate",
    riskColor: "#38bdf8",
    description: "Pondasi indeks saham global AS (S&P 500) untuk apresiasi jangka panjang dan hedging depresiasi Rupiah.",
    allocation: [
      { id: "us_stocks", name: "US Stocks (S&P 500 / VOO / QQQ)", weight: 0.50, returnRate: 0.110, color: "#6366f1", icon: "🇺🇸", note: "USD capital growth & hedging" },
      { id: "indo_stocks", name: "Saham Indo (IDX30 / Big Caps)", weight: 0.30, returnRate: 0.090, color: "#22c55e", icon: "🇮🇩", note: "Dividen lokal & apresiasi" },
      { id: "sbn", name: "SBN / Cash Buffer", weight: 0.20, returnRate: 0.065, color: "#38bdf8", icon: "🛡️", note: "Stabilitas nilai pokok" },
    ],
  },
  hybrid_defi: {
    id: "hybrid_defi",
    name: "⚡ Hybrid DeFi Yield",
    tagline: "Stocks Index + Krystal DLMM & Auto-Farm Vaults",
    expectedGrossReturn: 0.145,
    taxAndDrag: 0.018,
    netReturn: 0.127,
    riskLevel: "Moderate-High",
    riskColor: "#a855f7",
    description: "Menggabungkan stabilitas pasar saham (US & Indo) dengan mesin yield likuiditas terpusat (Krystal DLMM Vaults).",
    allocation: [
      { id: "us_stocks", name: "US Equities (S&P 500 / VOO)", weight: 0.35, returnRate: 0.110, color: "#6366f1", icon: "🇺🇸", note: "Anchor modal compound USD" },
      { id: "indo_stocks", name: "Saham Indo (Big Banks IDX)", weight: 0.25, returnRate: 0.090, color: "#22c55e", icon: "🇮🇩", note: "Dividen yield domestik" },
      { id: "krystal_dlmm", name: "Krystal DLMM & Auto-Farm Vaults", weight: 0.40, returnRate: 0.200, color: "#a855f7", icon: "⚡", note: "Dynamic fee bins & auto-compounding APR" },
    ],
  },
  defi_max: {
    id: "defi_max",
    name: "🚀 DeFi Yield Maximizer",
    tagline: "Concentrated LP & Auto-compounding Vaults",
    expectedGrossReturn: 0.205,
    taxAndDrag: 0.025,
    netReturn: 0.180,
    riskLevel: "High Yield",
    riskColor: "#f59e0b",
    description: "Alokasi agresif pada automated concentrated liquidity pools (DLMM) dan yield auto-compounding vaults.",
    allocation: [
      { id: "us_stocks", name: "US Equities Anchor", weight: 0.20, returnRate: 0.110, color: "#6366f1", icon: "🇺🇸", note: "Diversifikasi cadangan" },
      { id: "krystal_dlmm_major", name: "Krystal DLMM Concentrated (SOL/ETH/USDC)", weight: 0.50, returnRate: 0.220, color: "#f59e0b", icon: "⚡", note: "Max fee APR via narrow bins" },
      { id: "autofarm_vaults", name: "AI Auto-Farm Compound Vaults", weight: 0.30, returnRate: 0.250, color: "#ec4899", icon: "🚜", note: "Auto-harvest & reinvest compound" },
    ],
  },
};

export function calculateYearsToFire(targetNominal, startingAsset, monthlySavings, annualReturnRate) {
  if (!targetNominal || targetNominal <= 0) return 0;
  if (startingAsset >= targetNominal) return 0;
  if (!monthlySavings || monthlySavings <= 0) {
    if (!annualReturnRate || annualReturnRate <= 0) return null;
    if (startingAsset <= 0) return null;
    const r = annualReturnRate / 12;
    const months = Math.log(targetNominal / startingAsset) / Math.log(1 + r);
    return Number.isFinite(months) && months > 0 ? +(months / 12).toFixed(1) : null;
  }

  const r = (annualReturnRate || 0) / 12;
  let balance = startingAsset || 0;
  let months = 0;
  while (balance < targetNominal && months < 1200) {
    balance = balance * (1 + r) + monthlySavings;
    months++;
  }
  return months >= 1200 ? null : +(months / 12).toFixed(1);
}

export function calculateFinancialFreedom({
  transactions,
  activeRange = "all",
  withdrawalRate = 0.04,
  inflationRate = 0.035,
  expectedReturnRate = 0.10,
  taxAndFeeDrag = 0.015,
  emergencyBufferMonths = 6,
  currentInvestableAsset = null,
  currentInvestableAssetConfigured = false,
  targetYears = null,
  usdIdrRate = null,
  calculationMode = "baseline",
  fireStrategy = "standard",
  portfolioProfile = "hybrid_defi",
  customBudget = null,
}) {
  const budget = customBudget ? normalizeUserBudget(customBudget) : USER_BASELINE_BUDGET;
  const expenseTransactions = transactions.filter((tx) => tx.type === "expense");
  const totalExpense = expenseTransactions.reduce((sum, tx) => sum + tx.amount, 0);
  const periodStats = getObservedPeriodStats(transactions);
  const transactionCount = transactions.length;
  const activeMonths = periodStats.activeMonths;
  const hasExpenseData = totalExpense > 0 && expenseTransactions.length > 0 && activeMonths > 0;
  const avgMonthlyExpense = hasExpenseData ? totalExpense / activeMonths : budget.monthlyLivingExpense;

  const strategyMultipliers = {
    lean: 0.75,
    standard: 1.0,
    fat: 1.5,
    barista: 0.5,
  };
  const multiplier = strategyMultipliers[fireStrategy] || 1.0;

  // Selected monthly expense baseline
  const baseMonthlyExpense = calculationMode === "historical" && hasExpenseData
    ? avgMonthlyExpense * multiplier
    : budget.monthlyLivingExpense * multiplier;

  const annualExpense = baseMonthlyExpense * 12;
  const baseFreedomTarget = withdrawalRate > 0 ? annualExpense / withdrawalRate : null;
  const inflationAdjustedAnnualExpense = annualExpense * (1 + inflationRate);
  const inflationAdjustedTarget = withdrawalRate > 0
    ? inflationAdjustedAnnualExpense / withdrawalRate
    : null;
  const targetInUsd = inflationAdjustedTarget && usdIdrRate ? inflationAdjustedTarget / usdIdrRate : null;

  // Selected Portfolio Profile & Returns
  const selectedPortfolio = PORTFOLIO_PROFILES[portfolioProfile] || PORTFOLIO_PROFILES.hybrid_defi;
  const effectiveExpectedReturnRate = selectedPortfolio.expectedGrossReturn;
  const effectiveTaxAndFeeDrag = selectedPortfolio.taxAndDrag;
  const netReturn = selectedPortfolio.netReturn;
  const realNetReturn = netReturn - inflationRate;
  const sustainabilityMargin = realNetReturn - withdrawalRate;
  const isWithdrawalSafe = sustainabilityMargin >= 0;
  const monthlyPassiveIncome = inflationAdjustedTarget ? (inflationAdjustedTarget * withdrawalRate) / 12 : null;
  const emergencyBuffer = baseMonthlyExpense * emergencyBufferMonths;

  const estimatedAccumulatedCashflow = transactions.reduce((sum, tx) => {
    if (tx.type === "income") return sum + tx.amount;
    if (tx.type === "expense") return sum - tx.amount;
    return sum;
  }, 0);

  // Monthly savings velocity from surplus (Income minus selected monthly expense)
  const baselineSavings = Math.max(0, budget.monthlyIncome - baseMonthlyExpense);
  const historicalSavings = activeMonths > 0 ? estimatedAccumulatedCashflow / activeMonths : 0;
  const effectiveMonthlySavings = calculationMode === "baseline" ? baselineSavings : Math.max(0, historicalSavings);

  function calculateFutureValue(monthlyDeposit, annualRate, months) {
    if (!monthlyDeposit || monthlyDeposit <= 0) return 0;
    if (!annualRate || annualRate <= 0) return monthlyDeposit * months;
    const r = annualRate / 12;
    return monthlyDeposit * ((Math.pow(1 + r, months) - 1) / r) * (1 + r);
  }

  // Asset allocation breakdown with monthly savings deposit plan
  const assetAllocation = selectedPortfolio.allocation.map((a) => {
    const nominalAmount = inflationAdjustedTarget ? inflationAdjustedTarget * a.weight : 0;
    const nominalAssetHolding = (currentInvestableAsset || 0) * a.weight;
    const annualYield = nominalAmount * a.returnRate;
    const monthlyYield = annualYield / 12;
    const monthlyDeposit = effectiveMonthlySavings * a.weight;
    const annualDeposit = monthlyDeposit * 12;
    const projected1Yr = calculateFutureValue(monthlyDeposit, a.returnRate, 12);
    const projected5Yr = calculateFutureValue(monthlyDeposit, a.returnRate, 60);

    return {
      ...a,
      nominalAmount,
      nominalAssetHolding,
      annualYield,
      monthlyYield,
      monthlyDeposit,
      annualDeposit,
      projected1Yr,
      projected5Yr,
    };
  });
  const totalMonthlyPortfolioYield = assetAllocation.reduce((sum, a) => sum + a.monthlyYield, 0);
  const totalMonthlyDeposit = assetAllocation.reduce((sum, a) => sum + a.monthlyDeposit, 0);

  let progressSource = "unavailable";
  let progressAsset = null;
  if (currentInvestableAssetConfigured && Number.isFinite(currentInvestableAsset) && currentInvestableAsset >= 0) {
    progressSource = "manual";
    progressAsset = currentInvestableAsset;
  } else if (activeRange === "all" || estimatedAccumulatedCashflow > 0) {
    progressSource = "estimated-net-cashflow";
    progressAsset = Math.max(0, estimatedAccumulatedCashflow);
  }

  const progressPercent = progressAsset != null && inflationAdjustedTarget != null && inflationAdjustedTarget > 0
    ? Math.min((progressAsset / inflationAdjustedTarget) * 100, 999)
    : 0;
  const remainingTarget = inflationAdjustedTarget != null
    ? Math.max(inflationAdjustedTarget - (progressAsset || 0), 0)
    : null;

  const projectedYearsToFire = calculateYearsToFire(
    inflationAdjustedTarget,
    progressAsset || 0,
    effectiveMonthlySavings,
    netReturn
  );

  const currentYear = new Date().getFullYear();
  const projectedFireYear = Number.isFinite(projectedYearsToFire) && projectedYearsToFire > 0
    ? Math.round(currentYear + projectedYearsToFire)
    : null;

  const emergencyBufferCovered = progressAsset != null && progressAsset >= emergencyBuffer;
  const emergencyBufferProgress = progressAsset != null && emergencyBuffer > 0
    ? Math.min(100, (progressAsset / emergencyBuffer) * 100)
    : 0;

  const reliability = calculateReliability({
    observedDays: periodStats.observedDays,
    activeMonths,
    transactionCount,
  });

  return {
    ...periodStats,
    activeRange,
    activeMonths,
    transactionCount,
    calculationMode,
    fireStrategy,
    strategyMultiplier: multiplier,
    portfolioProfile: selectedPortfolio.id,
    portfolioDetails: selectedPortfolio,
    assetAllocation,
    totalMonthlyPortfolioYield,
    totalMonthlyDeposit,
    effectiveMonthlySavings,
    avgMonthlyExpense: baseMonthlyExpense,
    historicalAvgMonthlyExpense: avgMonthlyExpense,
    baselineLivingExpense: budget.monthlyLivingExpense,
    baselineMonthlyIncome: budget.monthlyIncome,
    baselineSurplus: budget.targetMonthlySurplus,
    userBudget: budget,
    annualExpense,
    baseFreedomTarget,
    inflationRate,
    inflationAdjustedAnnualExpense,
    inflationAdjustedTarget,
    usdIdrRate,
    targetInUsd,
    withdrawalRate,
    expectedReturnRate: effectiveExpectedReturnRate,
    taxAndFeeDrag: effectiveTaxAndFeeDrag,
    netReturn,
    realNetReturn,
    sustainabilityMargin,
    isWithdrawalSafe,
    sustainabilityLabel: isWithdrawalSafe ? "Conditionally sustainable" : "Sustainability weak",
    zeroTaxFeeWarning: effectiveTaxAndFeeDrag === 0 ? "0% tax/fee is unrealistic for most portfolios" : null,
    netReturnWeakWarning: effectiveExpectedReturnRate <= effectiveTaxAndFeeDrag ? "Net return near zero" : null,
    sustainabilityWeakWarning: !isWithdrawalSafe ? "Sustainability weak" : null,
    monthlyPassiveIncome,
    emergencyBufferMonths,
    emergencyBuffer,
    emergencyBufferCovered,
    emergencyBufferProgress,
    currentInvestableAsset,
    currentInvestableAssetConfigured,
    progressAsset,
    progressPercent,
    progressSource,
    estimatedAccumulatedCashflow,
    targetYears,
    remainingTarget,
    projectedYearsToFire,
    projectedFireYear,
    effectiveMonthlySavings,
    requiredMonthlyInvestment: null,
    volatilityRisk: getVolatilityRisk(effectiveExpectedReturnRate),
    hasExpenseData: true,
    reliability: reliability.reliability,
    reliabilityLabel: reliability.reliabilityLabel,
    dataBasisLabel: calculationMode === "baseline" ? `Berdasarkan Budget Hidup Pokok ${formatIDR(budget.monthlyLivingExpense)}/bln` : `Berdasarkan Rata-Rata Mutasi ${formatIDR(avgMonthlyExpense)}/bln`,
  };
}

function formatFinancialFreedomData(financialFreedom, marketData) {
  return {
    ...financialFreedom,
    marketDataStatus: marketData?.status === "ok" ? "ok" : "unavailable",
    usdIdrRate: marketData?.rate ?? null,
    usdIdrSource: marketData?.source ?? null,
    fxSourceQuality: getFxSourceQualityLabel(marketData?.source ?? null),
    usdIdrStale: Boolean(marketData?.stale),
    targetInUsd: financialFreedom.inflationAdjustedTarget && marketData?.rate
      ? financialFreedom.inflationAdjustedTarget / marketData.rate
      : null,
    updatedAt: marketData?.updatedAt ?? null,
    usdIdrError: marketData?.error ?? null,
    ttlSeconds: marketData?.ttlSeconds ?? 600,
    lowDataWarning: financialFreedom.reliability === "low"
      ? `Estimate weak: only ${financialFreedom.observedDays} observed day(s) / ${financialFreedom.activeMonths} active month(s).`
      : financialFreedom.reliability === "medium"
        ? "Moderate confidence estimate."
        : null,
  };
}

function buildDashboardAnalytics(transactions, options = {}) {
  const activeRange = options.activeRange ?? "all";
  const withdrawalRate = options.withdrawalRate ?? 0.04;
  const inflationRate = options.inflationRate ?? 0.035;
  const expectedReturnRate = options.expectedReturnRate ?? 0.10;
  const taxAndFeeDrag = options.taxAndFeeDrag ?? 0.015;
  const emergencyBufferMonths = options.emergencyBufferMonths ?? 6;
  const currentInvestableAsset = options.currentInvestableAsset ?? null;
  const currentInvestableAssetConfigured = options.currentInvestableAssetConfigured ?? false;
  const targetYears = options.targetYears ?? null;
  const calculationMode = options.calculationMode ?? "baseline";
  const fireStrategy = options.fireStrategy ?? "standard";
  const portfolioProfile = options.portfolioProfile ?? "hybrid_defi";
  const customBudget = options.customBudget ? normalizeUserBudget(options.customBudget) : USER_BASELINE_BUDGET;

  const byMonth = {};
  transactions.forEach((tx) => {
    const mk = monthKey(tx.date);
    if (!byMonth[mk]) byMonth[mk] = { income: 0, expense: 0 };
    if (tx.type === "income") byMonth[mk].income += tx.amount;
    else byMonth[mk].expense += tx.amount;
  });

  const monthlyData = Object.keys(byMonth).sort().map((mk) => ({
    month: monthLabel(mk),
    income: byMonth[mk].income,
    expense: byMonth[mk].expense,
    net: byMonth[mk].income - byMonth[mk].expense,
  }));

  const incomeTxs = transactions.filter((t) => t.type === "income");
  const expenseTxs = transactions.filter((t) => t.type === "expense");
  const totalIncome = incomeTxs.reduce((s, t) => s + t.amount, 0);
  const totalExpense = expenseTxs.reduce((s, t) => s + t.amount, 0);

  const catBreakdown = {};
  transactions
    .filter((t) => t.type === "expense")
    .forEach((t) => { catBreakdown[t.category] = (catBreakdown[t.category] || 0) + t.amount; });
  const pieData = Object.entries(catBreakdown)
    .map(([id, value]) => ({ id, value }))
    .sort((a, b) => b.value - a.value);

  // 50/30/20 Indonesian Budget Classification
  const NEEDS_CATEGORIES = new Set(["food", "housing", "bills", "health", "transport", "education", "laundry", "fees"]);
  const WANTS_CATEGORIES = new Set(["shopping", "entertainment", "travel", "other_exp"]);
  const SAVINGS_CATEGORIES = new Set(["ewallet", "transfer", "cash", "savings"]);

  let needsTotal = 0;
  let wantsTotal = 0;
  let savingsTotal = 0;

  expenseTxs.forEach((t) => {
    if (NEEDS_CATEGORIES.has(t.category)) needsTotal += t.amount;
    else if (WANTS_CATEGORIES.has(t.category)) wantsTotal += t.amount;
    else if (SAVINGS_CATEGORIES.has(t.category)) savingsTotal += t.amount;
    else needsTotal += t.amount;
  });

  const totalExpenseSafe = Math.max(1, totalExpense);
  const budgetRule503020 = {
    needs: {
      amount: needsTotal,
      pct: (needsTotal / totalExpenseSafe) * 100,
      targetPct: 50,
      idealMonthly: customBudget.needsAmount,
    },
    wants: {
      amount: wantsTotal,
      pct: (wantsTotal / totalExpenseSafe) * 100,
      targetPct: 30,
      idealMonthly: customBudget.wantsAmount,
    },
    savings: {
      amount: savingsTotal,
      pct: (savingsTotal / totalExpenseSafe) * 100,
      targetPct: 20,
      idealMonthly: customBudget.savingsAmount,
    },
  };

  const merchantMap = {};
  transactions
    .filter((t) => t.type === "expense")
    .forEach((t) => {
      let name = t.merchant && t.merchant !== "—" && t.merchant.trim() ? t.merchant.trim() : null;
      if (!name && t.counterparty && t.counterparty !== "—" && !/^(NO\s*NO|TANGGAL|TRANSAKSI|SALDO|DEBIT|KREDIT)/i.test(t.counterparty)) {
        name = `Transfer ${t.counterparty.trim()}`;
      } else if (!name && t.category === "transfer") {
        name = "Transfer Bank";
      } else if (!name && t.category === "cash") {
        name = "Tarik Tunai Mandiri";
      }
      if (name) {
        merchantMap[name] = (merchantMap[name] || 0) + t.amount;
      }
    });
  const topMerchants = Object.entries(merchantMap)
    .map(([name, amount]) => ({ name, amount }))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 5);

  const freedom = calculateFinancialFreedom({
    transactions,
    activeRange,
    withdrawalRate,
    inflationRate,
    expectedReturnRate,
    taxAndFeeDrag,
    emergencyBufferMonths,
    currentInvestableAsset,
    currentInvestableAssetConfigured,
    targetYears,
    usdIdrRate: options.usdIdrRate ?? null,
    calculationMode,
    fireStrategy,
    portfolioProfile,
    customBudget,
  });

  const observedDays = Math.max(1, freedom.observedDays || 1);
  const avgDailyExpense = totalExpense / observedDays;
  const savingsRate = totalIncome > 0
    ? ((totalIncome - totalExpense) / totalIncome) * 100
    : (totalExpense > 0 ? -100 : 0);

  return {
    monthlyData,
    totalIncome,
    totalExpense,
    netCashflow: totalIncome - totalExpense,
    periodIncome: totalIncome,
    periodExpense: totalExpense,
    periodTxCount: transactions.length,
    incomeTxCount: incomeTxs.length,
    expenseTxCount: expenseTxs.length,
    savingsRate,
    avgDailyExpense,
    topMerchants,
    budgetRule503020,
    pieData,
    recentTransactions: transactions.slice(0, 8),
    ...freedom,
    assumptions: {
      withdrawalRate,
      inflationRate,
      expectedReturnRate,
      taxAndFeeDrag,
      emergencyBufferMonths,
      currentInvestableAsset,
      currentInvestableAssetConfigured,
      targetYears,
      calculationMode,
      fireStrategy,
      portfolioProfile,
    },
  };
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
  const isMobile = typeof window !== "undefined" && window.innerWidth < 640;
  return (
    <div style={{
      position: "fixed", zIndex: 9999, display: "flex", flexDirection: "column", gap: 8,
      ...(isMobile
        ? { top: 16, left: 16, right: 16 }
        : { bottom: 24, right: 24 }
      ),
    }}>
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
function StatCard({ label, value, sub, color = "#22c55e", icon, sparkPoints }) {
  const defaultSparks = {
    "#22c55e": "2,16 12,14 24,10 36,12 48,6 60,3",
    "#ef4444": "2,4 12,8 24,14 36,9 48,16 60,18",
    "#6366f1": "2,15 12,11 24,13 36,7 48,9 60,2",
    "#f59e0b": "2,12 12,10 24,14 36,8 48,11 60,9",
  };
  const pts = sparkPoints || defaultSparks[color] || "2,14 16,11 30,13 44,7 60,4";

  return (
    <div style={{
      position: "relative",
      overflow: "hidden",
      padding: "18px 20px",
      borderRadius: 16,
      background: "linear-gradient(180deg, rgba(255,255,255,0.045), rgba(255,255,255,0.015))",
      border: "1px solid rgba(255,255,255,0.08)",
      transition: "all .2s ease",
      display: "flex",
      flexDirection: "column",
      gap: 6,
      backdropFilter: "blur(12px)",
      minWidth: 0,
    }}>
      <div style={{
        position: "absolute", top: 0, left: 0, right: 0, height: 1,
        background: `linear-gradient(90deg, transparent, ${color}, transparent)`,
        opacity: 0.7,
      }} />

      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        {icon && (
          <span style={{
            width: 24, height: 24, borderRadius: 7,
            display: "flex", alignItems: "center", justifyContent: "center",
            fontSize: 12, background: `${color}18`, color, border: `1px solid ${color}33`,
          }}>
            {icon}
          </span>
        )}
        <span style={{
          fontSize: 11.5, fontWeight: 600, letterSpacing: "0.08em",
          textTransform: "uppercase", color: "#94a3b8",
        }}>
          {label}
        </span>
      </div>

      <div style={{
        marginTop: 6,
        fontSize: "clamp(20px, 4.4vw, 26px)",
        fontWeight: 700,
        color,
        fontFamily: "'JetBrains Mono', monospace",
        fontVariantNumeric: "tabular-nums",
        letterSpacing: "-0.03em",
        lineHeight: 1.15,
        overflowWrap: "anywhere",
        wordBreak: "break-word",
        minWidth: 0,
      }}>
        {value}
      </div>

      <div style={{ marginTop: 4, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
        {sub && (
          <span style={{ fontSize: 12, color: "#94a3b8", fontWeight: 500, overflowWrap: "anywhere" }}>
            {sub}
          </span>
        )}
        <svg width="60" height="20" viewBox="0 0 62 20" aria-hidden="true" style={{ overflow: "visible", flexShrink: 0, marginLeft: "auto" }}>
          <polyline points={pts} fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" opacity="0.85" />
        </svg>
      </div>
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

// Modal — accessible with Escape key, focus trap, ARIA
function Modal({ open, onClose, title, children, width = 560 }) {
  const dialogRef = useRef(null);
  const titleId = useRef(`modal-title-${Math.random().toString(36).slice(2, 7)}`);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement;
    const el = dialogRef.current;
    if (el) {
      // Focus first input/select/textarea if available, or first focusable element
      const inputEl = el.querySelector('input:not([type="hidden"]), select, textarea');
      if (inputEl) {
        inputEl.focus();
      } else {
        const focusable = el.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
        if (focusable.length) focusable[0].focus();
      }
    }
    const handleKey = (e) => {
      if (e.key === "Escape") {
        onCloseRef.current?.();
        return;
      }
      if (e.key === "Tab" && el) {
        const focusable = el.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
        if (!focusable.length) return;
        const first = focusable[0], last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener("keydown", handleKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", handleKey);
      document.body.style.overflow = "";
      if (prev && typeof prev.focus === "function") prev.focus();
    };
  }, [open]);

  if (!open) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId.current}
      style={{
        position: "fixed", inset: 0, background: "rgba(0,0,0,0.7)", zIndex: 1000,
        display: "flex", alignItems: "center", justifyContent: "center", padding: 16,
        animation: "fadeUp .2s ease",
      }}
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        style={{
          background: "#0f172a", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 20,
          padding: "clamp(16px, 2.5vw, 28px)", width: "100%", maxWidth: width, maxHeight: "90vh", overflowY: "auto",
          boxShadow: "0 24px 64px rgba(0,0,0,0.6)",
          animation: "modalSlideIn .25s ease",
        }}
        onClick={e => e.stopPropagation()}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24 }}>
          <h2 id={titleId.current} style={{ margin: 0, fontSize: 18, fontWeight: 700, color: "#f1f5f9" }}>{title}</h2>
          <button
            onClick={onClose}
            aria-label="Close dialog"
            style={{
              background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.1)",
              color: "#94a3b8", cursor: "pointer", fontSize: 16, lineHeight: 1,
              width: 32, height: 32, borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center",
              transition: "background 0.15s, color 0.15s",
            }}
            onMouseEnter={e => { e.currentTarget.style.background = "rgba(239,68,68,0.15)"; e.currentTarget.style.color = "#fca5a5"; }}
            onMouseLeave={e => { e.currentTarget.style.background = "rgba(255,255,255,0.06)"; e.currentTarget.style.color = "#94a3b8"; }}
          >✕</button>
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

function Btn({ children, variant = "primary", className = "", ...props }) {
  const styles = {
    primary: { background: "#6366f1", color: "#fff" },
    ghost: { background: "rgba(255,255,255,0.06)", color: "#cbd5e1" },
    danger: { background: "#ef4444", color: "#fff" },
    success: { background: "#22c55e", color: "#fff" },
  };
  return (
    <button {...props} className={`btn-base ${className}`} style={{
      ...styles[variant], border: "none", borderRadius: 10, padding: "10px 20px",
      fontSize: 14, fontWeight: 600, cursor: "pointer", fontFamily: "inherit",
      display: "inline-flex", alignItems: "center", gap: 6,
      ...(props.style || {}),
    }}>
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
  const [typeTouched, setTypeTouched] = useState(Boolean(initial.type && initial.id));
  const [merchantTouched, setMerchantTouched] = useState(Boolean(initial.merchant && initial.id));
  const [paymentMethodTouched, setPaymentMethodTouched] = useState(Boolean(initial.paymentMethod && initial.paymentMethod !== "unknown"));
  const [categoryTouched, setCategoryTouched] = useState(Boolean(initial.category && initial.category !== "other_exp" && initial.category !== "other_inc") || Boolean(initial.categorySource === "user"));

  const filteredCats = categories.filter(c => c.type === form.type);
  // If current category doesn't exist in filteredCats (type mismatch in data), include it anyway
  const currentCatInList = filteredCats.some(c => c.id === form.category);
  const currentCatObj = !currentCatInList ? categories.find(c => c.id === form.category) : null;

  const set = (k, v) => setForm(p => {
    const next = { ...p, [k]: v };
    if (k === "type") {
      setTypeTouched(true);
      next.category = v === "expense" ? "other_exp" : "other_inc";
      next.categorySource = undefined;
      setCategoryTouched(false);
    }
    if (k === "merchant") setMerchantTouched(true);
    if (k === "paymentMethod") setPaymentMethodTouched(true);
    if (k === "category") { setCategoryTouched(true); next.categorySource = "user"; }
    if (k === "description") {
      const parsed = parseTransactionDescription(v);
      // 1. Auto-detect type if not manually toggled by user
      if (!typeTouched) {
        const isIncomeMatch = /\b(gaji\w*|payroll\w*|salary\w*|upah\w*|honor\w*|honorarium|income\s+bulanan|penghasilan|hrd|payslip|cashback|shopback|refund|reversal|penjualan|sales|dividen|bunga\s+bank|interest)\b/i.test(v);
        if (isIncomeMatch) {
          next.type = "income";
        }
      }
      // 2. Auto-fill merchant if not manually edited
      if (!merchantTouched && parsed.merchant) {
        next.merchant = parsed.merchant;
      }
      // 3. Auto-fill payment method if not manually edited
      const isAutoEligible = !paymentMethodTouched || !next.paymentMethod || next.paymentMethod === "unknown";
      if (isAutoEligible && parsed.paymentMethod && parsed.paymentMethod !== "unknown") {
        next.paymentMethod = parsed.paymentMethod;
      }
      // 4. Auto-infer category in real-time
      const inferredCategory = inferCategory(
        { ...next, description: v, type: next.type, paymentMethod: parsed.paymentMethod || next.paymentMethod },
        categories,
        parsed,
      );
      const isCategoryAutoEligible = !categoryTouched || !next.category || next.category === "other_exp" || next.category === "other_inc";
      if (isCategoryAutoEligible && inferredCategory.categoryId) {
        next.category = inferredCategory.categoryId;
        next.categorySource = "parser";
        next.categoryConfidence = inferredCategory.categoryConfidence;
        next.categoryEvidence = inferredCategory.categoryEvidence;
      }
    }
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
          {currentCatObj && <option key={currentCatObj.id} value={currentCatObj.id}>{currentCatObj.icon} {currentCatObj.name} ⚠️</option>}
          {filteredCats.map(c => <option key={c.id} value={c.id}>{c.icon} {c.name}</option>)}
        </Select>
      </div>
      <Input label="Description *" placeholder="e.g. Makan siang di warung..." value={form.description} onChange={e => set("description", e.target.value)} />
      <div style={{ display: "grid", gridTemplateColumns: isNarrow ? "1fr" : "1fr 1fr", gap: 12 }}>
        <Input label="Merchant" placeholder="e.g. Alfamart" value={form.merchant} onChange={e => set("merchant", e.target.value)} />
        <Select label="Payment Method" value={form.paymentMethod} onChange={e => set("paymentMethod", e.target.value)}>
          <option value="">Select...</option>
          {Object.entries(PAYMENT_METHOD_LABELS).filter(([k]) => k !== "unknown").map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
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
// HELPER COMPONENTS
// ============================================================

// Expandable section for progressive disclosure
function ExpandableSection({ title, children, defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div style={{ marginTop: 10, border: "1px solid rgba(255,255,255,0.06)", borderRadius: 10, overflow: "hidden" }}>
      <button
        onClick={() => setOpen(p => !p)}
        aria-expanded={open}
        style={{
          width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between",
          padding: "10px 14px", background: "rgba(255,255,255,0.03)", border: "none",
          color: "#cbd5e1", fontSize: 13, fontWeight: 600, cursor: "pointer", fontFamily: "inherit",
          transition: "background 0.15s",
        }}
        onMouseEnter={e => e.currentTarget.style.background = "rgba(255,255,255,0.06)"}
        onMouseLeave={e => e.currentTarget.style.background = "rgba(255,255,255,0.03)"}
      >
        <span>{title}</span>
        <span style={{ transition: "transform 0.2s", transform: open ? "rotate(180deg)" : "rotate(0)", fontSize: 11 }}>▼</span>
      </button>
      {open && (
        <div style={{ padding: "12px 14px", animation: "fadeUp 0.15s ease" }}>
          {children}
        </div>
      )}
    </div>
  );
}

// Mini stat for expandable sections
function MiniStat({ label, value, color = "#e2e8f0" }) {
  return (
    <div style={{ fontSize: 12, color: "#94a3b8" }}>
      {label}
      <div style={{ color, fontSize: 13, fontWeight: 700, marginTop: 2 }}>{value}</div>
    </div>
  );
}

// Confirm dialog
function ConfirmDialog({ open, onClose, onConfirm, title, message }) {
  return (
    <Modal open={open} onClose={onClose} title={title || "Confirm"} width={400}>
      <p style={{ color: "#94a3b8", fontSize: 14, lineHeight: 1.6, marginBottom: 20 }}>{message}</p>
      <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
        <Btn variant="ghost" onClick={onClose}>Cancel</Btn>
        <Btn variant="danger" onClick={() => { onConfirm(); onClose(); }}>Delete</Btn>
      </div>
    </Modal>
  );
}

// ============================================================
// DASHBOARD PAGE
// ============================================================
function DashboardPage({
  categories,
  analytics,
  dateFilter,
  setDateFilter,
  financialAssumptions,
  setFinancialAssumptions,
  calculationMode,
  setCalculationMode,
  fireStrategy,
  setFireStrategy,
  portfolioProfile,
  setPortfolioProfile,
  userBudget,
  setUserBudget,
  onResetBudget,
  onNavigate,
}) {
  const vw = useViewport();
  const isMobile = vw < 640;
  const isTablet = vw < 1024;
  const usdIdrMarketData = useUsdIdrRate();

  const currentBudget = userBudget || analytics.userBudget || USER_BASELINE_BUDGET;

  // Add / Edit Budget Item Modal state
  const [budgetModalOpen, setBudgetModalOpen] = useState(false);
  const [budgetEditItem, setBudgetEditItem] = useState(null);
  const [budgetForm, setBudgetForm] = useState({
    name: "",
    calcMode: "unit", // "unit" (1x * frekuensi) or "fixed" (total langsung)
    unitAmount: "",
    frequency: "20",
    frequencyUnit: "hari kerja",
    amount: "",
    icon: "💳",
    note: "",
    bucket: "needs",
    category: "other_exp",
  });

  // Inline salary editing state
  const [isEditingSalary, setIsEditingSalary] = useState(false);
  const [salaryInput, setSalaryInput] = useState(String(currentBudget.monthlyIncome));

  const handleOpenAddBudgetItem = () => {
    setBudgetEditItem(null);
    setBudgetForm({
      name: "",
      calcMode: "unit",
      unitAmount: "",
      frequency: "20",
      frequencyUnit: "hari kerja",
      amount: "",
      icon: "💳",
      note: "",
      bucket: "needs",
      category: "other_exp",
    });
    setBudgetModalOpen(true);
  };

  const handleOpenEditBudgetItem = (item) => {
    setBudgetEditItem(item);
    const isUnit = item.calcMode === "unit" || (item.unitAmount != null && item.frequency != null);
    const unitAmt = item.unitAmount != null
      ? String(item.unitAmount)
      : (isUnit && item.frequency ? String(Math.round(item.amount / item.frequency)) : "");
    const freq = item.frequency != null ? String(item.frequency) : "20";

    setBudgetForm({
      name: item.name,
      calcMode: isUnit ? "unit" : (item.calcMode || (item.unitAmount ? "unit" : "fixed")),
      unitAmount: unitAmt,
      frequency: freq,
      frequencyUnit: item.frequencyUnit || "hari kerja",
      amount: String(item.amount),
      icon: item.icon || "💳",
      note: item.note || "",
      bucket: item.bucket || "needs",
      category: item.category || "other_exp",
    });
    setBudgetModalOpen(true);
  };

  const handleUnitAmountChange = (val) => {
    const freq = Number(budgetForm.frequency) || 1;
    const unit = Number(val) || 0;
    const total = Math.max(0, Math.round(unit * freq));
    setBudgetForm((p) => {
      const autoNote = unit > 0 ? `${formatIDR(unit)} × ${freq} ${p.frequencyUnit || "hari kerja"}` : "";
      return {
        ...p,
        unitAmount: val,
        amount: String(total),
        note: (!p.note || p.note.startsWith("Rp ")) && autoNote ? autoNote : p.note,
      };
    });
  };

  const handleFrequencyChange = (val, customUnit) => {
    const freq = Number(val) || 1;
    const unit = Number(budgetForm.unitAmount) || 0;
    const total = Math.max(0, Math.round(unit * freq));
    const unitLabel = customUnit || budgetForm.frequencyUnit || "hari kerja";
    setBudgetForm((p) => {
      const autoNote = unit > 0 ? `${formatIDR(unit)} × ${freq} ${unitLabel}` : "";
      return {
        ...p,
        frequency: String(val),
        frequencyUnit: unitLabel,
        amount: String(total),
        note: (!p.note || p.note.startsWith("Rp ")) && autoNote ? autoNote : p.note,
      };
    });
  };

  const handleSaveBudgetItem = () => {
    const isUnit = budgetForm.calcMode === "unit";
    const numAmount = isUnit
      ? Math.max(0, Math.round((Number(budgetForm.unitAmount) || 0) * (Number(budgetForm.frequency) || 1)))
      : Math.max(0, Math.round(Number(budgetForm.amount) || 0));

    if (!budgetForm.name.trim() || numAmount <= 0) return;

    const itemData = {
      name: budgetForm.name.trim(),
      amount: numAmount,
      calcMode: budgetForm.calcMode,
      unitAmount: isUnit ? Number(budgetForm.unitAmount) || 0 : undefined,
      frequency: isUnit ? Number(budgetForm.frequency) || 1 : undefined,
      frequencyUnit: isUnit ? budgetForm.frequencyUnit : undefined,
      icon: budgetForm.icon || "💳",
      note: budgetForm.note.trim() || (isUnit ? `${formatIDR(budgetForm.unitAmount || 0)} × ${budgetForm.frequency || 1} ${budgetForm.frequencyUnit || "kali"}` : ""),
      bucket: budgetForm.bucket,
      category: budgetForm.category,
    };

    let updatedItems = [...currentBudget.items];
    if (budgetEditItem) {
      updatedItems = updatedItems.map((it) =>
        it.id === budgetEditItem.id
          ? { ...it, ...itemData }
          : it
      );
    } else {
      const newItem = {
        id: `budget_item_${Date.now()}`,
        ...itemData,
      };
      updatedItems.push(newItem);
    }

    const updatedBudget = normalizeUserBudget({
      ...currentBudget,
      items: updatedItems,
    });
    setUserBudget?.(updatedBudget);
    setBudgetModalOpen(false);
  };

  const handleDeleteBudgetItem = (id) => {
    if (window.confirm && !window.confirm("Apakah Anda yakin ingin menghapus pos biaya ini?")) return;
    const updatedItems = currentBudget.items.filter((it) => it.id !== id);
    const updatedBudget = normalizeUserBudget({
      ...currentBudget,
      items: updatedItems,
    });
    setUserBudget?.(updatedBudget);
  };

  const handleSaveSalary = () => {
    const newSalary = Math.max(0, Math.round(Number(salaryInput) || 0));
    if (newSalary > 0) {
      const updatedBudget = normalizeUserBudget({
        ...currentBudget,
        monthlyIncome: newSalary,
      });
      setUserBudget?.(updatedBudget);
    }
    setIsEditingSalary(false);
  };

  // Net worth input — per filter mode
  const assetStorageKey = useMemo(() => {
    if (dateFilter.mode === "custom") return `fintrack_asset_custom_${dateFilter.from || ""}_${dateFilter.to || ""}`;
    return `fintrack_asset_${dateFilter.mode}`;
  }, [dateFilter.mode, dateFilter.from, dateFilter.to]);

  const [manualAssetInput, setManualAssetInput] = useState(() => {
    if (financialAssumptions.currentInvestableAssetConfigured && Number.isFinite(financialAssumptions.currentInvestableAsset)) {
      return String(financialAssumptions.currentInvestableAsset);
    }
    try {
      const stored = localStorage.getItem(assetStorageKey);
      return stored && Number.isFinite(Number(stored)) ? stored : "";
    } catch { return ""; }
  });

  // Reload input when filter mode changes
  useEffect(() => {
    try {
      const stored = localStorage.getItem(assetStorageKey);
      if (stored && Number.isFinite(Number(stored))) {
        setManualAssetInput(stored);
        setFinancialAssumptions(prev => ({
          ...prev,
          currentInvestableAssetConfigured: true,
          currentInvestableAsset: Number(stored),
        }));
      } else {
        setManualAssetInput("");
        setFinancialAssumptions(prev => ({
          ...prev,
          currentInvestableAssetConfigured: false,
          currentInvestableAsset: null,
        }));
      }
    } catch {
      setManualAssetInput("");
    }
  }, [assetStorageKey]);

  const freedom = useMemo(
    () => formatFinancialFreedomData(analytics, usdIdrMarketData),
    [analytics, usdIdrMarketData],
  );
  const applyManualAsset = () => {
    const v = Number(manualAssetInput);
    if (!Number.isFinite(v) || v < 0) return;
    setFinancialAssumptions((prev) => ({
      ...prev,
      currentInvestableAssetConfigured: true,
      currentInvestableAsset: v,
    }));
    try { localStorage.setItem(assetStorageKey, String(v)); } catch {}
  };

  const clearManualAsset = () => {
    setManualAssetInput("");
    setFinancialAssumptions((prev) => ({
      ...prev,
      currentInvestableAssetConfigured: false,
      currentInvestableAsset: null,
    }));
    try { localStorage.removeItem(assetStorageKey); } catch {}
  };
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
        <StatCard
          label="Total Income"
          value={formatIDR(analytics.totalIncome)}
          icon="💰"
          color="#22c55e"
          sub={`${analytics.incomeTxCount || 0} transaksi pemasukan`}
        />
        <StatCard
          label="Total Expense"
          value={formatIDR(analytics.totalExpense)}
          icon="💸"
          color="#ef4444"
          sub={`Rata-rata: ${formatIDR(analytics.avgDailyExpense)} / hari`}
        />
        <StatCard
          label="Net Cashflow"
          value={formatIDR(analytics.netCashflow)}
          icon={analytics.netCashflow >= 0 ? "📈" : "📉"}
          color={analytics.netCashflow >= 0 ? "#22c55e" : "#ef4444"}
          sub={analytics.netCashflow >= 0 ? "Surplus arus kas positif" : "Defisit pengeluaran periode ini"}
        />
        <StatCard
          label={`Savings Rate (${rangeLabel})`}
          value={`${analytics.savingsRate >= 0 ? "+" : ""}${analytics.savingsRate.toFixed(1)}%`}
          icon={analytics.savingsRate >= 20 ? "🛡️" : analytics.savingsRate >= 0 ? "⚠️" : "🚨"}
          color={analytics.savingsRate >= 20 ? "#22c55e" : analytics.savingsRate >= 0 ? "#f59e0b" : "#ef4444"}
          sub={analytics.savingsRate >= 30 ? "🟢 Sangat Sehat (Ideal FIRE)" : analytics.savingsRate >= 15 ? "🟢 Sehat (Rekomendasi)" : analytics.savingsRate >= 0 ? "🟡 Waspada (Tabungan Tipis)" : "🔴 Arus Kas Defisit"}
        />
      </div>

      {/* Charts & Insights Row 1: Monthly Trend & Category Breakdown */}
      <div style={{ display: "grid", gridTemplateColumns: `repeat(auto-fit, minmax(${isMobile ? 260 : 380}px, 1fr))`, gap: 16 }}>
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

        {/* Donut chart + 50/30/20 Indonesian Budget Analysis */}
        <div style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 16, padding: 20 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
            <h3 style={{ margin: 0, fontSize: 15, color: "#cbd5e1", fontWeight: 600 }}>{`Expense by Category (${rangeLabel})`}</h3>
            <span style={{ fontSize: 11, color: "#94a3b8" }}>Aturan 50/30/20 & Budget</span>
          </div>

          {/* 50/30/20 Budget Bar */}
          {analytics.budgetRule503020 && (
            <div style={{ marginBottom: 14, padding: "8px 10px", background: "rgba(255,255,255,0.02)", borderRadius: 10, border: "1px solid rgba(255,255,255,0.05)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10.5, marginBottom: 5, flexWrap: "wrap", gap: 4 }}>
                <span style={{ color: "#60a5fa", fontWeight: 600 }}>
                  🔵 Kebutuhan: {analytics.budgetRule503020.needs.pct.toFixed(0)}% <span style={{ color: "#64748b" }}>(≤50% / {formatIDR(analytics.budgetRule503020.needs.idealMonthly)})</span>
                </span>
                <span style={{ color: "#fb923c", fontWeight: 600 }}>
                  🟠 Keinginan: {analytics.budgetRule503020.wants.pct.toFixed(0)}% <span style={{ color: "#64748b" }}>(≤30% / {formatIDR(analytics.budgetRule503020.wants.idealMonthly)})</span>
                </span>
                <span style={{ color: "#a855f7", fontWeight: 600 }}>
                  🟣 Tabungan/Trf: {analytics.budgetRule503020.savings.pct.toFixed(0)}% <span style={{ color: "#64748b" }}>(≥20% / {formatIDR(analytics.budgetRule503020.savings.idealMonthly)})</span>
                </span>
              </div>
              <div style={{ height: 6, background: "rgba(255,255,255,0.06)", borderRadius: 99, display: "flex", overflow: "hidden", gap: 2 }}>
                <div style={{ width: `${Math.min(analytics.budgetRule503020.needs.pct, 100)}%`, background: "#3b82f6", borderRadius: 99 }} />
                <div style={{ width: `${Math.min(analytics.budgetRule503020.wants.pct, 100)}%`, background: "#f97316", borderRadius: 99 }} />
                <div style={{ width: `${Math.min(analytics.budgetRule503020.savings.pct, 100)}%`, background: "#a855f7", borderRadius: 99 }} />
              </div>
            </div>
          )}

          <div style={{ display: "flex", flexDirection: isTablet ? "column" : "row", alignItems: "center", gap: 16 }}>
            <div style={{ width: isTablet ? "100%" : 140, maxWidth: isTablet ? 200 : 140, height: 140, flexShrink: 0 }}>
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={analytics.pieData} cx="50%" cy="50%" innerRadius={36} outerRadius={62}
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
            <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 5, maxHeight: 180, overflowY: "auto", minWidth: 0, width: "100%" }}>
              {analytics.pieData.map(entry => {
                const cat = getCat(entry.id);
                const pct = analytics.totalExpense > 0 ? ((entry.value / analytics.totalExpense) * 100).toFixed(1) : "0.0";
                return (
                  <div
                    key={entry.id}
                    onClick={() => onNavigate?.("transactions", { category: entry.id })}
                    title={`Klik untuk filter transaksi kategori ${cat?.name || entry.id}`}
                    style={{
                      display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12, gap: 8,
                      padding: "3px 6px", borderRadius: 6, cursor: "pointer", transition: "background 0.15s",
                    }}
                    onMouseEnter={e => { e.currentTarget.style.background = "rgba(255,255,255,0.06)"; }}
                    onMouseLeave={e => { e.currentTarget.style.background = "transparent"; }}
                  >
                    <span style={{ color: cat?.color || "#fff", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: 1, minWidth: 0 }}>
                      {cat?.icon} {cat?.name || entry.id}
                    </span>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                      <span style={{ fontSize: 10.5, color: "#64748b" }}>{pct}%</span>
                      <span style={{ color: "#cbd5e1", fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>{formatIDR(entry.value)}</span>
                      <span style={{ color: "#475569", fontSize: 10 }}>→</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Charts & Insights Row 2: Top Merchants & Net Cashflow Trend */}
      <div style={{ display: "grid", gridTemplateColumns: `repeat(auto-fit, minmax(${isMobile ? 260 : 380}px, 1fr))`, gap: 16 }}>
        {/* Top Merchants Widget */}
        <div style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 16, padding: 20 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
            <h3 style={{ margin: 0, fontSize: 15, color: "#cbd5e1", fontWeight: 600, display: "flex", alignItems: "center", gap: 6 }}>
              🏪 Top Merchants ({rangeLabel})
            </h3>
            <span style={{ fontSize: 11, color: "#64748b", fontWeight: 600 }}>Pengeluaran Terbesar</span>
          </div>
          {analytics.topMerchants && analytics.topMerchants.length > 0 ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {analytics.topMerchants.map((m, idx) => {
                const pct = analytics.totalExpense > 0 ? (m.amount / analytics.totalExpense) * 100 : 0;
                return (
                  <div key={m.name} style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12.5 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "65%" }}>
                        <span style={{ fontSize: 10, fontWeight: 700, color: "#64748b", width: 16 }}>#{idx + 1}</span>
                        <span style={{ color: "#e2e8f0", fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{m.name}</span>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <span style={{ fontSize: 11, color: "#94a3b8" }}>{pct.toFixed(1)}%</span>
                        <span style={{ color: "#f87171", fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>{formatIDR(m.amount)}</span>
                      </div>
                    </div>
                    <div style={{ height: 4, background: "rgba(255,255,255,0.06)", borderRadius: 99, overflow: "hidden" }}>
                      <div style={{ height: "100%", width: `${pct}%`, background: "linear-gradient(90deg, #ec4899, #f43f5e)", borderRadius: 99 }} />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div style={{ color: "#64748b", fontSize: 13, textAlign: "center", padding: "30px 0" }}>Belum ada merchant di periode ini</div>
          )}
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
      </div>

      {/* Financial Freedom & FIRE Engine Hero Card */}
      <section aria-labelledby="fire-title" style={{
        marginTop: 16, borderRadius: 22,
        background: "linear-gradient(180deg, rgba(99,102,241,.07), rgba(11,15,25,.9) 45%), #0b0f19",
        border: "1px solid rgba(99,102,241,.22)",
        boxShadow: "0 30px 80px -40px rgba(99,102,241,.5)",
        overflow: "hidden"
      }}>
        <div style={{ padding: "clamp(18px, 2.4vw, 28px)" }}>
          {/* Card Header */}
          <div style={{ display: "flex", alignItems: "flex-start", gap: 18, flexWrap: "wrap", justifyContent: "space-between" }}>
            <div style={{ flex: "1 1 420px", minWidth: 280 }}>
              <h2 id="fire-title" style={{ margin: 0, fontSize: "clamp(19px, 2.2vw, 24px)", fontWeight: 700, letterSpacing: "-0.025em", display: "flex", alignItems: "center", gap: 9 }}>
                <span aria-hidden="true">🎯</span>
                <span>Target Bebas Finansial &amp; FIRE</span>
              </h2>
              <p style={{ margin: "9px 0 0", fontSize: 13.5, color: "#94a3b8", lineHeight: 1.6 }}>
                Biaya Hidup Target (<b style={{ color: "#e2e8f0", fontFamily: "'JetBrains Mono', monospace", fontWeight: 600 }}>{formatIDR(freedom.avgMonthlyExpense)}</b>) · Surplus Menabung: <b style={{ color: "#86efac", fontFamily: "'JetBrains Mono', monospace", fontWeight: 600 }}>{formatIDR(freedom.effectiveMonthlySavings)}/bln</b> ({((freedom.effectiveMonthlySavings / (freedom.baselineMonthlyIncome || 7776000)) * 100).toFixed(1)}% dari Gaji <span style={{ fontFamily: "'JetBrains Mono', monospace" }}>{formatIDR(freedom.baselineMonthlyIncome || 7776000)}</span>)
              </p>
            </div>
            <div style={{ display: "flex", gap: 9, flexWrap: "wrap" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 7, padding: "8px 12px", borderRadius: 10, background: "rgba(99,102,241,.12)", border: "1px solid rgba(99,102,241,.3)" }}>
                <span aria-hidden="true" style={{ fontSize: 12 }}>⏱️</span>
                <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 12.5, fontWeight: 600, color: "#c7d2fe", fontVariantNumeric: "tabular-nums" }}>
                  Proyeksi FIRE: ~{freedom.projectedYearsToFire || 10.4} Tahun ({freedom.projectedFireYear || 2036})
                </span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 7, padding: "8px 12px", borderRadius: 10, background: "rgba(34,197,94,.1)", border: "1px solid rgba(34,197,94,.28)" }}>
                <span aria-hidden="true" style={{ fontSize: 12 }}>⚡</span>
                <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 12.5, fontWeight: 600, color: "#86efac", fontVariantNumeric: "tabular-nums" }}>
                  Net Compound: {formatPercent(freedom.netReturn, 1)} p.a.
                </span>
              </div>
            </div>
          </div>

          {/* Interactive Controls */}
          <div style={{ marginTop: 22, display: "grid", gap: 16 }}>
            {/* Control 1: Basis Biaya */}
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: ".12em", textTransform: "uppercase", color: "#64748b", marginBottom: 9 }}>Basis Biaya</div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 10 }}>
                <button
                  aria-pressed={(calculationMode || "baseline") === "baseline"}
                  onClick={() => setCalculationMode?.("baseline")}
                  style={{
                    display: "flex", alignItems: "center", gap: 10, padding: "12px 14px", borderRadius: 12,
                    border: `1px solid ${(calculationMode || "baseline") === "baseline" ? "rgba(99,102,241,.6)" : "rgba(255,255,255,.08)"}`,
                    background: (calculationMode || "baseline") === "baseline" ? "rgba(99,102,241,.18)" : "rgba(255,255,255,.02)",
                    color: "#f1f5f9", cursor: "pointer", textAlign: "left", transition: "all .2s",
                    boxShadow: (calculationMode || "baseline") === "baseline" ? "0 0 20px rgba(99,102,241,.25)" : "none"
                  }}
                >
                  <span aria-hidden="true" style={{ fontSize: 16 }}>🎯</span>
                  <span style={{ display: "grid", gap: 2 }}>
                    <span style={{ fontSize: 13.5, fontWeight: 600 }}>Standar Budget</span>
                    <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 11.5, color: "#86efac", fontVariantNumeric: "tabular-nums" }}>
                      {formatIDR(currentBudget.monthlyLivingExpense)}/bln
                    </span>
                  </span>
                </button>

                <button
                  aria-pressed={calculationMode === "historical"}
                  onClick={() => setCalculationMode?.("historical")}
                  style={{
                    display: "flex", alignItems: "center", gap: 10, padding: "12px 14px", borderRadius: 12,
                    border: `1px solid ${calculationMode === "historical" ? "rgba(99,102,241,.6)" : "rgba(255,255,255,.08)"}`,
                    background: calculationMode === "historical" ? "rgba(99,102,241,.18)" : "rgba(255,255,255,.02)",
                    color: "#f1f5f9", cursor: "pointer", textAlign: "left", transition: "all .2s",
                    boxShadow: calculationMode === "historical" ? "0 0 20px rgba(99,102,241,.25)" : "none"
                  }}
                >
                  <span aria-hidden="true" style={{ fontSize: 16 }}>📊</span>
                  <span style={{ display: "grid", gap: 2 }}>
                    <span style={{ fontSize: 13.5, fontWeight: 600 }}>Rata-Rata Mutasi</span>
                    <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 11.5, color: "#cbd5e1", fontVariantNumeric: "tabular-nums" }}>
                      {formatIDR(freedom.historicalAvgMonthlyExpense)}/bln
                    </span>
                  </span>
                </button>
              </div>
            </div>

            {/* Control 2: Gaya Hidup FIRE */}
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: ".12em", textTransform: "uppercase", color: "#64748b", marginBottom: 9 }}>Gaya Hidup FIRE</div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 9 }}>
                {[
                  { id: "lean", icon: "🪶", label: "Lean", pct: "75%" },
                  { id: "standard", icon: "🎯", label: "Standard", pct: "100%" },
                  { id: "fat", icon: "💎", label: "Fat", pct: "150%" },
                  { id: "barista", icon: "☕", label: "Barista", pct: "50%" },
                ].map(s => {
                  const active = (fireStrategy || "standard") === s.id;
                  return (
                    <button
                      key={s.id}
                      aria-pressed={active}
                      onClick={() => setFireStrategy?.(s.id)}
                      style={{
                        display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
                        padding: "11px 12px", borderRadius: 11,
                        border: `1px solid ${active ? "rgba(168,85,247,.6)" : "rgba(255,255,255,.08)"}`,
                        background: active ? "rgba(168,85,247,.22)" : "rgba(255,255,255,.025)",
                        color: active ? "#f3e8ff" : "#94a3b8",
                        fontSize: 13, fontWeight: 600, cursor: "pointer", transition: "all .2s",
                        boxShadow: active ? "0 0 20px rgba(168,85,247,.25)" : "none"
                      }}
                    >
                      <span aria-hidden="true">{s.icon}</span>
                      <span>{s.label}</span>
                      <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 11, opacity: 0.8, fontVariantNumeric: "tabular-nums" }}>{s.pct}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Control 3: Strategi Portofolio & Mesin Yield */}
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: ".12em", textTransform: "uppercase", color: "#64748b", marginBottom: 9 }}>Strategi Portofolio &amp; Mesin Yield</div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(255px, 1fr))", gap: 10 }}>
                {Object.values(PORTFOLIO_PROFILES).map((p) => {
                  const active = (portfolioProfile || "hybrid_defi") === p.id;
                  const isRec = p.id === "hybrid_defi";
                  const isHigh = p.id === "defi_max" || p.id === "defi_yield";
                  return (
                    <button
                      key={p.id}
                      aria-pressed={active}
                      onClick={() => setPortfolioProfile?.(p.id)}
                      style={{
                        position: "relative", display: "grid", gap: 6, padding: "14px 14px 12px", borderRadius: 13,
                        border: `1px solid ${active ? "rgba(99,102,241,.65)" : "rgba(255,255,255,.08)"}`,
                        background: active ? "rgba(99,102,241,.18)" : "rgba(255,255,255,.025)",
                        color: "#f1f5f9", textAlign: "left", cursor: "pointer", transition: "all .2s",
                        boxShadow: active ? "0 8px 26px -8px rgba(99,102,241,.5)" : "none"
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                        <span style={{ fontSize: 13.5, fontWeight: 600, letterSpacing: "-0.01em", color: active ? "#e0e7ff" : "#f1f5f9" }}>
                          {p.name}
                        </span>
                        {(isRec || isHigh) && (
                          <span style={{
                            flexShrink: 0,
                            fontFamily: "'JetBrains Mono', monospace", fontSize: 9.5, fontWeight: 700,
                            letterSpacing: ".08em", textTransform: "uppercase", whiteSpace: "nowrap",
                            color: isRec ? "#fcd34d" : "#ec4899",
                            background: isRec ? "rgba(245,158,11,.14)" : "rgba(236,72,153,.14)",
                            border: `1px solid ${isRec ? "rgba(245,158,11,.3)" : "rgba(236,72,153,.3)"}`,
                            borderRadius: 5, padding: "2px 6px"
                          }}>
                            {isRec ? "RECOMMENDED" : "HIGH YIELD"}
                          </span>
                        )}
                      </div>
                      <span style={{ fontSize: 11.5, color: "#94a3b8", lineHeight: 1.5 }}>{p.tagline}</span>
                      <span style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 2 }}>
                        <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 12, fontWeight: 700, color: "#86efac", fontVariantNumeric: "tabular-nums" }}>
                          {formatPercent(p.netReturn, 1)}
                        </span>
                        <span style={{ fontSize: 10.5, color: "#64748b" }}>net compound</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Key Metrics Grid */}
          <div style={{ marginTop: 22, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(235px, 1fr))", gap: 12 }}>
            <div style={{ padding: 16, borderRadius: 14, background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.08)" }}>
              <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: ".07em", textTransform: "uppercase", color: "#94a3b8", lineHeight: 1.45 }}>Freedom Target</div>
              <div style={{ marginTop: 10, fontFamily: "'JetBrains Mono', monospace", fontSize: 20, fontWeight: 700, letterSpacing: "-0.03em", fontVariantNumeric: "tabular-nums", color: "#c7d2fe" }}>
                {formatIDR(freedom.inflationAdjustedTarget)}
              </div>
              <div style={{ marginTop: 6, fontFamily: "'JetBrains Mono', monospace", fontSize: 11.5, color: "#94a3b8", fontVariantNumeric: "tabular-nums" }}>
                USD: {freedom.marketDataStatus === "ok" ? formatUSD(freedom.targetInUsd) : `$${Math.round((freedom.inflationAdjustedTarget || 0) / 17650).toLocaleString()}`} · Base: {formatIDR(freedom.baseFreedomTarget)}
              </div>
              <div style={{ marginTop: 9, fontSize: 11, color: "#c7d2fe", background: "rgba(99,102,241,.14)", border: "1px solid rgba(99,102,241,.32)", borderRadius: 6, padding: "4px 7px", display: "inline-block" }}>
                4% Rule + Inflasi 3.5%
              </div>
            </div>

            <div style={{ padding: 16, borderRadius: 14, background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.08)" }}>
              <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: ".07em", textTransform: "uppercase", color: "#94a3b8", lineHeight: 1.45 }}>Biaya Hidup Bulanan Target</div>
              <div style={{ marginTop: 10, fontFamily: "'JetBrains Mono', monospace", fontSize: 20, fontWeight: 700, letterSpacing: "-0.03em", fontVariantNumeric: "tabular-nums", color: "#f1f5f9" }}>
                {formatIDR(freedom.avgMonthlyExpense)} / bln
              </div>
              <div style={{ marginTop: 6, fontFamily: "'JetBrains Mono', monospace", fontSize: 11.5, color: "#94a3b8", fontVariantNumeric: "tabular-nums" }}>
                Tahunan: {formatIDR(freedom.annualExpense)} / thn
              </div>
              <div style={{ marginTop: 9, fontSize: 11, color: "#94a3b8", background: "rgba(255,255,255,.05)", border: "1px solid rgba(255,255,255,.1)", borderRadius: 6, padding: "4px 7px", display: "inline-block" }}>
                ×{freedom.strategyMultiplier} Gaya Hidup
              </div>
            </div>

            <div style={{ padding: 16, borderRadius: 14, background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.08)" }}>
              <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: ".07em", textTransform: "uppercase", color: "#94a3b8", lineHeight: 1.45 }}>Passive Income Portofolio</div>
              <div style={{ marginTop: 10, fontFamily: "'JetBrains Mono', monospace", fontSize: 20, fontWeight: 700, letterSpacing: "-0.03em", fontVariantNumeric: "tabular-nums", color: "#86efac" }}>
                {formatIDR(freedom.totalMonthlyPortfolioYield || freedom.monthlyPassiveIncome)} / bln
              </div>
              <div style={{ marginTop: 6, fontFamily: "'JetBrains Mono', monospace", fontSize: 11.5, color: "#94a3b8", fontVariantNumeric: "tabular-nums" }}>
                {formatPercent(freedom.netReturn, 1)} p.a. net compound
              </div>
              <div style={{ marginTop: 9, fontSize: 11, color: "#86efac", background: "rgba(34,197,94,.12)", border: "1px solid rgba(34,197,94,.28)", borderRadius: 6, padding: "4px 7px", display: "inline-block" }}>
                100% Menutup Biaya FIRE
              </div>
            </div>

            <div style={{ padding: 16, borderRadius: 14, background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.08)" }}>
              <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: ".07em", textTransform: "uppercase", color: "#94a3b8", lineHeight: 1.45 }}>Waktu Tempuh &amp; Buffer</div>
              <div style={{ marginTop: 10, fontFamily: "'JetBrains Mono', monospace", fontSize: 20, fontWeight: 700, letterSpacing: "-0.03em", fontVariantNumeric: "tabular-nums", color: "#cbd5e1" }}>
                ~{freedom.projectedYearsToFire || 10.4} Thn <span style={{ fontSize: 13, color: "#94a3b8", fontWeight: 500 }}>({freedom.projectedFireYear || 2036})</span>
              </div>
              <div style={{ marginTop: 6, fontFamily: "'JetBrains Mono', monospace", fontSize: 11.5, color: "#94a3b8", fontVariantNumeric: "tabular-nums" }}>
                Buffer 6 Bln: {formatIDR(freedom.emergencyBuffer)}
              </div>
              <div style={{ marginTop: 9, fontSize: 11, color: freedom.emergencyBufferCovered ? "#86efac" : "#fcd34d", background: freedom.emergencyBufferCovered ? "rgba(34,197,94,.12)" : "rgba(245,158,11,.12)", border: `1px solid ${freedom.emergencyBufferCovered ? "rgba(34,197,94,.28)" : "rgba(245,158,11,.28)"}`, borderRadius: 6, padding: "4px 7px", display: "inline-block" }}>
                {freedom.emergencyBufferCovered ? "🛡️ Buffer Terpenuhi" : `🛡️ Buffer Progress: ${freedom.emergencyBufferProgress?.toFixed(0)}%`}
              </div>
            </div>
          </div>

          {/* Visual Asset Allocation & Target Distribution Breakdown */}
          <div style={{ marginTop: 22 }}>
            <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginBottom: 10 }}>
              <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: ".12em", textTransform: "uppercase", color: "#64748b" }}>Alokasi Portofolio ({freedom.portfolioDetails?.name})</div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", fontFamily: "'JetBrains Mono', monospace", fontSize: 11.5, color: "#94a3b8", fontVariantNumeric: "tabular-nums" }}>
                <span>Estimasi Yield Arus Kas: <strong style={{ color: "#86efac" }}>{formatIDR(freedom.totalMonthlyPortfolioYield)}/bln</strong></span>
              </div>
            </div>

            {/* Segmented Pill Bar */}
            <div role="img" aria-label="Bobot alokasi aset" style={{ display: "flex", height: 12, borderRadius: 99, overflow: "hidden", border: "1px solid rgba(255,255,255,0.09)", background: "#05070d", marginBottom: 12 }}>
              {freedom.assetAllocation?.map((asset, i) => (
                <div
                  key={i}
                  title={`${asset.name}: ${(asset.weight * 100).toFixed(0)}%`}
                  style={{
                    height: "100%",
                    width: `${asset.weight * 100}%`,
                    background: asset.color || "#6366f1",
                    transition: "width .45s cubic-bezier(.4,0,.2,1)"
                  }}
                />
              ))}
            </div>

            {/* Asset Cards Grid */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 10 }}>
              {freedom.assetAllocation?.map((asset, idx) => (
                <div
                  key={idx}
                  style={{
                    padding: 14, borderRadius: 13, background: "rgba(255,255,255,0.025)",
                    border: "1px solid rgba(255,255,255,0.07)", borderLeft: `2px solid ${asset.color || "#6366f1"}`
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                    <span style={{ fontSize: 13, fontWeight: 600, color: "#f1f5f9" }}>{asset.icon} {asset.name}</span>
                    <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 12, fontWeight: 700, color: asset.color, fontVariantNumeric: "tabular-nums" }}>
                      {(asset.weight * 100).toFixed(0)}%
                    </span>
                  </div>
                  <div style={{ marginTop: 9, fontFamily: "'JetBrains Mono', monospace", fontSize: 14, fontWeight: 600, color: "#e2e8f0", fontVariantNumeric: "tabular-nums" }}>
                    {formatIDR(asset.nominalAmount)}
                  </div>
                  <div style={{ marginTop: 7, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 11, color: "#86efac", fontVariantNumeric: "tabular-nums" }}>
                      APR {formatPercent(asset.returnRate, 1)}
                    </span>
                    <span style={{ color: "#334155" }}>·</span>
                    <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 11, color: "#94a3b8", fontVariantNumeric: "tabular-nums" }}>
                      +{formatIDR(asset.monthlyYield)}/bln
                    </span>
                  </div>
                  <div style={{ marginTop: 9, fontSize: 11.5, color: "#64748b", lineHeight: 1.5 }}>
                    {asset.note}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Rencana Setoran Menabung & Investasi Per Bulan Table */}
          <div style={{ marginTop: 24, borderRadius: 16, border: "1px solid rgba(255,255,255,0.08)", overflow: "hidden", background: "rgba(255,255,255,0.015)" }}>
            <div style={{ padding: "16px 18px", borderBottom: "1px solid rgba(255,255,255,0.07)", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 14, flexWrap: "wrap" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
                <span aria-hidden="true" style={{ fontSize: 16 }}>💰</span>
                <span style={{ fontSize: 14.5, fontWeight: 600, color: "#f8fafc" }}>Rencana Setoran Menabung &amp; Investasi Per Bulan</span>
              </div>
              <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 11.5, color: "#86efac", fontVariantNumeric: "tabular-nums", padding: "6px 10px", borderRadius: 8, background: "rgba(34,197,94,.07)", border: "1px solid rgba(34,197,94,.22)" }}>
                Surplus: {formatIDR(freedom.effectiveMonthlySavings)}/bln ({((freedom.effectiveMonthlySavings / (freedom.baselineMonthlyIncome || 7776000)) * 100).toFixed(1)}%)
              </div>
            </div>

            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 840 }}>
                <thead>
                  <tr style={{ background: "rgba(255,255,255,0.02)" }}>
                    <th style={{ textAlign: "left", padding: "11px 16px", fontSize: 10.5, fontWeight: 700, letterSpacing: ".1em", textTransform: "uppercase", color: "#64748b", borderBottom: "1px solid rgba(255,255,255,0.07)" }}>Instrumen Investasi</th>
                    <th style={{ textAlign: "right", padding: "11px 12px", fontSize: 10.5, fontWeight: 700, letterSpacing: ".1em", textTransform: "uppercase", color: "#64748b", borderBottom: "1px solid rgba(255,255,255,0.07)" }}>Porsi</th>
                    <th style={{ textAlign: "right", padding: "11px 12px", fontSize: 10.5, fontWeight: 700, letterSpacing: ".1em", textTransform: "uppercase", color: "#64748b", borderBottom: "1px solid rgba(255,255,255,0.07)" }}>Setoran / Bln</th>
                    <th style={{ textAlign: "right", padding: "11px 12px", fontSize: 10.5, fontWeight: 700, letterSpacing: ".1em", textTransform: "uppercase", color: "#64748b", borderBottom: "1px solid rgba(255,255,255,0.07)" }}>Setoran / Thn</th>
                    <th style={{ textAlign: "right", padding: "11px 12px", fontSize: 10.5, fontWeight: 700, letterSpacing: ".1em", textTransform: "uppercase", color: "#64748b", borderBottom: "1px solid rgba(255,255,255,0.07)" }}>Target Return</th>
                    <th style={{ textAlign: "right", padding: "11px 12px", fontSize: 10.5, fontWeight: 700, letterSpacing: ".1em", textTransform: "uppercase", color: "#64748b", borderBottom: "1px solid rgba(255,255,255,0.07)" }}>Proyeksi 1 Thn</th>
                    <th style={{ textAlign: "left", padding: "11px 16px", fontSize: 10.5, fontWeight: 700, letterSpacing: ".1em", textTransform: "uppercase", color: "#64748b", borderBottom: "1px solid rgba(255,255,255,0.07)" }}>Peran &amp; Strategi</th>
                  </tr>
                </thead>
                <tbody>
                  {freedom.assetAllocation?.map((asset, idx) => (
                    <tr key={idx} style={{ borderBottom: "1px solid rgba(255,255,255,0.04)", transition: "background .15s" }}>
                      <td style={{ padding: "13px 16px" }}>
                        <span style={{ display: "flex", alignItems: "center", gap: 9, fontSize: 13, fontWeight: 500, color: "#f1f5f9" }}>
                          <span style={{ width: 7, height: 7, borderRadius: 2, background: asset.color || "#6366f1" }} />
                          <span>{asset.icon} {asset.name}</span>
                        </span>
                      </td>
                      <td style={{ padding: "13px 12px", textAlign: "right", fontFamily: "'JetBrains Mono', monospace", fontSize: 12.5, color: asset.color, fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>
                        {(asset.weight * 100).toFixed(0)}%
                      </td>
                      <td style={{ padding: "13px 12px", textAlign: "right", fontFamily: "'JetBrains Mono', monospace", fontSize: 12.5, fontWeight: 600, color: "#86efac", fontVariantNumeric: "tabular-nums" }}>
                        {formatIDR(asset.monthlyDeposit)}
                      </td>
                      <td style={{ padding: "13px 12px", textAlign: "right", fontFamily: "'JetBrains Mono', monospace", fontSize: 12.5, color: "#94a3b8", fontVariantNumeric: "tabular-nums" }}>
                        {formatIDR(asset.annualDeposit)}
                      </td>
                      <td style={{ padding: "13px 12px", textAlign: "right", fontFamily: "'JetBrains Mono', monospace", fontSize: 12.5, color: "#38bdf8", fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
                        {formatPercent(asset.returnRate, 1)} p.a.
                      </td>
                      <td style={{ padding: "13px 12px", textAlign: "right", fontFamily: "'JetBrains Mono', monospace", fontSize: 12.5, color: "#c7d2fe", fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
                        ~{formatIDR(asset.projected1Yr)}
                      </td>
                      <td style={{ padding: "13px 16px", fontSize: 11.5, color: "#64748b", lineHeight: 1.5, maxWidth: 280 }}>
                        {asset.note}
                      </td>
                    </tr>
                  ))}
                  <tr style={{ background: "rgba(99,102,241,.06)", borderTop: "1px solid rgba(255,255,255,0.1)" }}>
                    <td style={{ padding: "13px 16px", fontSize: 12.5, fontWeight: 700, color: "#e0e7ff" }}>Total Tabungan / Setoran</td>
                    <td style={{ padding: "13px 12px", textAlign: "right", fontFamily: "'JetBrains Mono', monospace", fontSize: 12.5, fontWeight: 700, color: "#86efac", fontVariantNumeric: "tabular-nums" }}>100%</td>
                    <td style={{ padding: "13px 12px", textAlign: "right", fontFamily: "'JetBrains Mono', monospace", fontSize: 13, fontWeight: 700, color: "#86efac", fontVariantNumeric: "tabular-nums" }}>{formatIDR(freedom.effectiveMonthlySavings)}</td>
                    <td style={{ padding: "13px 12px", textAlign: "right", fontFamily: "'JetBrains Mono', monospace", fontSize: 12.5, fontWeight: 700, color: "#94a3b8", fontVariantNumeric: "tabular-nums" }}>{formatIDR(freedom.effectiveMonthlySavings * 12)}</td>
                    <td style={{ padding: "13px 12px", textAlign: "right", fontFamily: "'JetBrains Mono', monospace", fontSize: 12.5, fontWeight: 700, color: "#38bdf8", fontVariantNumeric: "tabular-nums" }}>{formatPercent(freedom.netReturn, 1)} net</td>
                    <td style={{ padding: "13px 12px", textAlign: "right", fontFamily: "'JetBrains Mono', monospace", fontSize: 12.5, fontWeight: 700, color: "#c7d2fe", fontVariantNumeric: "tabular-nums" }}>~{formatIDR(freedom.assetAllocation?.reduce((s, a) => s + (a.projected1Yr || 0), 0))}</td>
                    <td style={{ padding: "13px 16px", fontSize: 11.5, color: "#86efac" }}>100% Surplus Disiplin Diinvestasikan</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Progress Bar & Real Portfolio Asset Updater */}
          <div style={{ marginTop: 22, padding: 18, borderRadius: 16, background: "rgba(255,255,255,0.025)", border: "1px solid rgba(255,255,255,0.08)" }}>
            <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 14, flexWrap: "wrap" }}>
              <div>
                <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: ".12em", textTransform: "uppercase", color: "#64748b" }}>Progres Aset vs Freedom Target</div>
                <div style={{ marginTop: 8, fontFamily: "'JetBrains Mono', monospace", fontSize: 18, fontWeight: 700, color: "#f1f5f9", fontVariantNumeric: "tabular-nums" }}>
                  {formatIDR(freedom.progressAsset)} <span style={{ color: "#475569", fontWeight: 400 }}>/ {formatIDR(freedom.inflationAdjustedTarget)}</span>
                </div>
              </div>
              <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 22, fontWeight: 700, color: "#818cf8", fontVariantNumeric: "tabular-nums" }}>
                {freedom.progressPercent.toFixed(1)}%
              </div>
            </div>

            <div style={{ marginTop: 12, height: 10, borderRadius: 99, background: "#05070d", border: "1px solid rgba(255,255,255,0.08)", overflow: "hidden" }}>
              <div style={{
                height: "100%", width: `${Math.min(freedom.progressPercent, 100)}%`,
                background: "linear-gradient(90deg, #6366f1, #a855f7)",
                boxShadow: "0 0 16px rgba(99,102,241,.6)", transition: "width .5s cubic-bezier(.4,0,.2,1)"
              }} />
            </div>

            <div style={{ marginTop: 14, display: "flex", gap: 9, flexWrap: "wrap", alignItems: "center" }}>
              <label htmlFor="asetInput" style={{ fontSize: 12.5, color: "#94a3b8" }}>Update aset riil</label>
              <input
                id="asetInput"
                type="number"
                inputMode="numeric"
                placeholder="cth. 118400000"
                value={manualAssetInput}
                onChange={(e) => setManualAssetInput(e.target.value)}
                style={{
                  flex: "1 1 200px", padding: "10px 12px", borderRadius: 10,
                  border: "1px solid rgba(255,255,255,0.1)", background: "#05070d",
                  color: "#f1f5f9", fontFamily: "'JetBrains Mono', monospace", fontSize: 13,
                  fontVariantNumeric: "tabular-nums", outline: "none", transition: "all .18s"
                }}
              />
              <button
                onClick={applyManualAsset}
                style={{
                  padding: "10px 16px", borderRadius: 10, border: "1px solid rgba(99,102,241,.4)",
                  background: "linear-gradient(135deg, #6366f1, #7c3aed)", color: "#fff",
                  fontSize: 13, fontWeight: 600, cursor: "pointer", transition: "all .18s"
                }}
              >
                Simpan Aset
              </button>
              {manualAssetInput && (
                <button
                  onClick={clearManualAsset}
                  style={{ background: "none", border: "none", color: "#64748b", fontSize: 12, cursor: "pointer", textDecoration: "underline" }}
                >
                  Reset
                </button>
              )}
            </div>
          </div>

          {/* Deep Dive Accordions */}
          <div style={{ marginTop: 22, display: "grid", gap: 10 }}>
            {/* Expandable: Panduan Arsitektur DeFi DLMM & Krystal Vaults */}
            <ExpandableSection title="⚡ Arsitektur DeFi DLMM & Krystal Auto-Farm Vaults (docs.krystal.app)" defaultOpen={false}>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 10 }}>
                <div style={{ padding: "12px 14px", background: "rgba(255,255,255,0.03)", borderRadius: 8, border: "1px solid rgba(255,255,255,0.05)" }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: "#a855f7", marginBottom: 4 }}>🎯 Discrete Price Bins (DLMM)</div>
                  <div style={{ fontSize: 12, color: "#94a3b8", lineHeight: 1.5 }}>
                    Likuiditas dikonsentrasikan pada rentang harga aktif (bins). Efisiensi modal meningkat hingga 10-50x dibandingkan model AMM konvensional, menghasilkan fee transaksi harian jauh lebih tinggi.
                  </div>
                </div>
                <div style={{ padding: "12px 14px", background: "rgba(255,255,255,0.03)", borderRadius: 8, border: "1px solid rgba(255,255,255,0.05)" }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: "#38bdf8", marginBottom: 4 }}>🤖 Automated Rebalancing AI</div>
                  <div style={{ fontSize: 12, color: "#94a3b8", lineHeight: 1.5 }}>
                    Vault Krystal secara otomatis memantau fluktuasi pasar dan menggeser rentang likuiditas aktif saat harga bergerak, mencegah posisi terhenti (out-of-range) tanpa intervensi manual.
                  </div>
                </div>
                <div style={{ padding: "12px 14px", background: "rgba(255,255,255,0.03)", borderRadius: 8, border: "1px solid rgba(255,255,255,0.05)" }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: "#22c55e", marginBottom: 4 }}>🌾 Auto-Compounding Yield</div>
                  <div style={{ fontSize: 12, color: "#94a3b8", lineHeight: 1.5 }}>
                    Fee perdagangan dan reward LP dikumpulkan secara berkala, di-swap kembali ke underlying token, dan di-reinvestasikan ke dalam pool likuiditas untuk efek bunga berbunga maksimal.
                  </div>
                </div>
                <div style={{ padding: "12px 14px", background: "rgba(255,255,255,0.03)", borderRadius: 8, border: "1px solid rgba(255,255,255,0.05)" }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: "#f59e0b", marginBottom: 4 }}>🛡️ Mitigasi Impermanent Loss</div>
                  <div style={{ fontSize: 12, color: "#94a3b8", lineHeight: 1.5 }}>
                    Didominasi oleh stablecoin pairs (USDC/USDT) dan liquid staking tokens (SOL/LST, ETH/LST) dengan deviasi harga minim, melindungi modal pokok sembari mencetak return 15-25%+ APR.
                  </div>
                </div>
              </div>
            </ExpandableSection>

            {/* Expandable: Detail Rincian Biaya Hidup Pokok Bulanan (Editable & Addable) */}
            <ExpandableSection
              title={`📋 Rincian Standar Biaya Hidup Pokok (${formatIDR(currentBudget.monthlyLivingExpense)}/bln)`}
              defaultOpen={false}
            >
              {/* Summary bar & Controls */}
              <div style={{ marginBottom: 14, padding: "12px 14px", background: "rgba(255,255,255,0.03)", borderRadius: 10, border: "1px solid rgba(255,255,255,0.06)", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
                  <div>
                    <span style={{ fontSize: 11, color: "#94a3b8", display: "block" }}>Gaji Bersih / Pemasukan:</span>
                    {isEditingSalary ? (
                      <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 2 }}>
                        <input
                          type="number"
                          value={salaryInput}
                          onChange={(e) => setSalaryInput(e.target.value)}
                          style={{ width: 130, padding: "4px 8px", fontSize: 12.5, background: "rgba(0,0,0,0.3)", border: "1px solid #6366f1", borderRadius: 6, color: "#fff" }}
                        />
                        <button onClick={handleSaveSalary} style={{ padding: "4px 8px", background: "#22c55e", border: "none", borderRadius: 6, color: "#000", fontSize: 11, fontWeight: 700, cursor: "pointer" }}>Simpan</button>
                        <button onClick={() => setIsEditingSalary(false)} style={{ padding: "4px 8px", background: "transparent", border: "1px solid rgba(255,255,255,0.2)", borderRadius: 6, color: "#94a3b8", fontSize: 11, cursor: "pointer" }}>Batal</button>
                      </div>
                    ) : (
                      <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 2 }}>
                        <strong style={{ fontSize: 14, color: "#86efac" }}>{formatIDR(currentBudget.monthlyIncome)}/bln</strong>
                        <button onClick={() => { setSalaryInput(String(currentBudget.monthlyIncome)); setIsEditingSalary(true); }} style={{ background: "none", border: "none", color: "#a5b4fc", fontSize: 11, cursor: "pointer", textDecoration: "underline" }}>Edit</button>
                      </div>
                    )}
                  </div>
                  <div style={{ height: 28, width: 1, background: "rgba(255,255,255,0.1)" }} />
                  <div>
                    <span style={{ fontSize: 11, color: "#94a3b8", display: "block" }}>Total Biaya Hidup:</span>
                    <strong style={{ fontSize: 14, color: "#f87171" }}>{formatIDR(currentBudget.monthlyLivingExpense)}/bln</strong>
                  </div>
                  <div style={{ height: 28, width: 1, background: "rgba(255,255,255,0.1)" }} />
                  <div>
                    <span style={{ fontSize: 11, color: "#94a3b8", display: "block" }}>Surplus Menabung:</span>
                    <strong style={{ fontSize: 14, color: "#38bdf8" }}>{formatIDR(currentBudget.targetMonthlySurplus)}/bln ({currentBudget.savingsRate}%)</strong>
                  </div>
                </div>

                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    onClick={handleOpenAddBudgetItem}
                    style={{
                      padding: "6px 12px", borderRadius: 8, fontSize: 12, fontWeight: 600,
                      background: "linear-gradient(135deg, #6366f1, #a855f7)", color: "#fff", border: "none",
                      cursor: "pointer", display: "flex", alignItems: "center", gap: 5,
                    }}
                  >
                    <span>+</span> Tambah Biaya Baru
                  </button>
                  <button
                    onClick={() => {
                      if (window.confirm && window.confirm("Reset seluruh rincian anggaran biaya hidup ke default bawaan?")) {
                        onResetBudget?.();
                      }
                    }}
                    style={{
                      padding: "6px 10px", borderRadius: 8, fontSize: 11.5,
                      background: "rgba(255,255,255,0.05)", color: "#94a3b8", border: "1px solid rgba(255,255,255,0.1)",
                      cursor: "pointer",
                    }}
                  >
                    Reset ke Default
                  </button>
                </div>
              </div>

              {/* Grid of living expense items */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 10 }}>
                {currentBudget.items.map((item) => (
                  <div
                    key={item.id}
                    style={{
                      padding: "10px 12px", background: "rgba(255,255,255,0.03)", borderRadius: 8,
                      border: "1px solid rgba(255,255,255,0.06)", display: "flex", flexDirection: "column", justifyContent: "space-between",
                    }}
                  >
                    <div>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 4 }}>
                        <span style={{ fontSize: 12.5, fontWeight: 600, color: "#f1f5f9", display: "flex", alignItems: "center", gap: 5 }}>
                          <span>{item.icon}</span>
                          <span>{item.name}</span>
                        </span>
                        <span style={{
                          fontSize: 10, padding: "1px 5px", borderRadius: 4, fontWeight: 600,
                          background: item.bucket === "wants" ? "rgba(245,158,11,0.15)" : "rgba(59,130,246,0.15)",
                          color: item.bucket === "wants" ? "#fbbf24" : "#60a5fa",
                        }}>
                          {item.bucket === "wants" ? "Keinginan (30%)" : "Kebutuhan (50%)"}
                        </span>
                      </div>
                      <div style={{ fontSize: 15, fontWeight: 700, color: "#e2e8f0", marginTop: 4 }}>
                        {formatIDR(item.amount)}
                      </div>
                      <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 2 }}>
                        {item.note || "—"}
                      </div>
                    </div>

                    <div style={{ display: "flex", justifyContent: "flex-end", gap: 6, marginTop: 8, paddingTop: 6, borderTop: "1px solid rgba(255,255,255,0.04)" }}>
                      <button
                        onClick={() => handleOpenEditBudgetItem(item)}
                        style={{ background: "none", border: "none", color: "#a5b4fc", fontSize: 11, cursor: "pointer", padding: "2px 4px" }}
                      >
                        ✏️ Edit
                      </button>
                      <button
                        onClick={() => handleDeleteBudgetItem(item.id)}
                        style={{ background: "none", border: "none", color: "#f87171", fontSize: 11, cursor: "pointer", padding: "2px 4px" }}
                      >
                        🗑️ Hapus
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </ExpandableSection>

            {/* Expandable: Asumsi Keuangan & Parameter Pasar */}
            <ExpandableSection title="📊 Asumsi SWR, Inflasi & Return Pasar" defaultOpen={false}>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 10 }}>
                <MiniStat label="Safe Withdrawal Rate" value={`${formatPercent(freedom.withdrawalRate, 2)} (25x)`} />
                <MiniStat label="Inflasi Tahunan" value={formatPercent(freedom.inflationRate)} />
                <MiniStat label="Expected Return Investasi" value={formatPercent(freedom.expectedReturnRate)} />
                <MiniStat label="Pajak & Biaya Investasi" value={formatPercent(freedom.taxAndFeeDrag)} />
                <MiniStat label="Net Real Return" value={formatPercent(freedom.realNetReturn)} color="#22c55e" />
                <MiniStat label="USD/IDR Kurs" value={freedom.marketDataStatus === "ok" ? freedom.usdIdrRate?.toLocaleString("id-ID", { maximumFractionDigits: 2 }) : "17.650"} />
              </div>
            </ExpandableSection>
          </div>
        </div>
      </section>


      {/* Recent transactions */}
      <div style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 16, padding: 20 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
          <h3 style={{ margin: 0, fontSize: 15, color: "#cbd5e1", fontWeight: 600 }}>Recent Transactions</h3>
          {analytics.recentTransactions.length > 0 && (
            <button
              onClick={() => onNavigate?.("transactions")}
              style={{
                background: "none", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 8,
                padding: "4px 12px", color: "#a5b4fc", fontSize: 12, fontWeight: 600, cursor: "pointer",
                transition: "all 0.15s",
              }}
              onMouseEnter={e => { e.currentTarget.style.background = "rgba(99,102,241,0.1)"; e.currentTarget.style.borderColor = "rgba(99,102,241,0.3)"; }}
              onMouseLeave={e => { e.currentTarget.style.background = "none"; e.currentTarget.style.borderColor = "rgba(255,255,255,0.1)"; }}
            >View All →</button>
          )}
        </div>
        {analytics.recentTransactions.length === 0 ? (
          <div style={{ textAlign: "center", padding: "32px 16px" }}>
            <div style={{ fontSize: 48, marginBottom: 12 }}>📭</div>
            <div style={{ fontSize: 15, color: "#cbd5e1", fontWeight: 600, marginBottom: 4 }}>No transactions yet</div>
            <div style={{ fontSize: 13, color: "#64748b", lineHeight: 1.5 }}>
              Start by adding a transaction manually or importing a bank statement PDF.
            </div>
          </div>
        ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
          {analytics.recentTransactions.map(tx => {
            const cat = getCat(tx.category);
            return (
              <div key={tx.id} style={{
                display: "flex", alignItems: "center", justifyContent: "space-between",
                padding: "12px 8px", borderBottom: "1px solid rgba(255,255,255,0.05)",
                borderRadius: 8, transition: "background 0.1s",
              }}
                onMouseEnter={e => e.currentTarget.style.background = "rgba(255,255,255,0.03)"}
                onMouseLeave={e => e.currentTarget.style.background = "transparent"}
              >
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
        )}
      </div>

      {/* Modal Add / Edit Pos Biaya Hidup Bulanan */}
      <Modal
        open={budgetModalOpen}
        onClose={() => setBudgetModalOpen(false)}
        title={budgetEditItem ? "Edit Pos Biaya Hidup" : "Tambah Pos Biaya Hidup Bulanan"}
        width={480}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <Input
            label="Nama Pos Pengeluaran"
            placeholder="Contoh: Makan Siang Harian / MRT PP / Kos"
            value={budgetForm.name}
            onChange={(e) => setBudgetForm((p) => ({ ...p, name: e.target.value }))}
          />

          {/* Mode Switcher */}
          <div>
            <label style={{ fontSize: 12, color: "#94a3b8", display: "block", marginBottom: 6 }}>
              Metode Input Biaya
            </label>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <button
                type="button"
                onClick={() => {
                  setBudgetForm((p) => ({ ...p, calcMode: "unit" }));
                  if (budgetForm.unitAmount) {
                    handleUnitAmountChange(budgetForm.unitAmount);
                  }
                }}
                style={{
                  padding: "8px 10px", borderRadius: 8, fontSize: 12, fontWeight: 600, cursor: "pointer",
                  background: budgetForm.calcMode === "unit" ? "rgba(99,102,241,0.25)" : "rgba(255,255,255,0.04)",
                  color: budgetForm.calcMode === "unit" ? "#e0e7ff" : "#94a3b8",
                  border: `1px solid ${budgetForm.calcMode === "unit" ? "rgba(99,102,241,0.6)" : "rgba(255,255,255,0.08)"}`,
                }}
              >
                🔄 Biaya 1x × Frekuensi
              </button>
              <button
                type="button"
                onClick={() => setBudgetForm((p) => ({ ...p, calcMode: "fixed" }))}
                style={{
                  padding: "8px 10px", borderRadius: 8, fontSize: 12, fontWeight: 600, cursor: "pointer",
                  background: budgetForm.calcMode === "fixed" ? "rgba(99,102,241,0.25)" : "rgba(255,255,255,0.04)",
                  color: budgetForm.calcMode === "fixed" ? "#e0e7ff" : "#94a3b8",
                  border: `1px solid ${budgetForm.calcMode === "fixed" ? "rgba(99,102,241,0.6)" : "rgba(255,255,255,0.08)"}`,
                }}
              >
                📌 Total Tetap Bulanan
              </button>
            </div>
          </div>

          {budgetForm.calcMode === "unit" ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 10, padding: "12px", background: "rgba(255,255,255,0.03)", borderRadius: 10, border: "1px solid rgba(255,255,255,0.06)" }}>
              <div style={{ display: "grid", gridTemplateColumns: "1.2fr 1fr", gap: 10 }}>
                <Input
                  label="Biaya 1x (IDR)"
                  type="number"
                  placeholder="Contoh: 30000"
                  value={budgetForm.unitAmount}
                  onChange={(e) => handleUnitAmountChange(e.target.value)}
                />
                <Input
                  label="Frekuensi (kali/bln)"
                  type="number"
                  placeholder="Contoh: 20"
                  value={budgetForm.frequency}
                  onChange={(e) => handleFrequencyChange(e.target.value)}
                />
              </div>

              {/* Quick Frequency Presets */}
              <div>
                <span style={{ fontSize: 11, color: "#64748b", display: "block", marginBottom: 4 }}>Pilihan Frekuensi Cepat:</span>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {[
                    { label: "20 hr kerja (Kantor)", freq: "20", unit: "hari kerja" },
                    { label: "30 hr (Harian)", freq: "30", unit: "hari" },
                    { label: "4x (Mingguan)", freq: "4", unit: "kali" },
                    { label: "8x (2x/minggu)", freq: "8", unit: "kali" },
                    { label: "3x / bulan", freq: "3", unit: "kali" },
                    { label: "1x / bulan", freq: "1", unit: "kali" },
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => handleFrequencyChange(preset.freq, preset.unit)}
                      style={{
                        padding: "3px 8px", borderRadius: 6, fontSize: 10.5, cursor: "pointer",
                        background: budgetForm.frequency === preset.freq ? "rgba(99,102,241,0.3)" : "rgba(255,255,255,0.05)",
                        color: budgetForm.frequency === preset.freq ? "#86efac" : "#94a3b8",
                        border: `1px solid ${budgetForm.frequency === preset.freq ? "rgba(34,197,94,0.4)" : "rgba(255,255,255,0.06)"}`,
                      }}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Live Calculation Banner */}
              <div style={{
                padding: "8px 12px", borderRadius: 8, background: "rgba(34,197,94,0.1)",
                border: "1px solid rgba(34,197,94,0.25)", display: "flex", justifyContent: "space-between", alignItems: "center",
              }}>
                <span style={{ fontSize: 12, color: "#cbd5e1" }}>
                  Total Bulanan Otomatis:
                </span>
                <strong style={{ fontSize: 14, color: "#86efac" }}>
                  {formatIDR((Number(budgetForm.unitAmount) || 0) * (Number(budgetForm.frequency) || 1))} / bln
                </strong>
              </div>
            </div>
          ) : (
            <Input
              label="Nominal Biaya Per Bulan (IDR)"
              type="number"
              placeholder="Contoh: 1400000"
              value={budgetForm.amount}
              onChange={(e) => setBudgetForm((p) => ({ ...p, amount: e.target.value }))}
            />
          )}

          <div style={{ display: "grid", gridTemplateColumns: "1.2fr 0.8fr", gap: 10 }}>
            <Select
              label="Jenis Alokasi (50/30/20)"
              value={budgetForm.bucket}
              onChange={(e) => setBudgetForm((p) => ({ ...p, bucket: e.target.value }))}
            >
              <option value="needs">Kebutuhan Pokok (Needs 50%)</option>
              <option value="wants">Keinginan / Hiburan (Wants 30%)</option>
            </Select>
            <Input
              label="Icon Emoji"
              placeholder="🏠 / 🍚 / ☕ / 🏋️"
              value={budgetForm.icon}
              onChange={(e) => setBudgetForm((p) => ({ ...p, icon: e.target.value }))}
            />
          </div>

          <Input
            label="Catatan / Keterangan (Opsional)"
            placeholder="Contoh: Rp 30rb × 20 hari kerja atau Biaya tetap"
            value={budgetForm.note}
            onChange={(e) => setBudgetForm((p) => ({ ...p, note: e.target.value }))}
          />

          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 6 }}>
            <Btn variant="ghost" onClick={() => setBudgetModalOpen(false)}>Batal</Btn>
            <Btn onClick={handleSaveBudgetItem}>Simpan Biaya</Btn>
          </div>
        </div>
      </Modal>
    </div>
  );
}

// ============================================================
// TRANSACTIONS PAGE
// ============================================================
function TransactionsPage({ transactions, categories, onAdd, onEdit, onDelete, onBulkDelete, initialCategory = "all", toast }) {
  const vw = useViewport();
  const isMobile = vw < 640;
  const isSmallTablet = vw < 960;
  const [search, setSearch] = useState("");
  const [filterType, setFilterType] = useState("all");
  const [filterCat, setFilterCat] = useState(initialCategory || "all");
  const [filterPaymentMethod, setFilterPaymentMethod] = useState("all");
  const [filterDateFrom, setFilterDateFrom] = useState("");
  const [filterDateTo, setFilterDateTo] = useState("");

  useEffect(() => {
    if (initialCategory && initialCategory !== "all") {
      setFilterCat(initialCategory);
    }
  }, [initialCategory]);
  const [sort, setSort] = useState({ key: "date", dir: "desc" });
  const [selected, setSelected] = useState(new Set());
  const [page, setPage] = useState(0);
  const [showForm, setShowForm] = useState(false);
  const [editTx, setEditTx] = useState(null);
  const [showFilters, setShowFilters] = useState(!isMobile);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const PAGE_SIZE = 20;
  const paymentMethodOptions = useMemo(() => {
    const set = new Set(
      transactions
        .map((tx) => tx.paymentMethod)
        .filter((x) => typeof x === "string" && x.trim().length),
    );
    return Array.from(set).sort();
  }, [transactions]);

  const getCat = id => categories.find(c => c.id === id);

  const filtered = useMemo(() => {
    let txs = transactions.filter(tx => {
      if (filterType !== "all" && tx.type !== filterType) return false;
      if (filterCat !== "all" && tx.category !== filterCat) return false;
      if (filterPaymentMethod !== "all" && (tx.paymentMethod || "unknown") !== filterPaymentMethod) return false;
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
  }, [transactions, search, filterType, filterCat, filterPaymentMethod, filterDateFrom, filterDateTo, sort]);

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
    const header = ["Date", "Type", "Amount", "Category", "Description", "Merchant", "Payment Method", "Payment Channel", "Source"];
    const rows = filtered.map(t => [t.date, t.type, t.amount, t.category, t.description, t.merchant || "", t.paymentMethod || "", t.paymentChannel || "", t.source]);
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

  const activeFilterCount = [filterType !== "all", filterCat !== "all", filterPaymentMethod !== "all", filterDateFrom, filterDateTo].filter(Boolean).length;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      {/* Controls */}
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {/* Search + action row — always visible */}
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
          <div style={{ flex: "1 1 220px", minWidth: isMobile ? "100%" : 220 }}>
            <Input placeholder="🔍  Search description, merchant..." value={search} onChange={e => { setSearch(e.target.value); setPage(0); }} />
          </div>
          {isMobile && (
            <button
              onClick={() => setShowFilters(p => !p)}
              style={{
                background: activeFilterCount > 0 ? "rgba(99,102,241,0.15)" : "rgba(255,255,255,0.06)",
                border: `1px solid ${activeFilterCount > 0 ? "rgba(99,102,241,0.4)" : "rgba(255,255,255,0.1)"}`,
                borderRadius: 10, padding: "10px 14px", color: activeFilterCount > 0 ? "#a5b4fc" : "#cbd5e1",
                fontSize: 13, fontWeight: 600, cursor: "pointer", fontFamily: "inherit",
                display: "flex", alignItems: "center", gap: 6,
              }}
            >
              ⚙️ Filters {activeFilterCount > 0 && <span style={{ background: "#6366f1", color: "#fff", borderRadius: 99, width: 20, height: 20, display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 11 }}>{activeFilterCount}</span>}
            </button>
          )}
          <Btn variant="ghost" onClick={exportCSV}>⬇ CSV</Btn>
          {selected.size > 0 && (
            <Btn variant="danger" onClick={() => { onBulkDelete(selected); setSelected(new Set()); toast(`Deleted ${selected.size} transactions`, "success"); }}>
              🗑 Delete {selected.size}
            </Btn>
          )}
          <Btn onClick={() => { setEditTx(null); setShowForm(true); }}>+ Add</Btn>
        </div>

        {/* Filters — collapsible on mobile */}
        {(showFilters || !isMobile) && (
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end", animation: isMobile ? "fadeUp 0.15s ease" : "none" }}>
            <select value={filterType} onChange={e => { setFilterType(e.target.value); setPage(0); }} style={{ background: "#1e293b", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 10, padding: "10px 14px", color: "#f1f5f9", fontSize: 13, fontFamily: "inherit", minWidth: isMobile ? "calc(50% - 6px)" : 140, flex: isMobile ? "1 1 calc(50% - 6px)" : "0 0 auto" }}>
              <option value="all">All Types</option>
              <option value="income">Income</option>
              <option value="expense">Expense</option>
            </select>
            <select value={filterCat} onChange={e => { setFilterCat(e.target.value); setPage(0); }} style={{ background: "#1e293b", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 10, padding: "10px 14px", color: "#f1f5f9", fontSize: 13, fontFamily: "inherit", minWidth: isMobile ? "100%" : 180, flex: isMobile ? "1 1 100%" : "0 0 auto" }}>
              <option value="all">All Categories</option>
              {categories.map(c => <option key={c.id} value={c.id}>{c.icon} {c.name}</option>)}
            </select>
            <select value={filterPaymentMethod} onChange={e => { setFilterPaymentMethod(e.target.value); setPage(0); }} style={{ background: "#1e293b", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 10, padding: "10px 14px", color: "#f1f5f9", fontSize: 13, fontFamily: "inherit", minWidth: isMobile ? "100%" : 180, flex: isMobile ? "1 1 100%" : "0 0 auto" }}>
              <option value="all">All Payment Methods</option>
              {paymentMethodOptions.map(pm => <option key={pm} value={pm}>{paymentLabel(pm)}</option>)}
            </select>
            <Input type="date" value={filterDateFrom} onChange={e => { setFilterDateFrom(e.target.value); setPage(0); }} style={{ width: isMobile ? "calc(50% - 6px)" : 140 }} />
            <Input type="date" value={filterDateTo} onChange={e => { setFilterDateTo(e.target.value); setPage(0); }} style={{ width: isMobile ? "calc(50% - 6px)" : 140 }} />
            {activeFilterCount > 0 && (
              <button
                onClick={() => { setFilterType("all"); setFilterCat("all"); setFilterPaymentMethod("all"); setFilterDateFrom(""); setFilterDateTo(""); setPage(0); }}
                style={{ background: "none", border: "1px solid rgba(239,68,68,0.3)", borderRadius: 10, padding: "10px 14px", color: "#fca5a5", fontSize: 12, fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}
              >✕ Clear Filters</button>
            )}
          </div>
        )}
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
                      <span style={{ fontSize: 11, padding: "2px 6px", borderRadius: 6, background: "rgba(99,102,241,0.2)", color: "#c7d2fe" }}>{paymentLabel(tx.paymentMethod)}</span>
                      <span style={{ fontSize: 11, padding: "2px 6px", borderRadius: 6, background: "rgba(255,255,255,0.07)", color: "#94a3b8" }}>{tx.source}</span>
                    </div>
                    <div style={{ display: "flex", gap: 6 }}>
                      <button onClick={() => { setEditTx(tx); setShowForm(true); }} style={{ background: "none", border: "none", color: "#6366f1", cursor: "pointer", fontSize: 16 }} title="Edit">✏️</button>
                      <button onClick={() => setConfirmDelete(tx.id)} style={{ background: "none", border: "none", color: "#ef4444", cursor: "pointer", fontSize: 16 }} title="Delete">🗑️</button>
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
                {[["date", "Date"], ["type", "Type"], ["amount", "Amount"], ["category", "Category"], ["description", "Description"], ["merchant", "Merchant"], ["paymentMethod", "Pay Method"], ["source", "Source"]].map(([key, label]) => (
                  <th key={key} style={thStyle} onClick={() => toggleSort(key)}>
                    {label}<SortIcon col={key} />
                  </th>
                ))}
                <th style={thStyle}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {paged.length === 0 && (
                <tr><td colSpan={10} style={{ ...tdStyle, textAlign: "center", padding: 40, color: "#475569" }}>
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
                    <td style={tdStyle}>{paymentLabel(tx.paymentMethod)}</td>
                    <td style={tdStyle}><span style={{ fontSize: 11, padding: "2px 6px", borderRadius: 6, background: "rgba(255,255,255,0.07)", color: "#94a3b8" }}>{tx.source}</span></td>
                    <td style={tdStyle}>
                      <div style={{ display: "flex", gap: 6 }}>
                        <button onClick={() => { setEditTx(tx); setShowForm(true); }} style={{ background: "none", border: "none", color: "#6366f1", cursor: "pointer", fontSize: 16 }} title="Edit">✏️</button>
                        <button onClick={() => setConfirmDelete(tx.id)} style={{ background: "none", border: "none", color: "#ef4444", cursor: "pointer", fontSize: 16 }} title="Delete">🗑️</button>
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
            } catch (err) {
              toast("Failed to save transaction", "error");
            }
          }}
          onClose={() => { setShowForm(false); setEditTx(null); }} />
      </Modal>

      <ConfirmDialog
        open={!!confirmDelete}
        onClose={() => setConfirmDelete(null)}
        onConfirm={() => { onDelete(confirmDelete); toast("Deleted", "success"); setConfirmDelete(null); }}
        title="Delete Transaction"
        message="Are you sure you want to delete this transaction? This action cannot be undone."
      />
    </div>
  );
}

// ============================================================
// ============================================================
// IMPORT PAGE (Multiple PDF / TXT statements support)
// ============================================================
function formatFileSize(bytes) {
  if (!bytes) return "0 B";
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
  return (bytes / (1024 * 1024)).toFixed(1) + " MB";
}

function ImportPage({ categories, onImport, toast }) {
  const vw = useViewport();
  const isMobile = vw < 640;
  const isDesktop = vw >= 1024;
  const [stage, setStage] = useState("upload"); // upload | parsing | preview | done
  const [parsedData, setParsedData] = useState(null);
  const [editableRows, setEditableRows] = useState([]);
  const [rawText, setRawText] = useState("");
  const [dragging, setDragging] = useState(false);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [loadingProgress, setLoadingProgress] = useState({ current: 0, total: 0, fileName: "" });
  const [uploadedFiles, setUploadedFiles] = useState([]); // [{ id, name, size, count, text, status, error, transactions, header }]
  const fileRef = useRef();

  const handleParse = () => {
    if (!rawText.trim() && !editableRows.length) {
      toast("Paste some statement text or upload PDF files first!", "error");
      return;
    }
    setStage("parsing");
    setTimeout(() => {
      if (editableRows.length > 0 && uploadedFiles.length > 0 && !rawText.trim()) {
        setStage("preview");
        return;
      }
      const result = parseMandiriStatement(rawText);
      setParsedData(result);
      setEditableRows(result.transactions.map(t => ({ ...t })));
      setStage("preview");
    }, 500);
  };

  const processFileList = async (fileList) => {
    if (!fileList || !fileList.length) return;
    const files = Array.from(fileList);
    const validFiles = files.filter(f =>
      f.type === "application/pdf" ||
      f.name.toLowerCase().endsWith(".pdf") ||
      f.type === "text/plain" ||
      f.name.toLowerCase().endsWith(".txt")
    );

    if (!validFiles.length) {
      toast("Unsupported file type(s). Please use PDF or TXT files.", "error");
      return;
    }

    try {
      setLoadingFiles(true);
      const newProcessed = [];

      for (let i = 0; i < validFiles.length; i++) {
        const file = validFiles[i];
        setLoadingProgress({ current: i + 1, total: validFiles.length, fileName: file.name });
        try {
          let text = "";
          if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
            text = await extractTextFromPDF(file);
          } else {
            text = await file.text();
          }

          const parsed = parseMandiriStatement(text);
          newProcessed.push({
            id: `file-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
            name: file.name,
            size: file.size,
            count: parsed.transactions.length,
            header: parsed.header || {},
            transactions: parsed.transactions || [],
            text,
            status: "success",
          });
        } catch (fileErr) {
          console.error(`Error processing file ${file.name}:`, fileErr);
          newProcessed.push({
            id: `file-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
            name: file.name,
            size: file.size,
            count: 0,
            header: {},
            transactions: [],
            text: "",
            status: "error",
            error: String(fileErr.message || fileErr),
          });
        }
      }

      // Merge with existing files without duplicate name+size
      const allFiles = [...uploadedFiles];
      for (const item of newProcessed) {
        const existingIdx = allFiles.findIndex(f => f.name === item.name && f.size === item.size);
        if (existingIdx >= 0) {
          allFiles[existingIdx] = item;
        } else {
          allFiles.push(item);
        }
      }
      setUploadedFiles(allFiles);

      // Aggregate all transactions
      const allTxs = allFiles.flatMap(f => f.transactions || []);
      const seen = new Set();
      const uniqueTxs = [];
      for (const tx of allTxs) {
        const key = fingerprint(tx);
        if (!seen.has(key)) {
          seen.add(key);
          uniqueTxs.push(tx);
        }
      }
      uniqueTxs.sort((a, b) => (b.date || "").localeCompare(a.date || ""));

      // Aggregate headers
      const validHeaders = allFiles.filter(f => f.status === "success").map(f => f.header || {});
      const opening = validHeaders.find(h => h.openingBalance != null)?.openingBalance;
      const closing = validHeaders.slice().reverse().find(h => h.closingBalance != null)?.closingBalance;

      const combinedData = {
        header: {
          openingBalance: opening,
          closingBalance: closing,
          filesCount: allFiles.filter(f => f.status === "success").length,
        },
        transactions: uniqueTxs,
      };

      setParsedData(combinedData);
      setEditableRows(uniqueTxs.map(t => ({ ...t })));

      const combinedRaw = allFiles.filter(f => f.text).map(f => `/* === FILE: ${f.name} === */\n${f.text}`).join("\n\n");
      setRawText(combinedRaw);

      const successCount = newProcessed.filter(p => p.status === "success").length;
      const errorCount = newProcessed.filter(p => p.status === "error").length;

      if (successCount > 0) {
        if (validFiles.length === 1) {
          toast(`PDF loaded: ${validFiles[0].name} (${newProcessed[0].count} transactions)`, "success");
        } else {
          toast(`Loaded ${successCount} files (${uniqueTxs.length} total transactions)`, "success");
        }
      }
      if (errorCount > 0) {
        toast(`${errorCount} file(s) failed to parse`, "error");
      }
    } catch (err) {
      console.error("Batch parse error:", err);
      toast("Failed parsing files: " + String(err.message || err), "error");
    } finally {
      setLoadingFiles(false);
      setLoadingProgress({ current: 0, total: 0, fileName: "" });
    }
  };

  const removeFile = (fileId) => {
    const updated = uploadedFiles.filter(f => f.id !== fileId);
    setUploadedFiles(updated);

    const allTxs = updated.flatMap(f => f.transactions || []);
    const seen = new Set();
    const uniqueTxs = [];
    for (const tx of allTxs) {
      const key = fingerprint(tx);
      if (!seen.has(key)) {
        seen.add(key);
        uniqueTxs.push(tx);
      }
    }
    uniqueTxs.sort((a, b) => (b.date || "").localeCompare(a.date || ""));

    const combinedRaw = updated.filter(f => f.text).map(f => `/* === FILE: ${f.name} === */\n${f.text}`).join("\n\n");
    setRawText(combinedRaw);
    setEditableRows(uniqueTxs.map(t => ({ ...t })));
    setParsedData(updated.length ? {
      header: { filesCount: updated.length },
      transactions: uniqueTxs,
    } : null);
    toast("File removed", "info");
  };

  const clearAllFiles = () => {
    setUploadedFiles([]);
    setRawText("");
    setParsedData(null);
    setEditableRows([]);
    if (fileRef.current) fileRef.current.value = "";
    toast("All files cleared", "info");
  };

  const handleDrop = async (e) => {
    e.preventDefault();
    setDragging(false);
    const files = Array.from(e.dataTransfer.files || []);
    await processFileList(files);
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
      setUploadedFiles([]);
    } catch (err) {
      toast("Import failed: " + String(err.message || err), "error");
      console.error(err);
    }
  };

  if (stage === "done") return (
    <div style={{ textAlign: "center", padding: 60 }}>
      <div style={{ fontSize: 64, marginBottom: 16 }}>✅</div>
      <h2 style={{ color: "#22c55e", margin: "0 0 8px" }}>Import Complete!</h2>
      <p style={{ color: "#64748b" }}>All transactions saved.</p>
      <Btn onClick={() => { setStage("upload"); setUploadedFiles([]); setRawText(""); setParsedData(null); setEditableRows([]); }} style={{ marginTop: 16 }}>Import More</Btn>
    </div>
  );

  if (stage === "parsing") return (
    <div style={{ textAlign: "center", padding: 60 }}>
      <div style={{ fontSize: 48, marginBottom: 16 }}>⚙️</div>
      <p style={{ color: "#94a3b8" }}>Parsing statement transactions...</p>
    </div>
  );

  if (stage === "preview" && (parsedData || editableRows.length > 0)) {
    const totalIncome = editableRows.filter(t => t.type === "income").reduce((s, t) => s + t.amount, 0);
    const totalExpense = editableRows.filter(t => t.type === "expense").reduce((s, t) => s + t.amount, 0);
    const lowConf = editableRows.filter(t => t.confidence < 0.5).length;
    const filesList = uploadedFiles.filter(f => f.status === "success");

    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
        {/* Summary */}
        <div style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 16, padding: 20 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 16 }}>
            <h3 style={{ margin: 0, fontSize: 15, color: "#cbd5e1" }}>Import Summary</h3>
            {filesList.length > 0 && (
              <span style={{ fontSize: 12, color: "#a5b4fc", background: "rgba(99,102,241,0.15)", padding: "4px 10px", borderRadius: 99, border: "1px solid rgba(99,102,241,0.3)" }}>
                📁 {filesList.length} file{filesList.length > 1 ? "s" : ""}: {filesList.map(f => f.name).join(", ")}
              </span>
            )}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 12 }}>
            <StatCard label="Transactions" value={editableRows.length} icon="📋" color="#6366f1" />
            <StatCard label="Total Income" value={formatIDR(totalIncome)} icon="💰" color="#22c55e" />
            <StatCard label="Total Expense" value={formatIDR(totalExpense)} icon="💸" color="#ef4444" />
            <StatCard label="Low Confidence" value={lowConf} icon="⚠️" color="#f59e0b" sub="Need review" />
            {parsedData?.header?.openingBalance && <StatCard label="Opening Balance" value={formatIDR(parsedData.header.openingBalance)} icon="🏦" color="#94a3b8" />}
            {parsedData?.header?.closingBalance && <StatCard label="Closing Balance" value={formatIDR(parsedData.header.closingBalance)} icon="🏦" color="#94a3b8" />}
          </div>
        </div>

        {/* Editable preview */}
        <div style={{ background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 16, overflow: "hidden" }}>
          <div style={{ padding: "12px 16px", borderBottom: "1px solid rgba(255,255,255,0.06)", fontSize: 13, color: "#64748b", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span>Review and edit before importing. Yellow rows = low confidence.</span>
            <span style={{ fontSize: 12, color: "#94a3b8" }}>{editableRows.length} rows</span>
          </div>
          <div style={{ overflowX: "auto", maxHeight: "65vh" }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead style={{ background: "#0f172a", position: "sticky", top: 0, zIndex: 1 }}>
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
                    <tr key={row.id || i} style={{ background: isLow ? "rgba(245, 158, 11, 0.06)" : "transparent" }}>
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
                      <td style={{ padding: "8px 12px", maxWidth: 260 }}>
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

        <div style={{ display: "flex", gap: 12, justifyContent: "flex-end", flexWrap: "wrap" }}>
          <Btn variant="ghost" onClick={() => setStage("upload")}>← Back to Upload</Btn>
          <Btn variant="success" onClick={confirmImport}>✓ Import {editableRows.length} Transactions</Btn>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <div style={{ background: "rgba(99,102,241,0.1)", border: "1px solid rgba(99,102,241,0.3)", borderRadius: 12, padding: "14px 18px", fontSize: 14, color: "#a5b4fc" }}>
        💡 <strong>Multi-Statement Import:</strong> Upload one or multiple bank statement PDF/TXT files (e.g. statements from multiple months) at once, or copy-paste statement text directly.
      </div>

      {/* Drop zone */}
      <div
        onDragOver={e => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        onClick={() => !loadingFiles && fileRef.current?.click()}
        style={{
          border: `2px dashed ${dragging ? "#6366f1" : "rgba(255,255,255,0.15)"}`,
          borderRadius: 16, padding: isMobile ? "24px 14px" : "32px 24px", textAlign: "center", cursor: loadingFiles ? "wait" : "pointer",
          background: dragging ? "rgba(99,102,241,0.08)" : "rgba(255,255,255,0.02)",
          transition: "all 0.2s",
        }}>
        <div style={{ fontSize: 40, marginBottom: 12 }}>{loadingFiles ? "⏳" : "📄"}</div>
        <div style={{ color: "#94a3b8", fontSize: 14, fontWeight: 600 }}>
          {loadingFiles
            ? `Processing ${loadingProgress.current} of ${loadingProgress.total}: ${loadingProgress.fileName}...`
            : "Drop PDF(s) or TXT here (multiple files supported)"}
        </div>
        <div style={{ color: "#475569", fontSize: 12, marginTop: 4 }}>
          {loadingFiles ? "Extracting and parsing statement text..." : "Click or drop one or multiple PDF files (e.g. Jan, Feb, Mar statements)"}
        </div>
        <input
          ref={fileRef}
          type="file"
          accept=".pdf,.txt"
          multiple
          style={{ display: "none" }}
          onChange={async (e) => {
            const files = Array.from(e.target.files || []);
            await processFileList(files);
            e.target.value = "";
          }}
        />
      </div>

      {/* Uploaded files card list */}
      {uploadedFiles.length > 0 && (
        <div style={{ background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 14, padding: 16 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, flexWrap: "wrap", gap: 8 }}>
            <span style={{ fontSize: 13, fontWeight: 600, color: "#cbd5e1" }}>
              Uploaded Files ({uploadedFiles.length}) — {editableRows.length} total transactions found
            </span>
            <div style={{ display: "flex", gap: 8 }}>
              <Btn variant="ghost" onClick={(e) => { e.stopPropagation(); fileRef.current?.click(); }} style={{ padding: "6px 12px", fontSize: 12 }}>
                + Add More Files
              </Btn>
              <Btn variant="ghost" onClick={(e) => { e.stopPropagation(); clearAllFiles(); }} style={{ padding: "6px 12px", fontSize: 12, color: "#f87171" }}>
                🗑️ Clear All
              </Btn>
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: 10 }}>
            {uploadedFiles.map(f => (
              <div key={f.id} style={{
                background: f.status === "error" ? "rgba(239,68,68,0.08)" : "rgba(255,255,255,0.04)",
                border: `1px solid ${f.status === "error" ? "rgba(239,68,68,0.3)" : "rgba(255,255,255,0.08)"}`,
                borderRadius: 10, padding: "10px 12px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8,
              }}>
                <div style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  <div style={{ fontSize: 13, fontWeight: 600, color: "#e2e8f0", overflow: "hidden", textOverflow: "ellipsis" }} title={f.name}>
                    📄 {f.name}
                  </div>
                  <div style={{ fontSize: 11, color: f.status === "error" ? "#f87171" : "#94a3b8", marginTop: 2 }}>
                    {formatFileSize(f.size)} • {f.status === "error" ? "⚠️ Failed to parse" : `✓ ${f.count} transactions`}
                  </div>
                </div>
                <button
                  onClick={(e) => { e.stopPropagation(); removeFile(f.id); }}
                  style={{ background: "none", border: "none", color: "#64748b", cursor: "pointer", fontSize: 16, padding: "2px 6px" }}
                  title="Remove file"
                >
                  ✕
                </button>
              </div>
            ))}
          </div>

          {editableRows.length > 0 && (
            <div style={{ marginTop: 14, display: "flex", justifyContent: "flex-end" }}>
              <Btn variant="primary" onClick={() => setStage("preview")} style={{ padding: "8px 18px", fontSize: 13 }}>
                Review & Import ({editableRows.length} Transactions) →
              </Btn>
            </div>
          )}
        </div>
      )}

      <div style={{ position: "relative", display: "flex", alignItems: "center", gap: 12 }}>
        <div style={{ flex: 1, height: 1, background: "rgba(255,255,255,0.08)" }} />
        <span style={{ color: "#475569", fontSize: 13 }}>OR paste text</span>
        <div style={{ flex: 1, height: 1, background: "rgba(255,255,255,0.08)" }} />
      </div>

      <textarea
        value={rawText}
        onChange={e => setRawText(e.target.value)}
        placeholder={`Paste your bank statement text here...\n\nExample:\n01/01/2024  +8.500.000,00  9.000.000,00  GAJI BULANAN PT ANUGERAH\n02/01/2024  -150.000,00  8.850.000,00  Alfamart sembako\n03/01/2024  -75.000,00  8.775.000,00  INDOSAT IOH...`}
        rows={isDesktop ? 10 : 8}
        style={{
          background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.1)",
          borderRadius: 12, padding: 16, color: "#e2e8f0", fontSize: 13, fontFamily: "monospace",
          resize: "vertical", outline: "none", width: "100%", boxSizing: "border-box",
        }}
      />

      <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
        <Btn onClick={handleParse} style={{ alignSelf: isMobile ? "stretch" : "flex-start", justifyContent: "center" }}>
          {loadingFiles ? "Loading files..." : editableRows.length > 0 ? `⚙️ Parse & Review (${editableRows.length} Transactions)` : "⚙️ Parse Statement"}
        </Btn>
      </div>
    </div>
  );
}

// ============================================================
// CATEGORIES PAGE
// ============================================================
function CategoriesPage({ categories, onAdd, onEdit, toast }) {
  const vw = useViewport();
  const isMobile = vw < 640;
  const [showAdd, setShowAdd] = useState(false);
  const [showEdit, setShowEdit] = useState(false);
  const [editingCategoryId, setEditingCategoryId] = useState(null);
  const [form, setForm] = useState({ name: "", type: "expense", color: "#6366f1", icon: "📦" });

  const expCats = categories.filter(c => c.type === "expense");
  const incCats = categories.filter(c => c.type === "income");

  const openEdit = (cat) => {
    setEditingCategoryId(cat.id);
    setForm({ name: cat.name, type: cat.type, color: cat.color, icon: cat.icon });
    setShowEdit(true);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
        <h2 style={{ margin: 0, fontSize: 20, color: "#f1f5f9" }}>Categories</h2>
        <Btn onClick={() => setShowAdd(true)}>+ Add Category</Btn>
      </div>

      <CategorySection cats={expCats} title="Expense Categories" onEdit={openEdit} />
      <CategorySection cats={incCats} title="Income Categories" onEdit={openEdit} />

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
            <Btn onClick={() => {
              if (!form.name.trim()) return;
              onAdd(form);
              toast("Category added!", "success");
              setForm({ name: "", type: "expense", color: "#6366f1", icon: "📦" });
              setShowAdd(false);
            }}>Add</Btn>
          </div>
        </div>
      </Modal>

      <Modal open={showEdit} onClose={() => setShowEdit(false)} title="Edit Category" width={400}>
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
            <Btn variant="ghost" onClick={() => setShowEdit(false)}>Cancel</Btn>
            <Btn onClick={async () => {
              if (!editingCategoryId || !form.name.trim()) return;
              await onEdit(editingCategoryId, form);
              toast("Category updated!", "success");
              setShowEdit(false);
            }}>Save</Btn>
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
  let owner = "admin";
  try { owner = localStorage.getItem("fintrack_user") || "admin"; } catch { /* ignore storage errors */ }
  const store = useFinanceStore(owner);
  const { assumptions: financialAssumptions, setAssumptions: setFinancialAssumptions } = useFinancialAssumptions();
  const [dateFilter, setDateFilter] = useState({ mode: "month", from: "", to: "" });
  const [calculationMode, setCalculationMode] = useState("baseline");
  const [fireStrategy, setFireStrategy] = useState("standard");
  const [portfolioProfile, setPortfolioProfile] = useState(() => {
    try {
      return localStorage.getItem("fintrack_portfolio_profile_v1") || "hybrid_defi";
    } catch {
      return "hybrid_defi";
    }
  });

  const handleSetPortfolioProfile = (p) => {
    setPortfolioProfile(p);
    try {
      localStorage.setItem("fintrack_portfolio_profile_v1", p);
    } catch {}
  };

  const [userBudget, setUserBudgetState] = useState(() => {
    try {
      const stored = localStorage.getItem("fintrack_user_budget_v2");
      if (stored) {
        const parsed = JSON.parse(stored);
        return normalizeUserBudget(parsed);
      }
    } catch {}
    return USER_BASELINE_BUDGET;
  });

  const handleSetUserBudget = (newBudget) => {
    const norm = normalizeUserBudget(newBudget);
    setUserBudgetState(norm);
    try {
      localStorage.setItem("fintrack_user_budget_v2", JSON.stringify(norm));
    } catch {}
  };

  const handleResetUserBudget = () => {
    setUserBudgetState(USER_BASELINE_BUDGET);
    try {
      localStorage.removeItem("fintrack_user_budget_v2");
    } catch {}
  };

  const [initialTxCategory, setInitialTxCategory] = useState("all");

  const filteredTransactions = useMemo(() => getFilteredTransactions(store.transactions, dateFilter, store.categories), [
    store.transactions,
    store.categories,
    dateFilter.mode,
    dateFilter.from,
    dateFilter.to,
  ]);
  const analytics = useMemo(
    () => buildDashboardAnalytics(filteredTransactions, {
      ...financialAssumptions,
      activeRange: dateFilter.mode,
      calculationMode,
      fireStrategy,
      portfolioProfile,
      customBudget: userBudget,
    }),
    [filteredTransactions, financialAssumptions, dateFilter.mode, calculationMode, fireStrategy, portfolioProfile, userBudget],
  );
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    console.debug("[ff-debug]", {
      activeRange: dateFilter.mode,
      filteredTransactions: filteredTransactions.length,
      minDate: analytics.minDate,
      maxDate: analytics.maxDate,
      observedDays: analytics.observedDays,
      activeMonths: analytics.activeMonths,
      calendarMonths: analytics.calendarMonths,
    });
  }, [
    dateFilter.mode,
    filteredTransactions.length,
    analytics.minDate,
    analytics.maxDate,
    analytics.observedDays,
    analytics.activeMonths,
    analytics.calendarMonths,
  ]);
  const { toasts, show: toast } = useToast();
  const [page, setPage] = useState("dashboard");

  const NAV = [
    { id: "dashboard", label: "Dashboard", icon: "◉" },
    { id: "transactions", label: "Transactions", icon: "⇌" },
    { id: "import", label: "Import", icon: "↥" },
    { id: "categories", label: "Categories", icon: "◈" },
  ];

  return (
    <div style={{ height: "100%", position: "relative", display: "flex", flexDirection: "column", width: "100%", overflow: "hidden" }}>
      <a href="#main-content" className="skip-to-content">Skip to content</a>
      <style>{`
        @keyframes navGlow { 0%,100%{box-shadow:0 0 0 0 rgba(124,156,255,0)} 50%{box-shadow:0 0 24px -6px rgba(124,156,255,0.55)} }
      `}</style>

      <header style={{
        position: "sticky", top: 0, zIndex: 100,
        borderBottom: "1px solid rgba(255,255,255,0.08)",
        background: "rgba(5,7,13,0.85)",
        backdropFilter: "blur(18px)",
        WebkitBackdropFilter: "blur(18px)",
      }}>
        <div style={{
          maxWidth: 1480,
          margin: "0 auto",
          width: "100%", padding: isMobile
            ? "10px 14px"
            : "12px clamp(16px, 2.4vw, 32px)",
          display: "flex", alignItems: "center", justifyContent: "space-between",
          minHeight: isMobile ? 48 : 64, gap: 16,
          flexDirection: "row",
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, width: isMobile ? "100%" : "auto", justifyContent: isMobile ? "space-between" : "flex-start" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <div style={{
                width: 34, height: 34, borderRadius: 10,
                background: "linear-gradient(135deg, #6366f1, #a855f7)",
                display: "flex", alignItems: "center", justifyContent: "center",
                fontSize: 15, fontWeight: 700, color: "#fff",
                boxShadow: "0 0 22px rgba(99,102,241,.55)"
              }}>
                ₣
              </div>
              <div style={{ display: "flex", alignItems: "baseline", gap: 7 }}>
                <span style={{ fontSize: 17, fontWeight: 700, letterSpacing: "-0.02em", color: "#f8fafc" }}>FinTrack</span>
                <span style={{
                  fontFamily: "'JetBrains Mono', monospace",
                  fontSize: 10, fontWeight: 700, color: "#a5b4fc",
                  background: "rgba(99,102,241,.14)", border: "1px solid rgba(99,102,241,.32)",
                  borderRadius: 6, padding: "2px 6px"
                }}>/ID</span>
              </div>
            </div>
            {/* Mobile: show stats + logout inline with branding */}
            {isMobile && (
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <div style={{
                  display: "flex", alignItems: "center", gap: 6,
                  padding: "4px 9px", borderRadius: 9,
                  border: "1px solid rgba(34,197,94,.25)",
                  background: "rgba(34,197,94,.08)",
                }}>
                  <span style={{
                    width: 6, height: 6, borderRadius: "50%", background: "#22c55e",
                    boxShadow: "0 0 8px #22c55e", animation: "dcPulse 2.4s ease-in-out infinite"
                  }} />
                  <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 11.5, color: "#86efac", fontWeight: 600 }}>
                    {filteredTransactions.length} txs
                  </span>
                </div>
                <button onClick={onLogout} style={{
                  background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.09)",
                  color: "#94a3b8", borderRadius: 8, padding: "5px 10px",
                  fontSize: 11.5, cursor: "pointer", fontFamily: "inherit",
                }}>Keluar</button>
              </div>
            )}
          </div>

          {/* Desktop nav — hidden on mobile (bottom nav takes over) */}
          {!isMobile && (
            <nav role="tablist" aria-label="Navigasi utama" style={{
              display: "flex", gap: 6, padding: 4,
              borderRadius: 12, border: "1px solid rgba(255,255,255,0.07)",
              background: "rgba(255,255,255,0.03)"
            }}>
              {NAV.map(n => {
                const active = page === n.id;
                return (
                  <button
                    key={n.id}
                    role="tab"
                    aria-selected={active}
                    aria-controls={`panel-${n.id}`}
                    onClick={() => setPage(n.id)}
                    style={{
                      display: "flex", alignItems: "center", gap: 7,
                      padding: "8px 14px", borderRadius: 9,
                      border: `1px solid ${active ? "rgba(99,102,241,0.4)" : "transparent"}`,
                      background: active
                        ? "linear-gradient(135deg, rgba(99,102,241,0.24), rgba(168,85,247,0.18))"
                        : "transparent",
                      color: active ? "#f1f5f9" : "#94a3b8",
                      fontSize: 13, fontWeight: 600, cursor: "pointer",
                      transition: "all .18s ease",
                      boxShadow: active ? "0 8px 24px -8px rgba(99,102,241,0.6)" : "none",
                      minWidth: 0,
                    }}
                  >
                    <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 13, opacity: active ? 1 : 0.8 }}>{n.icon}</span>
                    <span>{n.label}</span>
                  </button>
                );
              })}
            </nav>
          )}

          {/* Desktop stats + logout */}
          {!isMobile && (
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <div style={{
                display: "flex", alignItems: "center", gap: 7,
                padding: "7px 11px", borderRadius: 9,
                border: "1px solid rgba(34,197,94,.25)",
                background: "rgba(34,197,94,.08)",
              }}>
                <span style={{
                  width: 6, height: 6, borderRadius: "50%", background: "#22c55e",
                  boxShadow: "0 0 8px #22c55e", animation: "dcPulse 2.4s ease-in-out infinite"
                }} />
                <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 12, fontWeight: 600, color: "#86efac", fontVariantNumeric: "tabular-nums" }}>
                  {filteredTransactions.length} txs
                </span>
              </div>

              <button
                onClick={onLogout}
                aria-label="Akun & Keluar"
                style={{
                  display: "flex", alignItems: "center", gap: 8,
                  padding: "5px 11px 5px 5px", borderRadius: 9,
                  border: "1px solid rgba(255,255,255,0.09)", background: "rgba(255,255,255,0.03)",
                  color: "#94a3b8", fontSize: 12.5, fontWeight: 500, cursor: "pointer",
                  transition: "all .18s"
                }}
                onMouseEnter={e => { e.currentTarget.style.color = "#fda4af"; e.currentTarget.style.borderColor = "rgba(244,63,94,.35)"; }}
                onMouseLeave={e => { e.currentTarget.style.color = "#94a3b8"; e.currentTarget.style.borderColor = "rgba(255,255,255,0.09)"; }}
              >
                <span style={{
                  width: 24, height: 24, borderRadius: 7,
                  background: "linear-gradient(135deg, #334155, #1e293b)",
                  border: "1px solid rgba(255,255,255,0.1)",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  fontSize: 11, fontWeight: 700, color: "#e2e8f0"
                }}>RA</span>
                <span>Keluar</span>
              </button>
            </div>
          )}
        </div>
      </header>

      <main id="main-content" role="tabpanel" style={{
        width: "100%", flex: 1,
        overflowY: "auto", overflowX: "hidden",
        paddingBottom: isMobile ? 80 : undefined,
      }}>
        <div style={{ width: "100%", padding: "clamp(16px, 2.4vw, 28px)" }}>
          {page === "dashboard" && (
            <DashboardPage
              categories={store.categories}
              analytics={analytics}
              dateFilter={dateFilter}
              setDateFilter={setDateFilter}
              financialAssumptions={financialAssumptions}
              setFinancialAssumptions={setFinancialAssumptions}
              calculationMode={calculationMode}
              setCalculationMode={setCalculationMode}
              fireStrategy={fireStrategy}
              setFireStrategy={setFireStrategy}
              portfolioProfile={portfolioProfile}
              setPortfolioProfile={handleSetPortfolioProfile}
              userBudget={userBudget}
              setUserBudget={handleSetUserBudget}
              onResetBudget={handleResetUserBudget}
              onNavigate={(newPage, opts) => {
                if (opts?.category) setInitialTxCategory(opts.category);
                setPage(newPage);
              }}
            />
          )}
          {page === "transactions" && (
            <TransactionsPage
              transactions={store.transactions} categories={store.categories}
              onAdd={store.addTransaction} onEdit={store.updateTransaction}
              onDelete={store.deleteTransaction} onBulkDelete={store.bulkDelete}
              initialCategory={initialTxCategory}
              toast={toast}
            />
          )}
          {page === "import" && (
            <ImportPage categories={store.categories} onImport={store.importTransactions} toast={toast} />
          )}
          {page === "categories" && (
            <CategoriesPage
              categories={store.categories}
              onAdd={store.addCategory}
              onEdit={store.updateCategory}
              toast={toast}
            />
          )}
        </div>
      </main>

      {/* Footer — hidden on mobile (bottom nav replaces it) */}
      {!isMobile && (
        <footer style={{
          borderTop: "1px solid var(--border)",
          padding: "12px clamp(14px, 2.4vw, 32px)",
          display: "flex", justifyContent: "space-between", alignItems: "center",
          flexWrap: "wrap", gap: 8,
          fontSize: 11, color: "var(--text-mute)",
        }}>
          <span>FinTrack/ID · v2026</span>
          <span>{store.transactions.length} transactions · Supabase synced</span>
        </footer>
      )}

      {/* Bottom nav — mobile only */}
      {isMobile && (
        <nav
          role="tablist"
          aria-label="Main navigation"
          className="bottom-nav"
          style={{
            position: "fixed", bottom: 0, left: 0, right: 0, zIndex: 200,
            display: "grid", gridTemplateColumns: "repeat(4, 1fr)",
            background: "linear-gradient(180deg, rgba(10,15,26,0.92), rgba(5,7,13,0.98))",
            backdropFilter: "blur(20px) saturate(150%)",
            WebkitBackdropFilter: "blur(20px) saturate(150%)",
            borderTop: "1px solid var(--border)",
            paddingBottom: "env(safe-area-inset-bottom, 0)",
            transform: "translateZ(0)",
          }}
        >
          {NAV.map(n => {
            const active = page === n.id;
            return (
              <button
                key={n.id}
                role="tab"
                aria-selected={active}
                aria-controls={`panel-${n.id}`}
                className={`bottom-nav-btn ${active ? "bottom-nav-active" : ""}`}
                onClick={() => setPage(n.id)}
                style={{
                  display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
                  gap: 2, padding: "8px 4px", minHeight: 56,
                  background: "transparent", border: "none",
                  color: active ? "#a5b4fc" : "var(--text-mute)",
                  fontSize: 10, fontWeight: active ? 700 : 500, cursor: "pointer",
                  fontFamily: "inherit", position: "relative",
                  transition: "color .15s ease",
                }}
              >
                {active && (
                  <span style={{
                    position: "absolute", top: 0, left: "50%", transform: "translateX(-50%)",
                    width: 24, height: 2.5, borderRadius: 99,
                    background: "linear-gradient(90deg, #7c9cff, #a78bfa)",
                    boxShadow: "0 0 8px rgba(124,156,255,0.5)",
                  }} />
                )}
                <span style={{ fontSize: 20, lineHeight: 1 }}>{n.icon}</span>
                <span>{n.label}</span>
              </button>
            );
          })}
        </nav>
      )}

      <ToastContainer toasts={toasts} />
    </div>
  );
}
