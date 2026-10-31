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
  // E-commerce & Marketplaces
  { canonical: "Tokopedia", aliases: ["TOKOPEDIA", "TOKPED", "TOKOPEDIA VA"] },
  { canonical: "Shopee", aliases: ["SHOPEE", "SPAY", "SHOPEEPAY", "AIRPAY INTERNATIONAL"] },
  { canonical: "Lazada", aliases: ["LAZADA"] },
  { canonical: "Blibli", aliases: ["BLIBLI"] },
  { canonical: "Bukalapak", aliases: ["BUKALAPAK"] },
  { canonical: "TikTok Shop", aliases: ["TIKTOK SHOP", "TIKTOKSHOP", "TIKTOK"] },
  { canonical: "Itemku", aliases: ["ITEMKU"] },
  { canonical: "Zalora", aliases: ["ZALORA"] },

  // Supermarkets & Minimarkets
  { canonical: "Indomaret", aliases: ["INDOMARET", "INDOMRT", "IDM", "IDM QRIS"] },
  { canonical: "Alfamart", aliases: ["ALFAMART", "ALFA", "SAT ALFAMART"] },
  { canonical: "Alfamidi", aliases: ["ALFAMIDI", "MIDI"] },
  { canonical: "Super Indo", aliases: ["SUPERINDO", "SUPER INDO"] },
  { canonical: "Hypermart", aliases: ["HYPERMART"] },
  { canonical: "Transmart", aliases: ["TRANSMART", "CARREFOUR"] },
  { canonical: "FamilyMart", aliases: ["FAMILYMART", "FAMILY MART", "FMI GROGOL", "FMI QR", "FMI"] },
  { canonical: "Lawson", aliases: ["LAWSON"] },
  { canonical: "Farmers Market", aliases: ["FARMERS MARKET", "FARMERS"] },
  { canonical: "Ranch Market", aliases: ["RANCH MARKET"] },
  { canonical: "Grand Lucky", aliases: ["GRAND LUCKY"] },

  // Food & Beverage Chains & Coffee
  { canonical: "Kopi Kenangan", aliases: ["KOPI KENANGAN", "KENANGAN"] },
  { canonical: "Fore Coffee", aliases: ["FORE COFFEE", "FORE"] },
  { canonical: "Janji Jiwa", aliases: ["JANJI JIWA"] },
  { canonical: "Point Coffee", aliases: ["POINT COFFEE"] },
  { canonical: "Tomoro Coffee", aliases: ["TOMORO COFFEE", "TOMORO"] },
  { canonical: "Kopi Nako", aliases: ["KOPI NAKO"] },
  { canonical: "Starbucks", aliases: ["STARBUCKS", "SBX"] },
  { canonical: "McDonald's", aliases: ["MCDONALD", "MCD"] },
  { canonical: "KFC", aliases: ["KFC", "KENTUCKY FRIED CHICKEN"] },
  { canonical: "Burger King", aliases: ["BURGER KING", "BK"] },
  { canonical: "HokBen", aliases: ["HOKBEN", "HOKA HOKA BENTO"] },
  { canonical: "Yoshinoya", aliases: ["YOSHINOYA"] },
  { canonical: "Solaria", aliases: ["SOLARIA"] },
  { canonical: "Bakmi GM", aliases: ["BAKMI GM"] },
  { canonical: "Richeese Factory", aliases: ["RICHEESE", "RICHEESE FACTORY"] },
  { canonical: "Mie Gacoan", aliases: ["MIE GACOAN", "GACOAN"] },
  { canonical: "Chatime", aliases: ["CHATIME"] },
  { canonical: "Mixue", aliases: ["MIXUE"] },
  { canonical: "J.CO Donuts", aliases: ["J.CO", "JCO"] },
  { canonical: "Pizza Hut", aliases: ["PIZZA HUT"] },
  { canonical: "Domino's Pizza", aliases: ["DOMINO'S", "DOMINOS"] },
  { canonical: "Marugame Udon", aliases: ["MARUGAME", "MARUGAME UDON"] },
  { canonical: "D'Cost", aliases: ["D'COST", "DCOST"] },
  { canonical: "Holland Bakery", aliases: ["HOLLAND BAKERY"] },
  { canonical: "Elud Cake & Bakery", aliases: ["ELUD CAKE", "ELUD"] },

  // Transport & Ride Hailing
  { canonical: "Gojek", aliases: ["GOJEK", "GOFOOD", "GORIDE", "GOCAR"] },
  { canonical: "GoPay", aliases: ["GOPAY", "DOMPET ANAK BANGSA", "PT DOMPET ANAK BANGSA"] },
  { canonical: "Grab", aliases: ["GRAB", "GRABFOOD", "GRABBIKE", "GRABCAR"] },
  { canonical: "Maxim", aliases: ["MAXIM"] },
  { canonical: "inDrive", aliases: ["INDRIVE"] },
  { canonical: "Bluebird", aliases: ["BLUEBIRD", "BLUE BIRD", "MYBLUEBIRD"] },
  { canonical: "KAI", aliases: ["KAI", "KERETA API", "KAI ACCESS", "ACCESS BY KAI"] },
  { canonical: "MRT Jakarta", aliases: ["MRT JAKARTA", "MRT"] },
  { canonical: "Transjakarta", aliases: ["TRANSJAKARTA", "TJ"] },
  { canonical: "Pertamina", aliases: ["PERTAMINA", "MYPERTAMINA", "SPBU PERTAMINA"] },
  { canonical: "Shell", aliases: ["SHELL", "SPBU SHELL"] },
  { canonical: "BP-AKR", aliases: ["BP-AKR", "BP AKR", "SPBU BP"] },

  // Digital Wallets & Fintech
  { canonical: "DANA", aliases: ["DANA", "ESPAY DEBIT INDONESIA", "PT ESPAY"] },
  { canonical: "OVO", aliases: ["OVO", "VISIONET INTERNASIONAL"] },
  { canonical: "LinkAja", aliases: ["LINKAJA", "FINTEK KARYA NUSANTARA"] },
  { canonical: "Flip", aliases: ["FLIPTECH", "FLIPTECH LENTERA INS", "FLIP"] },
  { canonical: "Xendit", aliases: ["SINAR DIGITAL TERDEPAN", "XENDIT"] },
  { canonical: "Midtrans", aliases: ["MIDTRANS"] },
  { canonical: "iPaymu", aliases: ["IPAYMU"] },
  { canonical: "ShopBack", aliases: ["SHOPBACK", "CITIBANK PTSHOPBACKMITRASEJAHTERA"] },

  // Telco & Utilities
  { canonical: "PLN", aliases: ["PLN", "PLN MOBILE", "LISTRIK"] },
  { canonical: "Telkomsel", aliases: ["TELKOMSEL", "TSEL", "BY.U", "BY U"] },
  { canonical: "Indosat Ooredoo Hutchison", aliases: ["INDOSAT", "IM3", "IOH", "INDOSAT GSM", "TRI", "THREE"] },
  { canonical: "XL Axiata", aliases: ["XL AXIATA", "XL", "AXIS"] },
  { canonical: "Smartfren", aliases: ["SMARTFREN"] },
  { canonical: "IndiHome", aliases: ["INDIHOME", "TELKOM"] },
  { canonical: "Biznet", aliases: ["BIZNET"] },
  { canonical: "First Media", aliases: ["FIRST MEDIA", "FIRSTMEDIA"] },
  { canonical: "MyRepublic", aliases: ["MYREPUBLIC"] },
  { canonical: "BPJS", aliases: ["BPJS KESEHATAN", "BPJS KETENAGAKERJAAN", "BPJS"] },

  // Subscriptions & Tech
  { canonical: "Netflix", aliases: ["NETFLIX", "NETFLIX.COM"] },
  { canonical: "Apple", aliases: ["APPLE", "APPLE.COM/BILL", "APPLE BILL"] },
  { canonical: "Google", aliases: ["GOOGLE", "GOOGLEPAY", "GOOGLE PLAY", "GOOGLE STORAGE"] },
  { canonical: "Spotify", aliases: ["SPOTIFY"] },
  { canonical: "YouTube", aliases: ["YOUTUBE", "YOUTUBE PREMIUM"] },
  { canonical: "Disney+ Hotstar", aliases: ["DISNEY", "HOTSTAR"] },
  { canonical: "Vidio", aliases: ["VIDIO"] },
  { canonical: "ChatGPT / OpenAI", aliases: ["CHATGPT", "OPENAI"] },
  { canonical: "Claude / Anthropic", aliases: ["CLAUDE", "ANTHROPIC", "CLAUDE PRO"] },
  { canonical: "Canva", aliases: ["CANVA"] },
  { canonical: "GitHub", aliases: ["GITHUB"] },
  { canonical: "Adobe", aliases: ["ADOBE"] },
  { canonical: "Cursor", aliases: ["CURSOR"] },

  // Health, Retail & Mall
  { canonical: "Apotek K-24", aliases: ["APOTEK K-24", "APOTEK K24", "K-24", "K24"] },
  { canonical: "Kimia Farma", aliases: ["KIMIA FARMA"] },
  { canonical: "Century", aliases: ["CENTURY"] },
  { canonical: "Halodoc", aliases: ["HALODOC"] },
  { canonical: "Alodokter", aliases: ["ALODOKTER"] },
  { canonical: "Guardian", aliases: ["GUARDIAN"] },
  { canonical: "Watsons", aliases: ["WATSONS"] },
  { canonical: "Uniqlo", aliases: ["UNIQLO"] },
  { canonical: "H&M", aliases: ["H&M", "HENNES & MAURITZ"] },
  { canonical: "Gramedia", aliases: ["GRAMEDIA", "TB GRAMEDIA"] },
  { canonical: "Cinema XXI", aliases: ["CINEMA XXI", "XXI", "21 CINEPLEX", "MTIX"] },
  { canonical: "CGV", aliases: ["CGV", "CGV CINEMAS"] },

  // Indonesian Electronics, Gadgets & Computer Retailers
  { canonical: "iBox", aliases: ["IBOX", "IBOX INDONESIA"] },
  { canonical: "Erafone", aliases: ["ERAFONE", "ERAFONE ARTHA", "PT ERAFONE", "ERAFONE SENAYAN"] },
  { canonical: "Erajaya", aliases: ["ERAJAYA", "ERAJAYA SWASEMBADA", "PT ERAJAYA"] },
  { canonical: "Digimap", aliases: ["DIGIMAP", "MAP GADGET"] },
  { canonical: "Urban Republic", aliases: ["URBAN REPUBLIC", "URBANREPUBLIC", "URBAN REPUBLIC SENAYAN"] },
  { canonical: "Electronic City", aliases: ["ELECTRONIC CITY", "ELECTRONICCITY", "ECI"] },
  { canonical: "Hartono Elektronik", aliases: ["HARTONO ELEKTRONIK", "HARTONO", "TOKO HARTONO"] },
  { canonical: "Agres.ID", aliases: ["AGRES.ID", "AGRES ID", "AGRES KOMPUTER", "AGRES"] },
  { canonical: "Enterkomputer", aliases: ["ENTERKOMPUTER", "ENTER KOMPUTER", "ENTER COMPUTER"] },
  { canonical: "Samsung Store", aliases: ["SAMSUNG STORE", "SAMSUNG EXPERIENCE", "SAMSUNG"] },
  { canonical: "Xiaomi Store", aliases: ["XIAOMI STORE", "MI STORE", "XIAOMI INDONESIA", "XIAOMI", "REDMI", "POCO"] },
  { canonical: "OPPO Store", aliases: ["OPPO STORE", "OPPO EXPERIENCE", "OPPO"] },
  { canonical: "Vivo Store", aliases: ["VIVO STORE", "VIVO"] },
  { canonical: "Realme Store", aliases: ["REALME STORE", "REALME"] },
  { canonical: "Infinix Store", aliases: ["INFINIX STORE", "INFINIX"] },
  { canonical: "ASUS ROG", aliases: ["ASUS ROG", "ROG STORE", "ASUS EXCLUSIVE STORE", "ASUS"] },
  { canonical: "Lenovo Store", aliases: ["LENOVO EXCLUSIVE", "LENOVO STORE", "LENOVO"] },
  { canonical: "Acer Store", aliases: ["ACER STORE", "ACER"] },
  { canonical: "Bhinneka", aliases: ["BHINNEKA", "BHINNEKA.COM"] },
  { canonical: "Sentra Ponsel", aliases: ["SENTRA PONSEL"] },
  { canonical: "IT Gallery", aliases: ["IT GALLERY"] },
  { canonical: "Pemmz", aliases: ["PEMMZ"] },
  { canonical: "Rakitan.com", aliases: ["RAKITAN.COM", "RAKITAN KOMPUTER", "RAKITAN"] },
  { canonical: "Quantum Komputer", aliases: ["QUANTUM KOMPUTER", "QUANTUM COMPUTER"] },
  { canonical: "Jaya Abadi Komputer", aliases: ["JAYA ABADI KOMPUTER"] },
  { canonical: "Best Denki", aliases: ["BEST DENKI"] },
  { canonical: "Courts", aliases: ["COURTS MEGASTORE", "COURTS"] },
  { canonical: "Apple", aliases: ["IPHONE", "16 PRO", "15 PRO", "14 PRO", "13 PRO", "IPAD", "MACBOOK", "AIRPODS", "APPLE WATCH"] },

];

const CHANNEL_PATTERNS: Array<{ channel: string; pattern: RegExp; priority: number }> = [
  { channel: "BCA", pattern: /\bBCA\b/i, priority: 3 },
  { channel: "BRI", pattern: /\bBRI\b/i, priority: 3 },
  { channel: "Mandiri", pattern: /\bMANDIRI\b/i, priority: 3 },
  { channel: "BNI", pattern: /\bBNI\b/i, priority: 3 },
  { channel: "BSI", pattern: /\bBSI\b/i, priority: 3 },
  { channel: "CIMB", pattern: /\bCIMB\b/i, priority: 3 },
  { channel: "Permata", pattern: /\bPERMATA\b/i, priority: 3 },
  { channel: "Jago", pattern: /\bJAGO\b/i, priority: 3 },
  { channel: "SeaBank", pattern: /\bSEABANK\b/i, priority: 3 },
  { channel: "GoPay", pattern: /\bGOPAY\b/i, priority: 4 },
  { channel: "OVO", pattern: /\bOVO\b/i, priority: 4 },
  { channel: "DANA", pattern: /\bDANA\b/i, priority: 4 },
  { channel: "ShopeePay", pattern: /\bSHOPEEPAY|SPAY\b/i, priority: 4 },
  { channel: "LinkAja", pattern: /\bLINKAJA\b/i, priority: 4 },
  { channel: "QRIS", pattern: /\b(QRIS|PEMBAYARAN\s+QR|QR\s+KE)\b/i, priority: 1 },
  { channel: "Visa", pattern: /\bVISA\b/i, priority: 2 },
  { channel: "Mastercard", pattern: /\bMASTERCARD\b/i, priority: 2 },
];

function normalizeDesc(input: string): string {
  return input
    .toUpperCase()
    .replace(/[^\w\s./-]+|_/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}


function detectMerchant(normalized: string): { merchant: string | null; evidence: string | null } {
  // If it's a bank statement header noise, return null
  if (/\b(PT\s+BANK\s+MANDIRI|BANK\s+MANDIRI\s*\(PERSERO\)|MENARA\s+MANDIRI|KCP\s+CILACAP|SALDO\s+AWAL|SALDO\s+AKHIR)\b/i.test(normalized)) {
    if (!/PEMBAYARAN\s+QR\s+KE|TRANSAKSI\s+DI\s+EDC/i.test(normalized)) {
      return { merchant: null, evidence: null };
    }
  }

  // 1. Alias lookup
  for (const entry of MERCHANT_ALIASES) {
    const matched = entry.aliases.some((alias) => {
      if (alias.length <= 4) {
        return new RegExp(`\\b${alias.replace(/\./g, "\\.")}\\b`, "i").test(normalized);
      }
      return normalized.includes(alias);
    });
    if (matched) {
      return { merchant: entry.canonical, evidence: `merchant:${entry.canonical}` };
    }
  }

  // 2. Indonesian QRIS merchant pattern: PEMBAYARAN QR KE <MERCHANT>
  const qrMatch = normalized.match(/PEMBAYARAN\s+QR\s+KE\s+(.+?)(?:\s+\d{6,}|\s+NO\.|\s+REF\.|\s*$)/i);
  if (qrMatch && qrMatch[1].trim().length >= 2) {
    let clean = qrMatch[1].replace(/[-–*]/g, " ").replace(/\s+/g, " ").trim();
    if (clean.length >= 2) {
      return { merchant: clean, evidence: "merchant:qris-dynamic" };
    }
  }

  // 3. Indonesian EDC merchant pattern: TRANSAKSI DI EDC <TERMINAL> <MERCHANT> <CITY> ID
  const edcMatch = normalized.match(/TRANSAKSI\s+DI\s+EDC\s+(?:[A-Z0-9]+\s+)?(.+?)(?:\s+(?:BOGOR|JAKARTA|BANDUNG|SURABAYA|BEKASI|DEPOK|TANGERANG|SEMARANG|SUKABUMI|CILACAP)\b.*|\s+ID\b|\s*$)/i);
  if (edcMatch && edcMatch[1].trim().length >= 2) {
    let clean = edcMatch[1].replace(/[-–*]/g, " ").replace(/\s+/g, " ").trim();
    if (clean.length >= 2) {
      return { merchant: clean, evidence: "merchant:edc-dynamic" };
    }
  }

  // 4. Indonesian Bill / Gateway Payment: PEMBAYARAN <MERCHANT>
  const payMatch = normalized.match(/PEMBAYARAN\s+([^0-9\n\r]+?)(?:\s+\d{6,}|\s*$)/i);
  if (payMatch && payMatch[1].trim().length >= 3) {
    const clean = payMatch[1].replace(/\s+/g, " ").trim();
    if (!/^(QR|DEBIT|KREDIT|KARTU|TRANSAKSI)/i.test(clean)) {
      return { merchant: clean, evidence: "merchant:bill-dynamic" };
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
    { value: "qris", pattern: /\b(QRIS|PEMBAYARAN\s+QR|QR\s+KE|TRF\s+QR|TRANSFER\s+QR|QR\s+\d+|DEBIT\s+QR|TRANSAKSI\s+DEBIT.*QR)\b/i, evidence: "payment:qris" },
    { value: "atm_withdrawal" as any, pattern: /\b(ATM|PENARIKAN\s+TUNAI\s+DI\s+ATM|TARIK\s+TUNAI\s+ATM|ATM\s+INDOMARET)\b/i, evidence: "payment:atm_withdrawal" },
    { value: "debit_card", pattern: /\b(TRANSAKSI\s+DI\s+EDC|EDC\b|KARTU\s+DEBIT|DB\s*CRD)\b/i, evidence: "payment:debit_card" },
    { value: "credit_card", pattern: /\b(CREDIT\s+CARD|KARTU\s+KREDIT|CR\s*CRD|CC\b|VISA|MASTERCARD)\b/i, evidence: "payment:credit_card" },
    { value: "gopay", pattern: /\b(GOPAY|GO\s*PAY)\b/i, evidence: "payment:gopay" },
    { value: "ovo", pattern: /\bOVO\b/i, evidence: "payment:ovo" },
    { value: "unknown", pattern: /\b(DANA|SHOPEEPAY|SPAY)\b/i, evidence: "payment:unsupported_wallet", note: "unsupported wallet enum" },
    { value: "bank_transfer", pattern: /\b(TRSF\s+E-BANKING|TRANSFER\s+BI[-\s]*FAST|BI[-\s]*FAST|TRANSFER\s+DARI|TRANSFER\s+FROM|TRANSFER\s+KE|TRANSFER\s+ANTAR|TRF|SKN|RTGS|ANTAR\s+MANDIRI|VA|VIRTUAL\s+ACCOUNT)\b/i, evidence: "payment:bank_transfer" },
    { value: "cash", pattern: /\b(CASH|TUNAI|PENARIKAN\s+TUNAI|TARIK\s+TUNAI)\b/i, evidence: "payment:cash" },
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
  const match = normalized.match(/\b(?:TRANSFER FROM|TRF FROM|TRANSFER KE|TRF KE|KE|FROM|DARI)\s+([A-Z0-9 .&/-]{3,})/i);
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
  // Deep Indonesian Context Pattern Matchers
  const bankFees = [/\b(BIAYA\s+ADMIN(?:ISTRASI)?|ADMIN(?:ISTRASI)?\s+BANK|ADMIN\s+FEE|BIAYA\s+KARTU|BIAYA\s+REKENING|BIAYA\s+BULANAN|TRANSFER\s+FEE|BIAYA\s+BI[-\s]*FAST|BIAYA\s+LAYANAN|MATERAI|METERAI|BEA\s+METERAI|PAJAK\s+BUNGA|BIAYA\s+TRANSFER)\b/i];
  const cashWithdrawal = [/\b(PENARIKAN\s+TUNAI|TARIK\s+TUNAI|CASH\s+WITHDRAWAL|ATM\s+WITHDRAWAL)\b/i];
  const subscriptions = [/\b(APPLE\.COM\/BILL|APPLE\s+BILL|GOOGLE\s*PLAY|GOOGLE\s+STORAGE|ICLOUD|CANVA|CHATGPT|OPENAI|ANTHROPIC|CLAUDE|CLAUDE\.AI|CLAUDE\s+PRO|GITHUB|ADOBE|MICROSOFT\s*365|OFFICE\s*365|DROPBOX|NOTION|MIDJOURNEY|CURSOR|VERCEL|SUPABASE|NETFLIX|SPOTIFY|YOUTUBE\s+PREMIUM|DISNEY|HOTSTAR|VIDIO|WETV|IQIYI|VIU|PRIME\s+VIDEO|AMAZON\s+PRIME|HBO|LANGGANAN|SUBSCRIPTION|MEMBERSHIP)\b/i];
  const entertainment = [/\b(XXI|CINEMA\s*XXI|21\s*CINEPLEX|CGV|CINEPOLIS|FLIX|BIOSKOP|MTIX|M-TIX|STEAM|PLAYSTATION|PSN|XBOX|NINTENDO|GARENA|CODA\s*SHOP|CODASHOP|UNIPIN|QPON|CODA|CODAPAYMENTS|CODA\s+PAYMENTS|ITEMKU|MOBILE\s+LEGENDS|VALORANT|GENSHIN|ROBLOX|TIMEZONE|AMAZONE|KIDZANIA|KARAOKE|INUL\s+VIZTA|MASTERPIECE|HAPPY\s+PUPPY|BILLIARD|BOWLING|GAME|HIBURAN|ANSENA)\b/i];
  const bills = [/\b(PLN|LISTRIK|TOKEN\s+LISTRIK|PDAM|PAM\s+JAYA|TIRTA|GAS\s+BUMI|PGN|TELKOMSEL|TSEL|BY\.U|BY\s+U|INDOSAT|IM3|IOH|INDOSAT\s+GSM|XL\b|XL\s+AXIATA|AXIS\b|SMARTFREN|TRI\b|THREE\b|PULSA|PAKET\s*DATA|PASCA\s*BAYAR|PASCABAYAR|HALO|PRIO|INDIHOME|TELKOM\b|BIZNET|FIRST\s+MEDIA|MYREPUBLIC|CBN|OXYGEN|ICONNET|BPJS|BPJS\s+KESEHATAN|BPJS\s+KETENAGAKERJAAN|PAJAK|PBB|SAMSAT|PKB|JAVA\s+CELL|CELLULAR|KONTER\b|VOUCHER\b)\b/i];
  const laundry = [/\b(LAUNDRY|LOUNDRY|LOONDRY|LOONDRYMAN|LAUNDRYMAN|SANDHANG|SANDHANG\s+WASH|CUCI\s+BAJU|CUCI\s+KILOAN|DRY\s+CLEAN|JASA\s+CUCI)\b/i];
  const housing = [/\b(KOS\b|KOST\b|KOSAN\b|KONTRAKAN|SEWA\s+RUMAH|SEWA\s+KOS|SEWA\s+APARTEMEN|APARTEMEN|IPL\b|IURAN\s+WARGA|MAINTENANCE\s*FEE|TAGIHAN\s+KOS|PENGELOLA\s+GEDUNG)\b/i];
  const transport = [/\b(GOJEK(?!.*GOFOOD)|GORIDE|GOCAR|GRAB(?!.*GRABFOOD)|GRABBIKE|GRABCAR|MAXIM|INDRIVE|BLUEBIRD|BLUE\s+BIRD|MYBLUEBIRD|TAXI|MRT|LRT|KRL|COMMUTER|KAI\b|KERETA|TRANSJAKARTA|BUSWAY|DAMRI|JAKLINGKO|SPBU|PERTAMINA|SHELL|BP[-\s]*AKR|VIVO\b|BENSIN|PERTALITE|PERTAMAX|SOLAR|DEXLITE|TOL\b|E-?TOLL|ETOLL|JASA\s+MARGA|PARKIR|PARKING|SKY\s+PARKING|SECURE\s+PARKING|BENGKEL|SERVIS\s+MOTOR|SERVICE\s+MOTOR|SERVIS\s+MOBIL|TAMBAL\s+BAN|CUCI\s+MOTOR|CUCI\s+MOBIL|AUTOGLAZE|SHOP\s*&\s*DRIVE|AHASS|YAMAHA|HONDA\s+MOTOR|JG\s+MOTOR)\b/i];
  const health = [/\b(APOTEK|KIMIA\s+FARMA|K-?24|CENTURY|WATSONS\s+PHARMACY|APOTEK\s+ROXY|HALODOC|ALODOKTER|KLIKDOKTER|RUMAH\s+SAKIT|RS\b|RSUD|RSIA|KLINIK|PRODIA|PRAMITA|LAB\b|PUSKESMAS|DOKTER|DOKTER\s+GIGI|DENTAL|OPTIK|OPTIK\s+MELAWAI|OPTIK\s+SEIS|OPTIK\s+TUNGGAL|OBAT|VITAMIN|FARMA|ASURANSI|AXA|AXA\s+MANDIRI|PRUDENTIAL|ALLIANZ|MANULIFE|CIBARAJA)\b/i];
  const education = [/\b(SEKOLAH|UNIVERSITAS|KAMPUS|KULIAH|SPP\b|BIAYA\s+PENDIDIKAN|UANG\s+KULIAH|UKT\b|BIMBEL|KURSUS|LES\b|RUANGGURU|ZENIUS|PAHAMIFY|DICODING|UDEMY|COURSERA|GRAMEDIA|BUKU|TOKO\s+BUKU|FOTOCOPY|ATK\b|FOTO\s*KOPI|SOSOPAN)\b/i];
  const travel = [/\b(TRAVELOKA|TIKET\.COM|PEGIPEGI|AGODA|BOOKING\.COM|AIRBNB|HOTEL|HOSTEL|HOMESTAY|GUESTHOUSE|VILLA|RESORT|TIKET\s+PESAWAT|GARUDA|LION\s+AIR|CITILINK|AIRASIA|BATIK\s+AIR|SUPER\s+AIR\s+JET|TOUR|TRAVEL|PASPOR)\b/i];
  const ewallet = [/\b(GOPAY|OVO\b|DANA\b|LINKAJA|SHOPEEPAY|SPAY|ISAKU|I-SAKU|TOPUP|TOP\s+UP|ISI\s+SALDO|DOKU\b|IPAYMU|E-?MONEY|EMONEY|FLAZZ|BRIZZI|TAPCASH)\b/i, /VAP-GOPAY/i]; // e-commerce payments via GoPay, printed as "VAP-GoPayID"
  const food = [/\b(ALFAMART|INDOMARET|IDM\b|ALFAMIDI|SUPERINDO|HYPERMART|TRANSMART|HERO\b|GRAND\s+LUCKY|LOTTE|FARMERS?\s+MARKET|RANCH\s+MARKET|TIPTOP|YOGYA|GRIYA|FOODHALL|SAYURBOX|ASTRO\b|SEGARI|FAMILYMART|LAWSON|CIRCLE\s*K|MIDI\b|FMI\b|KOPI|COFFEE|COFFE\b|JAGOCOFFEE|PEPPER\s+LUNCH|KOPI\s+KENANGAN|FORE\b|JANJI\s+JIWA|STARBUCKS|POINT\s+COFFEE|TOMORO|CHATIME|MIXUE|KOI\s+THE|TEGUK|HAUS\b|KOPI\s+NAKO|EXCELSO|JCO|J\.CO|DUNKIN|KOPTE|KULO|STARLING|JUS\b|BOBA|ES\s+TEH|TEH\s+SOLO|MINUMAN|WARUNG|WARTEG|WR\b|WR\.|WAROENG|ANGKRINGAN|SEMPOL|CILOR|KETOPRAK|NASI\s+GORENG|RUDI\s+JAYA|YUMMY\s+FRESH|ALGO\b|WARSUN|SEDULUR|CALF|COTR|SIBOY|FOOD|KULINER|DUM\s+PU\s+NA|MADURA\s+MART|BUZRISABI|KING\s+ALOY|JATUH\s+HA|ISELLER|ROTI\s+BAKAR|RB\s+\d+|MOH\s+SURA|RUMAH\s+MAKAN|RM\b|RM\.|NASI\s+PADANG|AMPERA|SAMBAL|AYAM\s+GEPREK|AYAM\s+BAKAR|AYAM\s+PENYET|AYAM\s+GORENG|AYAM\b|SOTO|BAKSO|BASO|MIE\s+AYAM|MIE\b|MARTABAK|ROTI|BAKERY|CAKE|DIMSUM|SEAFOOD|KAFE|CAFE|RESTORAN|RESTAURANT|RESTO|WARKOP|KEDAI|PECEL|GADO[- ]GADO|BUBUR|SATE|PEMPEK|SIOMAY|SOMAY|BATAGOR|CATERING|DAPUR|KITCHEN|KANTIN|FROZEN\s+FOOD|KELONTONG|SEMBAKO|BERAS|SAYUR|DAGING|IKAN|TELUR|SNACK|KUE\b|CIRENG|CIMOL|GORENGAN|MIE\s+GACOAN|SOLARIA|HOKBEN|KFC|MCD\b|MCDONALD|BURGER\s+KING|RICHEESE|YOSHINOYA|BAKMI\s+GM|PIZZA\s+HUT|DOMINOS|MARUGAME|MADANG|MAKAN|MKN|MAKSI|BUKAAN|TAKJIL|SARAPAN|GOFOOD|GRABFOOD|SHOPEEFOOD|ELUD|CHIKURO|CATERING|MATCHURO|MATCHA|KEBAB|BENTO|SUSHI|RAMEN|STEAK|GRILL|BEBEK|LELE|DONAT|ESB\s+RESTAURANT|STARLINK\s+COFFE|MOONYO|SEBLAK|TIANLALA|MABROW|ES\s+KELAPA|RICEBOWL)\b/i];
  const shopping = [/\b(SHOPEE|TOKOPEDIA|TOKPED|LAZADA|BLIBLI|TIKTOK\s*SHOP|TIKTOKSHOP|BUKALAPAK|ZALORA|MATAHARI|UNIQLO|H&M|ZARA|PULL&BEAR|BERSHKA|STRADIVARIUS|ERIGO|RAMAYANA|METRO\b|SOGO|MINISO|USUPSO|KKV|SCOOP|MR\.?\s*DIY|ACE\s+HARDWARE|INFORMA|IKEA|DEKORUMA|MITRA\s*10|ERAFONE|IBOX|ERAJAYA|DIGIMAP|URBAN\s+REPUBLIC|ELECTRONIC\s+CITY|HARTONO|AGRES|ENTERKOMPUTER|BHINNEKA|SENTRA\s+PONSEL|BEST\s+DENKI|COURTS|IPHONE|\d+\s*PRO\b|\d+\s*PRO\s*MAX\b|IPAD|MACBOOK|AIRPODS|APPLE\s+WATCH|IMAC|SAMSUNG|GALAXY|XIAOMI|REDMI|POCO|OPPO|VIVO|REALME|INFINIX|TECNO|ASUS|ROG|LENOVO|ACER|LAPTOP|NOTEBOOK|SMARTPHONE|HANDPHONE|TABLET|SMARTWATCH|TWS|HEADPHONE|EARPHONE|HEADSET|SPEAKER|MONITOR|KEYBOARD|MOUSE|VGA|RTX|GTX|GPU|SSD|NVME|HARDDISK|POWERBANK|CHARGER|CASING\s+HP|TEMPERED\s+GLASS|KABEL\s+DATA|GADGET|ELEKTRONIK|ELECTRONIC|AISYAH\s+HIJAB|VAPESTORE|GASS\s+VAPESTORE|HIJAB|FASHION|JANGAN\s+LUPA\s+SENYUM|WATSONS|GUARDIAN|SOCIOLLA|SEPHORA|MAKE\s+OVER|WARDAH|TOKO|STORE|SHOP\b|BUTIK|DISTRO|CLOTHING|VAPE|VAPEXPRESS|HIPSTERWEEDS|BOTANI\s+SQUARE|MALL|PLAZA|BARBER|SALON|PANGKAS|MIDTRANS|GOOD\s+FELLAS)\b/i];



  const transferOut = [/\b(TRANSFER\s+KE|TRANSFER\s+ANTAR|TRANSFER\s+QR|BI\s*FAST\s+KE|TRF\s+KE|TRF\s+QR|KIRIM\s+DANA|KIRIM\s+UANG|PEMINDAHBUKUAN\s+KE|FLIPTECH|FLIP\b|OUTGOING\s+TRANSFER)\b/i];

  const isQrisOrEdc = paymentMethod === "qris" || paymentMethod === "debit_card";

  // Bank Fees (Admin fee, Biaya kartu debit, etc.) always take high priority
  const mFee = testAny(text, bankFees);
  if (mFee) return { target: "Bank Fees", confidence: "high", evidence: [`rule:bank-fees:${mFee.source}`] };

  const mSubs = testAny(text, subscriptions);
  if (mSubs) return { target: "Subscriptions", confidence: "high", evidence: [`rule:subscriptions:${mSubs.source}`] };
  const mEnt = testAny(text, entertainment);
  if (mEnt) return { target: "Entertainment", confidence: "high", evidence: [`rule:entertainment:${mEnt.source}`] };
  const mBill = testAny(text, bills);
  if (mBill) return { target: "Bills & Utilities", confidence: "high", evidence: [`rule:bills:${mBill.source}`] };
  const mLaundry = testAny(text, laundry);
  if (mLaundry) return { target: "Laundry", confidence: "high", evidence: [`rule:laundry:${mLaundry.source}`] };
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
  const mTravel = testAny(text, travel);
  if (mTravel) return { target: "Travel", confidence: "high", evidence: [`rule:travel:${mTravel.source}`] };
  const mEwallet = testAny(text, ewallet);
  if (mEwallet) return { target: "E-Wallet Topup", confidence: "high", evidence: [`rule:ewallet:${mEwallet.source}`] };
  const mFood = testAny(text, food);
  if (mFood) return { target: "Food & Groceries", confidence: "high", evidence: [`rule:food:${mFood.source}`] };
  const mShop = testAny(text, shopping);
  if (mShop) return { target: "Shopping", confidence: "high", evidence: [`rule:shopping:${mShop.source}`] };
  const mTransfer = testAny(text, transferOut);
  if (mTransfer || (!isQrisOrEdc && paymentMethod === "bank_transfer")) {
    return { target: "Transfer Out", confidence: mTransfer ? "high" : "medium", evidence: ["rule:transfer-out"] };
  }


  if (paymentMethod === "debit_card") return { target: "Debit Transactions", confidence: "low", evidence: ["rule:debit-fallback"] };
  return { target: "Other", confidence: "unknown", evidence: ["rule:expense-fallback"] };
}

function inferIncomeCategory(text: string): { target: string; confidence: ParserConfidence; evidence: string[] } {
  const salary = [/\b(GAJI\w*|PAYROLL\w*|SALARY\w*|UPAH\w*|HONOR\w*|HONORARIUM|INCOME\s+BULANAN|PENGHASILAN|HRD|PAYSLIP)\b/i];
  const bonus = [/\b(BONUS|THR\b|TUNJANGAN|INSENTIF|KOMISI|DIVIDEN|BAGI\s+HASIL|BUNGA\s+BANK|BUNGA\s+TABUNGAN|INTEREST|YIELD)\b/i];
  const cashback = [/\b(CASHBACK|PROMO\s+CASHBACK|REWARD|POIN\s+REWARD|DISKON|POTONGAN|TARIK\s+POIN)\b/i, /PTSHOPBACK/i]; // ShopBack payouts, printed as "PTSHOPBACK..."
  const refund = [/\b(REFUND|REVERSAL|PENGEMBALIAN\s+DANA|PENGEMBALIAN|KOREKSI|RETUR|BATAL\s+TRANSAKSI)\b/i];
  const sales = [/\b(PENJUALAN|SALES|TOKOPEDIA\s+WITHDRAWAL|SHOPEE\s+WITHDRAWAL|MARKETPLACE\s+PAYOUT|SETTLEMENT|PROYEK|PROJECT|HASIL\s+JUALAN|INVOICE\s+PAID)\b/i];
  const transferIn = [/\b(TRANSFER\s+DARI|TRANSFER\s+ANTAR|BI\s*FAST\s+DARI|TRF\s+DARI|MASUK\s+DARI|TERIMA\s+DANA|INCOMING\s+TRANSFER|DARI\s+BANK|DARI\s+DOMPET\s+ANAK\s+BANGSA|DARI\s+ESPAY|DARI\s+AIRPAY|DARI\s+SINAR\s+DIGITAL)\b/i];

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

export function autoCategorize(remarks: string, amount: number): { category: string; confidence: number } {
  const type = amount >= 0 ? "income" : "expense";
  const text = normalizeDesc(remarks);
  const method = inferPaymentMethod(text);
  if (type === "expense") {
    const res = inferExpenseCategory(text, method.value);
    const targetMap: Record<string, string> = {
      "Food & Groceries": "food",
      "Transport": "transport",
      "Bills & Utilities": "bills",
      "Shopping": "shopping",
      "Health": "health",
      "Subscriptions": "subscriptions",
      "Transfer Out": "transfer",
      "Bank Fees": "fees",
      "Cash Withdrawal": "cash",
      "E-Wallet Topup": "ewallet",
      "Entertainment": "entertainment",
      "Education": "education",
      "Laundry": "laundry",
      "Travel": "travel",
      "Housing & Rent": "housing",
    };
    const catId = targetMap[res.target] || "other_exp";
    return { category: catId, confidence: res.confidence === "high" ? 0.85 : (res.confidence === "medium" ? 0.6 : 0.3) };
  } else {
    const res = inferIncomeCategory(text);
    const targetMap: Record<string, string> = {
      "Salary": "salary",
      "Transfer In": "transfer_in",
      "Cashback": "cashback",
      "Refund": "refund",
      "Sales": "sales",
      "Bonus": "bonus",
    };
    const catId = targetMap[res.target] || "other_inc";
    return { category: catId, confidence: res.confidence === "high" ? 0.85 : 0.3 };
  }
}

export function sanitizeStatementNoise(text: string): string {
  if (!text) return "";
  let clean = text;

  // 1. Remove Bank Mandiri legal / regulator boilerplate
  clean = clean.replace(/PT\s+Bank\s+Mandiri\s*\(Persero\)\s*Tbk\.?\s*berizin\s+dan\s+diawasi\s+oleh\s+Otoritas\s+Jasa\s+Keuangan\s*\(OJK\)\s*dan\s+Bank\s+Indonesia\s*\(BI\),?\s*serta\s+merupakan\s+peserta\s+penjamin\s+Lembaga\s+Penjamin\s+Simpanan\s*\(LPS\)/gi, " ");

  // 2. Remove Bank Mandiri address & call center
  clean = clean.replace(/Mandiri\s+Call\s+14000\s+Menara\s+Mandiri\s+1\s+Jalan\s+Jenderal\s+Sudirman\s+Kav\.?\s*54-55,?\s*Jakarta\s+12190,?\s*Indonesia/gi, " ");
  clean = clean.replace(/Menara\s+Mandiri\s+1\s+Jalan\s+Jenderal\s+Sudirman\s+Kav\.?\s*54-55,?\s*Jakarta\s+12190,?\s*Indonesia/gi, " ");
  clean = clean.replace(/Mandiri\s+Call\s+14000/gi, " ");

  // 3. Remove Disclaimer & End of Transaction notes
  clean = clean.replace(/ini\s+adalah\s+batas\s+akhir\s+transaksi\s+anda[^.]*?\.\s*(?:\d+\.\s*Disclaimer)?.*?14\s+calendar\s+days\.\s*\d+\.?/gis, " ");
  clean = clean.replace(/\/\*\s*===\s*FILE:[^=]+===\s*\*\//gi, " ");
  clean = clean.replace(/\d{10,}\s*:?\s*:?\s*IDR\s+[\d.,]+\s*\+\s*[\d.,]+\s*-\s*[\d.,]+\s*[\d.,]+\s*Tabungan\s+NOW\s+IDR\s+\d+\s+\d+\s+dari/gi, " ");

  // 4. Remove e-Statement metadata block: e-Statement Nama/Name ... Dicetak pada... Periode...
  clean = clean.replace(/e-?Statement\s+Nama\/?\s*Name\s+Cabang\/?\s*Branch\s*:?\s*:?\s*Dicetak\s+pada\/?\s*Issued\s+on\s+Periode\/?\s*Period\s*:?\s*:?\s*[^0-9\n\r]+(?:KCP\s+[A-Za-z\s]+)?\s*\d{1,2}\s+[A-Za-z]{3,}\s+\d{4}\s*-\s*\d{1,2}\s+[A-Za-z]{3,}\s+\d{4}\s*\d{1,2}\s+[A-Za-z]{3,}\s+\d{4}/gi, " ");
  clean = clean.replace(/Nama\/?\s*Name\s+Cabang\/?\s*Branch\s*:?\s*:?\s*Dicetak\s+pada\/?\s*Issued\s+on\s+Periode\/?\s*Period\s*:?\s*:?[^|;\n]+(?=No\s+No|Date\s+Tanggal|Transfer|Pembayaran|Transaksi|Penarikan|Penyetoran|Biaya|$)/gi, " ");

  // 5. Remove page numbering fragments like "7 of 8 8 7 dari" or "1 of 2 2 1 dari"
  clean = clean.replace(/\b\d+\s+of\s+\d+\s+\d+\s+\d+\s+dari\b/gi, " ");
  clean = clean.replace(/\b\d+\s+of\s+\d+\b/gi, " ");
  clean = clean.replace(/\b\d+\s+dari\s+\d+\b/gi, " ");

  // 6. Remove column header rows
  clean = clean.replace(/\bNo\s+No\s+Date\s+Tanggal\s+Saldo\s*\(IDR\)\s+Balance\s*\(IDR\)\s+Nominal\s*\(IDR\)\s+Amount\s*\(IDR\)\s+Keterangan\s+Remarks\b/gi, " ");
  clean = clean.replace(/\bNo\s+Date\s+Tanggal\s+Saldo\s*\(IDR\)\s+Balance\s*\(IDR\)\s+Nominal\s*\(IDR\)\s+Amount\s*\(IDR\)\s+Keterangan\s+Remarks\b/gi, " ");
  clean = clean.replace(/\bDate\s+Tanggal\s+Saldo\s*\(IDR\)\s+Balance\s*\(IDR\)\s+Nominal\s*\(IDR\)\s+Amount\s*\(IDR\)\s+Keterangan\s+Remarks\b/gi, " ");
  clean = clean.replace(/\bKeterangan\s+Remarks\b/gi, " ");
  clean = clean.replace(/\bSaldo\s*\(IDR\)\s+Balance\s*\(IDR\)\s+Nominal\s*\(IDR\)\s+Amount\s*\(IDR\)\b/gi, " ");

  // 7. Generic regex cleanup for residual Mandiri header boilerplate
  clean = clean.replace(/^.*?(?:Keterangan\s+Remarks|Remarks)\s*/i, "");
  clean = clean.replace(/PT\s+Bank\s+Mandiri\s*\(Persero\)\s*Tbk\.?[^.]{0,250}?(?:Remarks|dari\s+\d+|KCP\s+[\w\s]+)/gi, " ");

  // 8. Trim prefix noise if starts before known transaction keywords
  const txStartMatch = clean.match(/\b(Transfer\s+(?:ke|dari|antar|QR)|Pembayaran\s+(?:QR\s+ke|GoPay|Shopee|OVO|DANA|PLN|Telkom|Token)|Transaksi\s+di\s+EDC|Penarikan\s+tunai|Penyetoran\s+tunai|Biaya\s+transaksi|Biaya\s+administrasi|Bunga\s+tabungan|Setoran\s+tunai|Gaji|Payroll)\b/i);
  // a leading "Biaya " is part of the remark (fee), not noise before a keyword
  if (txStartMatch && txStartMatch.index && txStartMatch.index > 0 && !/^Biaya\s/i.test(clean)) {
    clean = clean.slice(txStartMatch.index);
  }

  return clean.replace(/\s+/g, " ").trim();
}

export function parseTransactionDescription(description: string): EnrichmentResult {
  const cleaned = sanitizeStatementNoise(description || "");
  const normalized = normalizeDesc(cleaned);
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
  const combinedDesc = [tx.description, tx.rawRemarks].filter(Boolean).join(" ");
  const sanitizedDesc = sanitizeStatementNoise(tx.description || tx.rawRemarks || "");
  const finalDesc = sanitizedDesc || tx.description || tx.rawRemarks || "";
  const parsed = parseTransactionDescription(combinedDesc || finalDesc);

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
  const categoryInferred = canInferCategory ? inferCategory({ ...tx, description: finalDesc }, categories, parsed) : null;

  return {
    ...tx,
    description: finalDesc,
    rawRemarks: tx.rawRemarks ? sanitizeStatementNoise(String(tx.rawRemarks)) : finalDesc,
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
    category: (categoryInferred?.categoryId && categoryInferred.categoryId !== "other_exp" && categoryInferred.categoryId !== "other_inc")
      ? categoryInferred.categoryId
      : (tx.category || "other_exp"),
    categoryId: (categoryInferred?.categoryId && categoryInferred.categoryId !== "other_exp" && categoryInferred.categoryId !== "other_inc")
      ? categoryInferred.categoryId
      : ((tx as any).categoryId ?? (tx.category || null)),
    categorySource: categoryInferred?.categorySource ?? existingCategorySource,
    categoryConfidence: categoryInferred?.categoryConfidence ?? ((tx as any).categoryConfidence ?? "unknown"),
    categoryEvidence: categoryInferred?.categoryEvidence ?? ((tx as any).categoryEvidence ?? []),
  };
}
