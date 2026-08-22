import type { Transaction } from "../types/finance";

export type ParserConfidence = "high" | "medium" | "low" | "unknown";

export type EnrichmentResult = {
  merchant: string | null;
  merchantNormalized: string | null;
  paymentMethod: string | null;
  paymentChannel: string | null;
  institution: string | null;
  counterparty: string | null;
  parserConfidence: ParserConfidence;
  parserEvidence: string[];
  parserVersion: string;
  merchantSource: "user" | "parser" | "import" | "unknown";
  paymentMethodSource: "user" | "parser" | "import" | "unknown";
  categoryId: string | null;
  categoryName: string | null;
  categoryType: "income" | "expense" | null;
  categorySource: "user" | "parser" | "import" | "unknown";
  categoryConfidence: ParserConfidence;
  categoryEvidence: string[];
};

const VERSION = "tx-parser-v1";
export const PAYMENT_METHODS = [
  { label: "Cash", value: "cash" },
  { label: "Transfer", value: "bank_transfer" },
  { label: "QRIS", value: "qris" },
  { label: "Debit Card", value: "debit_card" },
  { label: "Credit Card", value: "credit_card" },
  { label: "GoPay", value: "gopay" },
  { label: "OVO", value: "ovo" },
] as const;
export type PaymentMethodValue = (typeof PAYMENT_METHODS)[number]["value"] | "unknown";
type CategoryLike = { id: string; name: string; type: "income" | "expense" };
type CategoryInferResult = {
  categoryId: string | null;
  categoryName: string | null;
  categoryType: "income" | "expense" | null;
  categorySource: "user" | "parser" | "import" | "unknown";
  categoryConfidence: ParserConfidence;
  categoryEvidence: string[];
};
const PAYMENT_CANONICAL_MAP: Record<string, PaymentMethodValue> = {
  cash: "cash",
  transfer: "bank_transfer",
  bank_transfer: "bank_transfer",
  qris: "qris",
  debit_card: "debit_card",
  credit_card: "credit_card",
  gopay: "gopay",
  ovo: "ovo",
  // Extended Indonesian payment methods (from DB enrichment)
  marketplace: "marketplace" as any,
  atm_withdrawal: "atm_withdrawal" as any,
  cash_deposit: "cash_deposit" as any,
  va_transfer: "va_transfer" as any,
  auto_debit: "auto_debit" as any,
  e_wallet: "e_wallet" as any,
  e_money: "e_money" as any,
  online_banking: "online_banking" as any,
};

function canonicalizePaymentMethod(value: unknown): PaymentMethodValue | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const key = value.trim().toLowerCase().replace(/\s+/g, "_");
  return PAYMENT_CANONICAL_MAP[key] ?? null;
}

const MERCHANT_ALIASES: Array<{ canonical: string; aliases: string[] }> = [
  { canonical: "Tokopedia", aliases: ["TOKOPEDIA", "TOKPED", "TOKOPEDIA VA"] },
  { canonical: "Shopee", aliases: ["SHOPEE", "SPAY", "SHOPEEPAY"] },
  { canonical: "Gojek", aliases: ["GOJEK", "GOFOOD"] },
  { canonical: "GoPay", aliases: ["GOPAY"] },
  { canonical: "Grab", aliases: ["GRAB", "GRABFOOD"] },
  { canonical: "Indomaret", aliases: ["INDOMARET", "INDOMRT"] },
  { canonical: "Alfamart", aliases: ["ALFAMART", "ALFA"] },
  { canonical: "PLN", aliases: ["PLN", "PLN MOBILE"] },
  { canonical: "Telkomsel", aliases: ["TELKOMSEL", "TSEL"] },
  { canonical: "Netflix", aliases: ["NETFLIX", "NETFLIX.COM"] },
  { canonical: "Apple", aliases: ["APPLE", "APPLE.COM/BILL"] },
  { canonical: "Google", aliases: ["GOOGLE", "GOOGLEPAY"] },
  { canonical: "Spotify", aliases: ["SPOTIFY"] },
];

const CHANNEL_PATTERNS: Array<{ channel: string; pattern: RegExp; priority: number }> = [
  { channel: "BCA", pattern: /\bBCA\b/i, priority: 3 },
  { channel: "BRI", pattern: /\bBRI\b/i, priority: 3 },
  { channel: "Mandiri", pattern: /\bMANDIRI\b/i, priority: 3 },
  { channel: "BNI", pattern: /\bBNI\b/i, priority: 3 },
  { channel: "GoPay", pattern: /\bGOPAY\b/i, priority: 4 },
  { channel: "OVO", pattern: /\bOVO\b/i, priority: 4 },
  { channel: "DANA", pattern: /\bDANA\b/i, priority: 4 },
  { channel: "ShopeePay", pattern: /\bSHOPEEPAY|SPAY\b/i, priority: 4 },
  { channel: "LinkAja", pattern: /\bLINKAJA\b/i, priority: 4 },
  { channel: "QRIS", pattern: /\bQRIS\b/i, priority: 1 },
  { channel: "Visa", pattern: /\bVISA\b/i, priority: 2 },
  { channel: "Mastercard", pattern: /\bMASTERCARD\b/i, priority: 2 },
];

function normalizeDesc(input: string): string {
  return input
    .toUpperCase()
    .replace(/[^\w\s./-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function detectMerchant(normalized: string): { merchant: string | null; evidence: string | null } {
  for (const entry of MERCHANT_ALIASES) {
    if (entry.aliases.some((alias) => normalized.includes(alias))) {
      return { merchant: entry.canonical, evidence: `merchant:${entry.canonical}` };
    }
  }
  return { merchant: null, evidence: null };
}

export function inferPaymentMethod(description: string): {
  value: PaymentMethodValue;
  confidence: ParserConfidence;
  evidence: string[];
  note?: string;
} {
  const normalized = normalizeDesc(description);
  const rules: Array<{ value: PaymentMethodValue; pattern: RegExp; evidence: string; note?: string }> = [
    { value: "qris", pattern: /\b(QRIS|PEMBAYARAN\s+QR|QR\s+KE)\b/i, evidence: "payment:qris" },
    { value: "debit_card", pattern: /\b(TRANSAKSI\s+DI\s+EDC|EDC\b|KARTU\s+DEBIT|DB\s*CRD)\b/i, evidence: "payment:debit_card" },
    { value: "credit_card", pattern: /\b(CREDIT\s+CARD|KARTU\s+KREDIT|CR\s*CRD|CC\b|VISA|MASTERCARD)\b/i, evidence: "payment:credit_card" },
    { value: "gopay", pattern: /\b(GOPAY|GO\s*PAY)\b/i, evidence: "payment:gopay" },
    { value: "ovo", pattern: /\bOVO\b/i, evidence: "payment:ovo" },
    { value: "unknown", pattern: /\b(DANA|SHOPEEPAY|SPAY)\b/i, evidence: "payment:unsupported_wallet", note: "unsupported wallet enum" },
    { value: "bank_transfer", pattern: /\b(TRANSFER\s+BI[-\s]*FAST|BI[-\s]*FAST|TRANSFER\s+DARI|TRANSFER\s+FROM|TRANSFER\s+KE|TRANSFER\s+ANTAR|TRF|SKN|RTGS|ANTAR\s+MANDIRI|VA|VIRTUAL\s+ACCOUNT)\b/i, evidence: "payment:bank_transfer" },
    { value: "cash", pattern: /\b(CASH|TUNAI)\b/i, evidence: "payment:cash" },
  ];
  for (const r of rules) {
    if (r.pattern.test(normalized)) {
      return { value: r.value, confidence: "high", evidence: [r.evidence], note: r.note };
    }
  }
  return { value: "unknown", confidence: "unknown", evidence: [] };
}

function detectChannel(normalized: string): string | null {
  let best: { channel: string; index: number; priority: number } | null = null;
  CHANNEL_PATTERNS.forEach((r) => {
    const m = normalized.match(r.pattern);
    if (!m || typeof m.index !== "number") return;
    if (!best) {
      best = { channel: r.channel, index: m.index, priority: r.priority };
      return;
    }
    if (r.priority > best.priority || (r.priority === best.priority && m.index < best.index)) {
      best = { channel: r.channel, index: m.index, priority: r.priority };
    }
  });
  return best ? best.channel : "unknown";
}

function extractCounterparty(normalized: string): string | null {
  const match = normalized.match(/\b(?:TRANSFER FROM|TRF FROM|TRANSFER KE|TRF KE|KE|FROM)\s+([A-Z0-9 .&/-]{3,})/i);
  if (!match) return null;
  return match[1].replace(/\s+/g, " ").trim();
}

function buildCategoryLookup(categories: CategoryLike[]) {
  const byName = new Map<string, CategoryLike>();
  categories.forEach((c) => byName.set(c.name.toLowerCase(), c));
  const resolve = (name: string, type: "income" | "expense"): CategoryLike | null => {
    const hit = byName.get(name.toLowerCase());
    if (!hit || hit.type !== type) return null;
    return hit;
  };
  return { resolve };
}

function testAny(text: string, patterns: RegExp[]): RegExp | null {
  for (const p of patterns) {
    if (p.test(text)) return p;
  }
  return null;
}

function inferExpenseCategory(text: string, paymentMethod: PaymentMethodValue): { target: string; confidence: ParserConfidence; evidence: string[] } {
  const bills = [/\b(PLN|PDAM|PAM|TELKOM|INDIHOME|BIZNET|FIRST\s+MEDIA|MYREPUBLIC|ICONNET|BPJS|PAJAK|PBB|LISTRIK|AIR|INTERNET|PULSA|PAKET\s*DATA|TELKOMSEL|XL\b|INDOSAT|TRI\b|SMARTFREN|IOH|INDOSAT\s+GSM|AXIS)\b/i];
  const housing = [/\b(KOS|KOST|KONTRAKAN|SEWA|RENT|APARTEMEN|IPL|MAINTENANCE\s*FEE|LAUNDRY|WASH|CUCI)\b/i];
  const subscriptions = [/\b(APPLE\.COM\/BILL|GOOGLE\s*PLAY|NETFLIX|SPOTIFY|ICLOUD|CANVA|CHATGPT|OPENAI|GITHUB|ADOBE|MICROSOFT|DROPBOX|NOTION|RECURRING|SUBSCRIPTION|LANGGANAN|YOUTUBE\s+PREMIUM|DISNEY|PRIME\s+VIDEO|VIDIO|WETV|IQIYI|VIU)\b/i];
  const entertainment = [/\b(XXI|CINEMA\s*XXI|21\s*CINEPLEX|CGV|CINEPOLIS|BIOSKOP|STEAM|PLAYSTATION|XBOX|NINTENDO|KARAOKE|TIMEZONE|GAME)\b/i];
  const food = [/\b(ALFAMART|INDOMARET|IDM|ALFAMIDI|SUPERINDO|HYPERMART|TRANSMART|FARMERS?\s+MARKET|RANCH\s+MARKET|TIPTOP|YOGYA|FOODHALL|KOPI\s+KENANGAN|FORE\b|JANJI\s+JIWA|STARBUCKS|KFC|MCD|MCDONALD|BURGER\s+KING|HOKBEN|YOSHINOYA|SOLARIA|BAKMI\s+GM|RICHEESE|CHATIME|MIXUE|GOFOOD|GRABFOOD|SHOPEEFOOD|RESTORAN|CAFE|WARUNG|RUMAH\s+MAKAN|TOKO\s+SEMBAKO|MARTABAK|NASI|COFFEE|WARTEG)\b/i];
  const shopping = [/\b(SHOPEE|TOKOPEDIA|LAZADA|BLIBLI|ZALORA|TIKTOK\s*SHOP|BUKALAPAK|MATAHARI|UNIQLO|H&M|ERIGO|SOCIOLLA|WATSONS|GUARDIAN|TOKO|STORE|MARKETPLACE|ITEMKU)\b/i];
  const ewallet = [/\b(GOPAY|OVO|DANA|LINKAJA|SHOPEEPAY|SPAY|ISAKU|TOPUP|TOP\s+UP|DOKU|IPAYMU)\b/i];
  const transport = [/\b(GORIDE|GOCAR|GRABBIKE|GRABCAR|GOJEK(?!.*GOFOOD)|BLUEBIRD|MAXIM|INDRIVE|MRT|KRL|COMMUTER|TRANSJAKARTA|TOL|E-?TOLL|PARKING|PARKIR|PERTAMINA|SHELL|BP\s*AKR|SPBU|MYPERTAMINA|TRAVELOKA|TIKET\.COM|KAI)\b/i];
  const health = [/\b(APOTEK|KIMIA\s+FARMA|K24|HALODOC|ALODOKTER|KLINIK|RUMAH\s+SAKIT|RS\b|LAB|PRODIA|SILOAM|HERMINA|BPJS\s+KESEHATAN|DOKTER|OBAT|PUSKESMAS)\b/i];
  const education = [/\b(SEKOLAH|KAMPUS|UNIVERSITAS|COURSE|KURSUS|UDEMY|COURSERA|DICODING|RUANGGURU|ZENIUS|SKILL\s+ACADEMY|BOOTCAMP|TUITION|SPP|KULIAH|BUKU|GRAMEDIA)\b/i];
  const bankFees = [/\b(BIAYA\s+ADMIN|BIAYA\s+TRANSAKSI|ADMIN\s+BANK|TRANSFER\s+FEE|FEE|CHARGE|PAJAK\s+BUNGA|MATERAI|METERAI|TAX|BIAYA\s+LAYANAN|BIAYA\s+BI\s*FAST)\b/i];
  const cashWithdrawal = [/\b(TARIK\s+TUNAI|CASH\s+WITHDRAWAL|ATM\s+WITHDRAWAL|PENARIKAN\s+TUNAI)\b/i];
  const transferOut = [/\b(TRANSFER\s+KE|BI\s*FAST\s+KE|TRF\s+KE|TRANSFER\s+ANTAR|OUTGOING\s+TRANSFER|KIRIM\s+DANA)\b/i];

  const isQrisOrEdc = paymentMethod === "qris" || paymentMethod === "debit_card";

  if (!isQrisOrEdc) {
    const mFee = testAny(text, bankFees);
    if (mFee) return { target: "Bank Fees", confidence: "high", evidence: [`rule:bank-fees:${mFee.source}`] };
  }

  const mSubs = testAny(text, subscriptions);
  if (mSubs) return { target: "Subscriptions", confidence: "high", evidence: [`rule:subscriptions:${mSubs.source}`] };
  const mEnt = testAny(text, entertainment);
  if (mEnt) return { target: "Entertainment", confidence: "high", evidence: [`rule:entertainment:${mEnt.source}`] };
  const mBill = testAny(text, bills);
  if (mBill) return { target: "Bills & Utilities", confidence: "high", evidence: [`rule:bills:${mBill.source}`] };
  const mHousing = testAny(text, housing);
  if (mHousing) return { target: "Housing & Rent", confidence: "high", evidence: [`rule:housing:${mHousing.source}`] };
  const mCash = testAny(text, cashWithdrawal);
  if (mCash) return { target: "Cash Withdrawal", confidence: "high", evidence: [`rule:cash-withdrawal:${mCash.source}`] };
  const mTransport = testAny(text, transport);
  if (mTransport) return { target: "Transport", confidence: "high", evidence: [`rule:transport:${mTransport.source}`] };
  const mHealth = testAny(text, health);
  if (mHealth) return { target: "Health", confidence: "high", evidence: [`rule:health:${mHealth.source}`] };
  const mEdu = testAny(text, education);
  if (mEdu) return { target: "Education", confidence: "high", evidence: [`rule:education:${mEdu.source}`] };
  const mEwallet = testAny(text, ewallet);
  if (mEwallet) return { target: "E-Wallet Topup", confidence: "high", evidence: [`rule:ewallet:${mEwallet.source}`] };
  const mFood = testAny(text, food);
  if (mFood) return { target: "Food & Groceries", confidence: "high", evidence: [`rule:food:${mFood.source}`] };
  const mShop = testAny(text, shopping);
  if (mShop) return { target: "Shopping", confidence: "high", evidence: [`rule:shopping:${mShop.source}`] };
  if (!isQrisOrEdc) {
    const mTransfer = testAny(text, transferOut);
    if (mTransfer || paymentMethod === "bank_transfer") {
      return { target: "Transfer Out", confidence: mTransfer ? "high" : "medium", evidence: ["rule:transfer-out"] };
    }
  }

  if (paymentMethod === "debit_card") return { target: "Debit Transactions", confidence: "low", evidence: ["rule:debit-fallback"] };
  return { target: "Other", confidence: "unknown", evidence: ["rule:expense-fallback"] };
}

function inferIncomeCategory(text: string): { target: string; confidence: ParserConfidence; evidence: string[] } {
  const salary = [/\b(GAJI|PAYROLL|SALARY|UPAH|HONOR|HRD)\b/i];
  const bonus = [/\b(BONUS|THR|INSENTIF|TUNJANGAN|REWARD\s+KERJA|DIVIDEN|BUNGA|INTEREST)\b/i];
  const cashback = [/\b(CASHBACK|REWARDS?|PROMO\s+CASHBACK|SHOPBACK|DISKON)\b/i];
  const refund = [/\b(REFUND|REVERSAL|PENGEMBALIAN|KOREKSI|CHARGEBACK)\b/i];
  const sales = [/\b(PENJUALAN|SALES|INVOICE\s+PAID|PEMBAYARAN\s+CUSTOMER|MARKETPLACE\s+PAYOUT|SETTLEMENT|TOKOPEDIA\s+WITHDRAWAL)\b/i];
  const transferIn = [/\b(TRANSFER\s+DARI|BI\s*FAST\s+DARI|TRF\s+DARI|INCOMING\s+TRANSFER|DARI\s+BANK|TRANSFER\s+ANTAR|TERIMA\s+DANA)\b/i];
  const mSalary = testAny(text, salary);
  if (mSalary) return { target: "Salary", confidence: "high", evidence: [`rule:salary:${mSalary.source}`] };
  const mBonus = testAny(text, bonus);
  if (mBonus) return { target: "Bonus", confidence: "high", evidence: [`rule:bonus:${mBonus.source}`] };
  const mCashback = testAny(text, cashback);
  if (mCashback) return { target: "Cashback", confidence: "high", evidence: [`rule:cashback:${mCashback.source}`] };
  const mRefund = testAny(text, refund);
  if (mRefund) return { target: "Refund", confidence: "high", evidence: [`rule:refund:${mRefund.source}`] };
  const mSales = testAny(text, sales);
  if (mSales) return { target: "Sales", confidence: "high", evidence: [`rule:sales:${mSales.source}`] };
  const mTransfer = testAny(text, transferIn);
  if (mTransfer) return { target: "Transfer In", confidence: "high", evidence: [`rule:transfer-in:${mTransfer.source}`] };
  return { target: "Other Income", confidence: "unknown", evidence: ["rule:income-fallback"] };
}

export function inferCategory(
  tx: Partial<Transaction>,
  categories: CategoryLike[] = [],
  parsed: Partial<EnrichmentResult> = {},
): CategoryInferResult {
  const type = tx.type === "income" || tx.type === "expense" ? tx.type : null;
  if (!type) {
    return { categoryId: null, categoryName: null, categoryType: null, categorySource: "unknown", categoryConfidence: "unknown", categoryEvidence: [] };
  }
  const existingSource = ((tx as any).categorySource as string | undefined) ?? "unknown";
  if (existingSource === "user" || existingSource === "import") {
    return {
      categoryId: typeof tx.category === "string" ? tx.category : null,
      categoryName: null,
      categoryType: type,
      categorySource: existingSource,
      categoryConfidence: ((tx as any).categoryConfidence as ParserConfidence) ?? "unknown",
      categoryEvidence: Array.isArray((tx as any).categoryEvidence) ? (tx as any).categoryEvidence : [],
    };
  }
  const text = normalizeDesc([tx.description, tx.merchant, parsed.paymentMethod, parsed.paymentChannel, tx.rawRemarks].filter(Boolean).join(" "));
  const resolver = buildCategoryLookup(categories);
  const inferred = type === "expense"
    ? inferExpenseCategory(text, (parsed.paymentMethod as PaymentMethodValue) ?? "unknown")
    : inferIncomeCategory(text);
  const resolved = resolver.resolve(inferred.target, type);
  if (!resolved) {
    const fallbackName = type === "expense" ? "Other" : "Other Income";
    const fallback = resolver.resolve(fallbackName, type);
    return {
      categoryId: fallback?.id ?? null,
      categoryName: fallback?.name ?? fallbackName,
      categoryType: type,
      categorySource: "unknown",
      categoryConfidence: "unknown",
      categoryEvidence: [...inferred.evidence, "rule:fallback-no-category-match"],
    };
  }
  return {
    categoryId: resolved.id,
    categoryName: resolved.name,
    categoryType: resolved.type,
    categorySource: "parser",
    categoryConfidence: inferred.confidence,
    categoryEvidence: inferred.evidence,
  };
}

export function parseTransactionDescription(description: string): EnrichmentResult {
  const normalized = normalizeDesc(description || "");
  if (!normalized) {
    return {
      merchant: null,
      merchantNormalized: null,
      paymentMethod: "unknown",
      paymentChannel: "unknown",
      institution: null,
      counterparty: null,
      parserConfidence: "unknown",
      parserEvidence: [],
      parserVersion: VERSION,
      merchantSource: "unknown",
      paymentMethodSource: "unknown",
      categoryId: null,
      categoryName: null,
      categoryType: null,
      categorySource: "unknown",
      categoryConfidence: "unknown",
      categoryEvidence: [],
    };
  }

  const evidence: string[] = [];
  const merchantDetected = detectMerchant(normalized);
  const methodDetected = inferPaymentMethod(normalized);
  const channelDetected = detectChannel(normalized);
  const counterparty = extractCounterparty(normalized);

  if (merchantDetected.evidence) evidence.push(merchantDetected.evidence);
  if (methodDetected.evidence?.length) evidence.push(...methodDetected.evidence);
  if (methodDetected.note) evidence.push(`note:${methodDetected.note}`);
  if (channelDetected && channelDetected !== "unknown") evidence.push(`channel:${channelDetected}`);
  if (counterparty) evidence.push("counterparty:transfer");

  let parserConfidence: ParserConfidence = "low";
  if (merchantDetected.merchant && methodDetected.value !== "unknown") parserConfidence = "high";
  else if (merchantDetected.merchant || methodDetected.value !== "unknown") parserConfidence = "medium";

  const isInstitutionOnly = /\bPT\s+BANK\b|\bBANK\s+MANDIRI\b|\bPERSERO\b/i.test(normalized);
  const fallbackMerchant = normalized.split(" ").filter(Boolean).slice(0, 3).join(" ");
  const merchant = merchantDetected.merchant ?? (isInstitutionOnly ? null : (fallbackMerchant || null));

  return {
    merchant,
    merchantNormalized: merchant ? merchant.toLowerCase() : null,
    paymentMethod: methodDetected.value ?? "unknown",
    paymentChannel: channelDetected ?? "unknown",
    institution: channelDetected && ["BCA", "BRI", "Mandiri", "BNI"].includes(channelDetected) ? channelDetected : null,
    counterparty,
    parserConfidence,
    parserEvidence: evidence,
    parserVersion: VERSION,
    merchantSource: merchantDetected.merchant ? "parser" : "unknown",
    paymentMethodSource: methodDetected.value && methodDetected.value !== "unknown" ? "parser" : "unknown",
    categoryId: null,
    categoryName: null,
    categoryType: null,
    categorySource: "unknown",
    categoryConfidence: "unknown",
    categoryEvidence: [],
  };
}

// Helper: check if a field value is "empty" (null, undefined, empty string, "unknown")
function isEmptyField(val: unknown): boolean {
  if (val == null) return true;
  if (typeof val === "string") {
    const v = val.trim().toLowerCase();
    return v === "" || v === "unknown" || v === "null" || v === "undefined";
  }
  return false;
}

export function enrichTransaction<T extends Partial<Transaction>>(tx: T, categories: CategoryLike[] = []): T & Partial<EnrichmentResult> {
  const parsed = parseTransactionDescription(String(tx.description || tx.rawRemarks || ""));

  // RESPECT DB VALUES: Only fill in what's missing. Never overwrite existing valid data.
  const hasValidMerchant = !isEmptyField(tx.merchant);
  const hasValidPaymentMethod = !isEmptyField((tx as any).paymentMethod) && (tx as any).paymentMethod !== "unknown";
  const hasValidPaymentChannel = !isEmptyField((tx as any).paymentChannel) && (tx as any).paymentChannel !== "unknown";
  const hasValidInstitution = !isEmptyField((tx as any).institution);
  const hasValidCounterparty = !isEmptyField((tx as any).counterparty);
  const hasValidMerchantNormalized = !isEmptyField((tx as any).merchantNormalized);

  // Category: only re-infer if category is truly generic (other_exp/other_inc) or empty
  const existingCategory = typeof tx.category === "string" ? tx.category.trim() : "";
  const existingCategorySource = ((tx as any).categorySource as string | undefined) ?? "unknown";
  const isGenericCategory = !existingCategory || existingCategory === "other_exp" || existingCategory === "other_inc";
  const canInferCategory = isGenericCategory && existingCategorySource !== "user";
  const categoryInferred = canInferCategory ? inferCategory(tx, categories, parsed) : null;

  return {
    ...tx,
    // Merchant: keep DB value if exists
    merchant: hasValidMerchant ? tx.merchant : parsed.merchant,
    merchantNormalized: hasValidMerchantNormalized ? (tx as any).merchantNormalized : (hasValidMerchant ? (tx.merchant as string).toUpperCase() : parsed.merchantNormalized),
    // Payment method: keep DB value if exists and valid
    paymentMethod: hasValidPaymentMethod ? (tx as any).paymentMethod : parsed.paymentMethod,
    // Payment channel: keep DB value if exists
    paymentChannel: hasValidPaymentChannel ? (tx as any).paymentChannel : parsed.paymentChannel,
    // Institution: keep DB value if exists
    institution: hasValidInstitution ? (tx as any).institution : parsed.institution,
    // Counterparty: keep DB value if exists
    counterparty: hasValidCounterparty ? (tx as any).counterparty : parsed.counterparty,
    // Parser metadata
    parserConfidence: parsed.parserConfidence,
    parserEvidence: parsed.parserEvidence,
    parserVersion: VERSION,
    merchantSource: hasValidMerchant ? ((tx as any).merchantSource || "user") : parsed.merchantSource,
    paymentMethodSource: hasValidPaymentMethod ? ((tx as any).paymentMethodSource || "user") : parsed.paymentMethodSource,
    // Category: keep DB value unless it's generic
    category: categoryInferred?.categoryId ?? tx.category,
    categorySource: categoryInferred?.categorySource ?? existingCategorySource,
    categoryConfidence: categoryInferred?.categoryConfidence ?? ((tx as any).categoryConfidence ?? "unknown"),
    categoryEvidence: categoryInferred?.categoryEvidence ?? ((tx as any).categoryEvidence ?? []),
  };
}
