import { describe, expect, it } from "bun:test";
import { inferCategory, inferPaymentMethod, parseTransactionDescription } from "./transaction-enrichment";

const CATEGORIES = [
  { id: "fees", name: "Bank Fees", type: "expense" as const },
  { id: "bills", name: "Bills & Utilities", type: "expense" as const },
  { id: "cash", name: "Cash Withdrawal", type: "expense" as const },
  { id: "cat-1777480324362", name: "Debit Transactions", type: "expense" as const },
  { id: "education", name: "Education", type: "expense" as const },
  { id: "entertainment", name: "Entertainment", type: "expense" as const },
  { id: "food", name: "Food & Groceries", type: "expense" as const },
  { id: "health", name: "Health", type: "expense" as const },
  { id: "other_exp", name: "Other", type: "expense" as const },
  { id: "shopping", name: "Shopping", type: "expense" as const },
  { id: "subscriptions", name: "Subscriptions", type: "expense" as const },
  { id: "transfer", name: "Transfer Out", type: "expense" as const },
  { id: "transport", name: "Transport", type: "expense" as const },
  { id: "bonus", name: "Bonus", type: "income" as const },
  { id: "cashback", name: "Cashback", type: "income" as const },
  { id: "other_inc", name: "Other Income", type: "income" as const },
  { id: "refund", name: "Refund", type: "income" as const },
  { id: "salary", name: "Salary", type: "income" as const },
  { id: "sales", name: "Sales", type: "income" as const },
  { id: "transfer_in", name: "Transfer In", type: "income" as const },
];

describe("transaction enrichment parser", () => {
  it("parses QRIS GoPay Tokopedia", () => {
    const res = parseTransactionDescription("QRIS GOPAY TOKOPEDIA");
    expect(res.merchant).toBe("Tokopedia");
    expect(res.paymentMethod).toBe("qris");
    expect(res.paymentChannel).toBe("GoPay");
  });

  it("parses ShopeePay Shopee", () => {
    const res = parseTransactionDescription("ShopeePay merchant payment");
    expect(res.merchant).toBe("Shopee");
    expect(res.paymentMethod).toBe("unknown");
  });

  it("parses BCA VA Tokopedia", () => {
    const res = parseTransactionDescription("TOKOPEDIA VA BCA");
    expect(res.merchant).toBe("Tokopedia");
    expect(res.paymentMethod).toBe("bank_transfer");
    expect(res.paymentChannel).toBe("BCA");
  });

  it("parses DANA QRIS Alfamart", () => {
    const res = parseTransactionDescription("DANA QRIS ALFAMART");
    expect(res.merchant).toBe("Alfamart");
    expect(res.paymentMethod).toBe("qris");
  });

  it("parses OVO Grab", () => {
    const res = parseTransactionDescription("OVO CASH GRAB");
    expect(res.merchant).toBe("Grab");
    expect(res.paymentMethod).toBe("ovo");
  });

  it("parses debit card indomaret", () => {
    const res = parseTransactionDescription("DB CRD 1234 INDOMARET");
    expect(res.merchant).toBe("Indomaret");
    expect(res.paymentMethod).toBe("debit_card");
  });

  it("parses credit card netflix", () => {
    const res = parseTransactionDescription("CR CRD NETFLIX.COM");
    expect(res.merchant).toBe("Netflix");
    expect(res.paymentMethod).toBe("credit_card");
  });

  it("parses apple subscription", () => {
    const res = parseTransactionDescription("APPLE.COM/BILL");
    expect(res.merchant).toBe("Apple");
    expect(res.paymentMethod).toBe("unknown");
  });

  it("parses google payment", () => {
    const res = parseTransactionDescription("GOOGLE PAYMENT");
    expect(res.merchant).toBe("Google");
    expect(res.paymentMethod).toBe("unknown");
  });

  it("parses bi-fast transfer", () => {
    const res = parseTransactionDescription("BI-FAST BRI KE BCA");
    expect(res.paymentMethod).toBe("bank_transfer");
    expect(res.paymentChannel).toBe("BRI");
  });

  it("infers EDC as debit_card", () => {
    const res = inferPaymentMethod("Transaksi di EDC X762 ALFAMART KS TUB...");
    expect(res.value).toBe("debit_card");
  });

  it("infers EDC indomaret as debit_card", () => {
    const res = inferPaymentMethod("Transaksi di EDC INDOMARET TCPY SPBU ...");
    expect(res.value).toBe("debit_card");
  });

  it("infers pembayaran qr as qris", () => {
    const res = inferPaymentMethod("Pembayaran QR ke TOKO SEMBAKO ALZA...");
    expect(res.value).toBe("qris");
  });

  it("infers pembayaran qr ke merchant as qris", () => {
    const res = inferPaymentMethod("Pembayaran QR ke AlwiMewing Store...");
    expect(res.value).toBe("qris");
  });

  it("infers transfer bi fast as bank_transfer", () => {
    const res = inferPaymentMethod("Transfer BI Fast Dari BRI AKMAL FIKRI...");
    expect(res.value).toBe("bank_transfer");
  });

  it("infers transfer antar mandiri as bank_transfer", () => {
    const res = inferPaymentMethod("Transfer antar Mandiri DARI ESPAY DEBIT ...");
    expect(res.value).toBe("bank_transfer");
  });

  it("treats bank institution text as not merchant", () => {
    const res = parseTransactionDescription("PT Bank Mandiri (Persero) Tbk...");
    expect(res.merchant).toBe(null);
  });

  it("parses generic transfer to person", () => {
    const res = parseTransactionDescription("TRANSFER FROM JOHN DOE");
    expect(res.paymentMethod).toBe("bank_transfer");
    expect(res.counterparty).toContain("JOHN DOE");
  });

  it("handles unknown messy description", () => {
    const res = parseTransactionDescription("??? xxyyzz random ###");
    expect(res.parserConfidence).toBe("low");
    expect(res.paymentMethod).toBe("unknown");
  });

  it("category infers entertainment from XXI", () => {
    const parsed = parseTransactionDescription("Transaksi di EDC BOTANI XXI Bogor (Kab) ID");
    const cat = inferCategory({ type: "expense", description: "Transaksi di EDC BOTANI XXI Bogor (Kab) ID" }, CATEGORIES, parsed);
    expect(cat.categoryId).toBe("entertainment");
  });

  it("category infers food from EDC alfamart", () => {
    const parsed = parseTransactionDescription("Transaksi di EDC ALFAMART KS TUB...");
    const cat = inferCategory({ type: "expense", description: "Transaksi di EDC ALFAMART KS TUB..." }, CATEGORIES, parsed);
    expect(cat.categoryId).toBe("food");
  });

  it("category infers transport when SPBU present", () => {
    const parsed = parseTransactionDescription("Transaksi di EDC INDOMARET TCPY SPBU...");
    const cat = inferCategory({ type: "expense", description: "Transaksi di EDC INDOMARET TCPY SPBU..." }, CATEGORIES, parsed);
    expect(cat.categoryId).toBe("transport");
  });

  it("category infers food for toko sembako", () => {
    const parsed = parseTransactionDescription("Pembayaran QR ke TOKO SEMBAKO ALZA...");
    const cat = inferCategory({ type: "expense", description: "Pembayaran QR ke TOKO SEMBAKO ALZA..." }, CATEGORIES, parsed);
    expect(cat.categoryId).toBe("food");
  });

  it("category infers shopping for generic store", () => {
    const parsed = parseTransactionDescription("Pembayaran QR ke AlwiMewing Store");
    const cat = inferCategory({ type: "expense", description: "Pembayaran QR ke AlwiMewing Store" }, CATEGORIES, parsed);
    expect(cat.categoryId).toBe("shopping");
  });

  it("category infers subscriptions from netflix", () => {
    const parsed = parseTransactionDescription("NETFLIX.COM");
    const cat = inferCategory({ type: "expense", description: "NETFLIX.COM" }, CATEGORIES, parsed);
    expect(cat.categoryId).toBe("subscriptions");
  });

  it("category infers bills from telkomsel", () => {
    const parsed = parseTransactionDescription("TELKOMSEL PULSA");
    const cat = inferCategory({ type: "expense", description: "TELKOMSEL PULSA" }, CATEGORIES, parsed);
    expect(cat.categoryId).toBe("bills");
  });

  it("category infers transfer out and transfer in", () => {
    const outParsed = parseTransactionDescription("Transfer BI Fast ke BCA");
    const out = inferCategory({ type: "expense", description: "Transfer BI Fast ke BCA" }, CATEGORIES, outParsed);
    expect(out.categoryId).toBe("transfer");
    const inParsed = parseTransactionDescription("Transfer BI Fast Dari BRI AKMAL");
    const incoming = inferCategory({ type: "income", description: "Transfer BI Fast Dari BRI AKMAL" }, CATEGORIES, inParsed);
    expect(incoming.categoryId).toBe("transfer_in");
  });

  it("category income salary/cashback/refund", () => {
    expect(inferCategory({ type: "income", description: "GAJI APRIL" }, CATEGORIES, parseTransactionDescription("GAJI APRIL")).categoryId).toBe("salary");
    expect(inferCategory({ type: "income", description: "Transfer Payroll0626 PT MAJU JAYA" }, CATEGORIES, parseTransactionDescription("Transfer Payroll0626 PT MAJU JAYA")).categoryId).toBe("salary");
    expect(inferCategory({ type: "income", description: "Payroll0626" }, CATEGORIES, parseTransactionDescription("Payroll0626")).categoryId).toBe("salary");
    expect(inferCategory({ type: "income", description: "Gaji0626" }, CATEGORIES, parseTransactionDescription("Gaji0626")).categoryId).toBe("salary");
    expect(inferCategory({ type: "income", description: "Cashback QRIS" }, CATEGORIES, parseTransactionDescription("Cashback QRIS")).categoryId).toBe("cashback");
    expect(inferCategory({ type: "income", description: "Refund Shopee" }, CATEGORIES, parseTransactionDescription("Refund Shopee")).categoryId).toBe("refund");
  });


  it("category fallback unknown", () => {
    expect(inferCategory({ type: "expense", description: "xxx yyy zzz" }, CATEGORIES, parseTransactionDescription("xxx yyy zzz")).categoryId).toBe("other_exp");
    expect(inferCategory({ type: "income", description: "xxx yyy zzz" }, CATEGORIES, parseTransactionDescription("xxx yyy zzz")).categoryId).toBe("other_inc");
  });

  it("parses Indonesian QRIS merchants and infers categories accurately", () => {
    // FamilyMart FMI
    const fmiParsed = parseTransactionDescription("Pembayaran QR ke FMI GROGOL 605152685149");
    expect(fmiParsed.merchant).toBe("FamilyMart");
    expect(inferCategory({ type: "expense", description: "Pembayaran QR ke FMI GROGOL 605152685149" }, CATEGORIES, fmiParsed).categoryId).toBe("food");

    // Indonesian Warung / Street Food
    const warungParsed = parseTransactionDescription("Pembayaran QR ke Wr Nasi Umi Nyai 603460326311");
    expect(inferCategory({ type: "expense", description: "Pembayaran QR ke Wr Nasi Umi Nyai 603460326311" }, CATEGORIES, warungParsed).categoryId).toBe("food");

    // Indonesian Cell / Pulsa Konter
    const cellParsed = parseTransactionDescription("Pembayaran QR ke JAVA CELL SUKAHATI 601067789602");
    expect(inferCategory({ type: "expense", description: "Pembayaran QR ke JAVA CELL SUKAHATI 601067789602" }, CATEGORIES, cellParsed).categoryId).toBe("bills");

    // Indonesian Bank Fee
    const feeParsed = parseTransactionDescription("Biaya administrasi kartu debit");
    expect(inferCategory({ type: "expense", description: "Biaya administrasi kartu debit" }, CATEGORIES, feeParsed).categoryId).toBe("fees");

    // Indonesian Martabak & Kebab
    const martabakParsed = parseTransactionDescription("Pembayaran QR ke MARTABAK S'JUNJUNG JAYA");
    expect(inferCategory({ type: "expense", description: "Pembayaran QR ke MARTABAK S'JUNJUNG JAYA" }, CATEGORIES, martabakParsed).categoryId).toBe("food");

    // Indonesian Kebab
    const kebabParsed = parseTransactionDescription("Pembayaran QR ke AROFAH KEBAB 0397 605154116247");
    expect(inferCategory({ type: "expense", description: "Pembayaran QR ke AROFAH KEBAB 0397 605154116247" }, CATEGORIES, kebabParsed).categoryId).toBe("food");

    // Indonesian Dimsum
    const dimsumParsed = parseTransactionDescription("Pembayaran QR ke DIMSUM_BENHIL 605147127546");
    expect(inferCategory({ type: "expense", description: "Pembayaran QR ke DIMSUM_BENHIL 605147127546" }, CATEGORIES, dimsumParsed).categoryId).toBe("food");

    // Indonesian Electronics & Gadget Retailers
    const erafoneParsed = parseTransactionDescription("Transaksi di EDC ERAFONE SENAYAN CITY MALLJakarta PusatID");
    expect(erafoneParsed.merchant).toBe("Erafone");
    expect(inferCategory({ type: "expense", description: "Transaksi di EDC ERAFONE SENAYAN CITY MALLJakarta PusatID" }, CATEGORIES, erafoneParsed).categoryId).toBe("shopping");

    const urbanParsed = parseTransactionDescription("Transaksi di EDC URBAN REPUBLIC SENAYAN CIJakarta PusatID");
    expect(urbanParsed.merchant).toBe("Urban Republic");
    expect(inferCategory({ type: "expense", description: "Transaksi di EDC URBAN REPUBLIC SENAYAN CIJakarta PusatID" }, CATEGORIES, urbanParsed).categoryId).toBe("shopping");

    const iboxParsed = parseTransactionDescription("Pembayaran QR ke IBOX GRAND INDONESIA");
    expect(iboxParsed.merchant).toBe("iBox");
    expect(inferCategory({ type: "expense", description: "Pembayaran QR ke IBOX GRAND INDONESIA" }, CATEGORIES, iboxParsed).categoryId).toBe("shopping");

    const iphoneParsed = parseTransactionDescription("Transfer ke BANK MANDIRI FLIPTECH LENTERA INS 1570006217393 16 pro");
    expect(inferCategory({ type: "expense", description: "Transfer ke BANK MANDIRI FLIPTECH LENTERA INS 1570006217393 16 pro" }, CATEGORIES, iphoneParsed).categoryId).toBe("shopping");
  });
});

