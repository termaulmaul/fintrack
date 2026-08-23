// Mandiri e-Statement (mutasi rekening) structured parser.
// Grammar-aware row reassembly for fragmented PDF text (pdf-inspector markdown,
// pdfjs flattened text). Validates results via running-balance chain and the
// statement summary block (Dana Masuk/Keluar/Saldo Akhir) when present.

export type StatementRow = {
  date: string; // ISO YYYY-MM-DD
  seq: number | null;
  remarks: string;
  detail: string;
  merchant: string | null;
  amount: number; // signed IDR
  balance: number | null;
  time: string | null;
};

export type StatementParseResult = {
  rows: StatementRow[];
  accountNumber: string | null;
  periodStart: string | null;
  periodEnd: string | null;
  initialBalance: number | null;
  closingBalance: number | null;
  totalIncoming: number | null;
  totalOutgoing: number | null;
  balanceChainOk: boolean;
  balanceChainBreaks: number;
  summaryMatch: boolean | null;
};

const MONTHS: Record<string, string> = {
  jan: "01", januari: "01",
  feb: "02", februari: "02",
  mar: "03", maret: "03",
  apr: "04", april: "04",
  mei: "05", may: "05",
  jun: "06", juni: "06",
  jul: "07", juli: "07",
  agu: "08", ags: "08", aug: "08", agustus: "08",
  sep: "09", sept: "09", september: "09",
  okt: "10", oct: "10", oktober: "10",
  nov: "11", november: "11",
  des: "12", dec: "12", desember: "12",
};

const RE_DATE = new RegExp(`\\b(\\d{1,2})\\s+(${Object.keys(MONTHS).join("|")})\\s+(\\d{4})\\b`, "gi");
const RE_TIME = /(\d{2}:\d{2}:\d{2})(?:\s*)?(WIB|WITA|WIT)/gi;
const RE_SIGNED = /[+-]\s*\d{1,3}(?:\.\d{3})*,\d{2}/g;
const RE_AMOUNT = /\d{1,3}(?:\.\d{3})*,\d{2}/;

const HEADER_NOISE =
  /^(no|tanggal|keterangan|nominal|saldo|balance|amount|remarks|date|e-?statement|tabungan|saldo awal|initial balance|nama|name|cabang|branch|periode|period|mata uang|currency|dicetak pada|issued on|pt bank mandiri persero tbk|menara mandiri|jalan jenderal sudirman|jakarta \d+|indonesia|mandiri call|kcp .*)$/i;

export function flattenStatementText(raw: string): string {
  return raw
    .replace(/<!--[^>]*-->/g, " ")
    .replace(/\r/g, "\n")
    .split("\n")
    .map((line) =>
      line
        .replace(/^\s*\|/, " ")
        .replace(/\|\s*$/, " ")
        .replace(/\|/g, " ")
        .replace(/\*\*/g, "")
        .replace(/^#{1,6}\s*/, "")
        .replace(/^-{3,}$/g, " ")
        .trim(),
    )
    .filter((line) => line.length > 0 && !/^---+$/.test(line))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

function toDateISO(d: string, m: string, y: string): string | null {
  const mm = MONTHS[m.toLowerCase()];
  if (!mm) return null;
  const dd = d.padStart(2, "0");
  return `${y}-${mm}-${dd}`;
}

function parseAmount(s: string): number {
  const v = parseFloat(s.replace(/[+\s]/g, "").replace(/\./g, "").replace(",", "."));
  return Number.isNaN(v) ? NaN : v;
}

function extractSummary(text: string) {
  const grab = (re: RegExp): number | null => {
    const m = text.match(re);
    return m ? parseAmount(m[1]) : null;
  };
  const initialBalance = grab(/Saldo Awal\/?Initial Balance\s*:?\s*([+-]?[\d.]+,\d{2})/i);
  const totalIncoming = grab(/Dana Masuk\/?Incoming Transactions?\s*:?\s*\+\s*([\d.]+,\d{2})/i);
  const totalOutgoing = grab(/Dana Keluar\/?Outgoing Transactions?\s*:?\s*(-)\s*([\d.]+,\d{2})/i);
  const closingBalance = grab(/Saldo Akhir\/?Closing Balance\s*:?\s*([+-]?[\d.]+,\d{2})/i);
  const accountNumber = text.match(/Nomor Rekening\/?Account Number\s*:?\s*(\d{6,})/i)?.[1] ?? null;
  const period = text.match(/Periode\/?Period\s*:?\s*(\d{1,2}\s+\w+\s+\d{4})\s*-\s*(\d{1,2}\s+\w+\s+\d{4})/i);
  let periodStart: string | null = null;
  let periodEnd: string | null = null;
  if (period) {
    const s = period[1].match(RE_DATE);
    const e = period[2].match(RE_DATE);
    if (s?.length === 4 && e?.length === 4) {
      periodStart = toDateISO(s[1], s[2], s[3]);
      periodEnd = toDateISO(e[1], e[2], e[3]);
    }
  }
  return {
    initialBalance,
    totalIncoming,
    totalOutgoing: totalOutgoing !== null ? -Math.abs(totalOutgoing ?? NaN) : null,
    closingBalance,
    accountNumber,
    periodStart,
    periodEnd,
  };
}

function cleanMerchant(detail: string): string | null {
  if (!detail) return null;
  // "ke WARTEG INDAH JAYA 2-HO 606415024114" -> "WARTEG INDAH JAYA"
  const keMatch = detail.match(/\bke\s+(.+)$/i);
  let name = keMatch ? keMatch[1] : detail;
  name = name
    .replace(/\b\d{8,}\b/g, " ") // VA / phone numbers
    .replace(/\b\d{1,3}(?:\.\d{3})*,\d{2}\b/g, " ") // stray amounts
    .replace(/[-–]+\s*[A-Za-z]*\s*$/g, (m) => (/-\s*(HO|POINT|KCP|KC|BRILINK|PLN)/i.test(m) ? " " : " ")) // keep meaningful suffixes trimmed below
    .replace(/\b\d{1,4}\b/g, " ")
    .replace(/\b(Jakarta|Bandung|Surabaya|Medan|Bekasi|Depok|Tangerang|Bogor|Semarang|Yogyakarta|Solo|Sidoarjo|Makassar|Palembang)(\s+(Pusat|Selatan|Utara|Timur|Barat))?\b/gi, " ")
    .replace(/\bID\b/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[-–\s]+|[-–\s]+$/g, "");
  if (!name || name.length < 3) return null;
  if (/^(transfer|bi fast|qris|edc|atm|vap|topup|top up|pembayaran|penarikan|setoran)/i.test(name)) return null;
  return name.toUpperCase();
}

function cleanRemarks(text: string): string {
  return text
    .replace(/\d{2}:\d{2}:\d{2}\s*(WIB|WITA|WIT)?/gi, " ")
    .replace(RE_SIGNED, " ")
    .replace(new RegExp(RE_AMOUNT.source, "g"), " ")
    .replace(/\b\d{8,}\b/g, " ")
    .replace(/[|*_#>`]/g, " ")
    .replace(/^-+$/g, " ")
    .replace(/\b(no|tanggal|keterangan|nominal \(?idr\)?|saldo \(?idr\)?|amount \(?idr\)?|balance \(?idr\)?|remarks|date)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

type Segment = { core: string; tail: string };

/** Split flat text at each time-anchor (inclusive); tail = text right after the
 * time anchor belonging to the same row (detail printed after time). */
function segmentByTime(flat: string): Segment[] {
  const segments: Segment[] = [];
  const re = new RegExp(RE_TIME.source, "gi");
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(flat)) !== null) {
    const core = flat.slice(last, m.index);
    const after = m.index + m[0].length;
    // tail: text after time until next date-anchor or seq-number start
    RE_DATE.lastIndex = after;
    const nextDate = RE_DATE.exec(flat);
    const tailEnd = nextDate ? nextDate.index : Math.min(after + 160, flat.length);
    segments.push({ core: core, tail: flat.slice(after, tailEnd) });
    last = tailEnd;
    re.lastIndex = tailEnd;
  }
  return segments.filter((s) => s.core.trim().length > 0);
}

function lastSignedBefore(text: string, endIdx: number): { raw: string; index: number } | null {
  const re = new RegExp(RE_SIGNED.source, "g");
  let found: { raw: string; index: number } | null = null;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    if (m.index >= endIdx) break;
    found = { raw: m[0], index: m.index };
  }
  return found;
}

export function parseMandiriStatement(rawText: string): StatementParseResult {
  const flat = flattenStatementText(rawText);
  const summary = extractSummary(flat);

  const segments = segmentByTime(flat);
  const rows: StatementRow[] = [];
  let currentDate: string | null = null;

  for (const seg of segments) {
    const timeMatch = seg.core.match(new RegExp(RE_TIME.source, "i"));
    const time = timeMatch ? `${timeMatch[1]} ${timeMatch[2].toUpperCase()}` : null;

    const signed = lastSignedBefore(seg.core, seg.core.length);
    if (!signed) continue; // fragment without amount -> header/noise
    const amount = parseAmount(signed.raw);
    if (Number.isNaN(amount)) continue;

    // balance = unsigned amount immediately preceding the signed amount
    const before = seg.core.slice(Math.max(0, signed.index - 40), signed.index);
    const balMatch = before.match(/(\d{1,3}(?:\.\d{3})*,\d{2})\s*$/);
    const balance = balMatch ? parseAmount(balMatch[1]) : null;

    const rest = (seg.core.slice(0, Math.max(0, signed.index - (balMatch ? balMatch[1].length : 0))) + " " + seg.tail);

    RE_DATE.lastIndex = 0;
    const dm = RE_DATE.exec(rest);
    if (dm && dm.length >= 4) {
      currentDate = toDateISO(dm[1], dm[2], dm[3]) ?? currentDate;
    }
    if (!currentDate) continue; // cannot attribute a date

    const seqMatch = rest.match(/(?:^|\s)(\d{1,3})\s+(?=[A-Za-z])/);
    const seq = seqMatch ? parseInt(seqMatch[1], 10) : null;

    const remarks = cleanRemarks(rest.replace(dm ? dm[0] : "", " ").replace(seqMatch ? seqMatch[0] : "", " "));
    if (!remarks || remarks.length < 2) continue;
    if (HEADER_NOISE.test(remarks)) continue;

    const merchant = cleanMerchant(remarks);
    rows.push({ date: currentDate, seq, remarks, detail: remarks, merchant, amount, balance, time });
  }

  // Balance-chain validation (order as parsed = chronological statement order)
  let breaks = 0;
  for (let i = 1; i < rows.length; i++) {
    const prev = rows[i - 1];
    const cur = rows[i];
    if (prev.balance != null && cur.balance != null) {
      if (Math.abs(prev.balance + cur.amount - cur.balance) > 0.5) breaks++;
    }
  }
  const balanceChainOk = rows.length > 1 && breaks === 0;

  let summaryMatch: boolean | null = null;
  if (summary.totalIncoming != null && summary.totalOutgoing != null && rows.length) {
    const inc = rows.filter((r) => r.amount > 0).reduce((a, r) => a + r.amount, 0);
    const out = rows.filter((r) => r.amount < 0).reduce((a, r) => a + r.amount, 0);
    summaryMatch =
      Math.abs(inc - summary.totalIncoming) < 1 && Math.abs(out - summary.totalOutgoing) < 1;
  }

  return { rows, balanceChainOk, balanceChainBreaks: breaks, summaryMatch, ...summary };
}
