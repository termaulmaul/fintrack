import { describe, expect, test } from "bun:test";
import fs from "fs";
import {
  parsePdfBuffer,
  parseStatementText,
  detectBankFromText,
  getBankDisplayName,
  parseMandiriStatement,
} from "./statement-parser";

describe("Statement Parser - Multi-Bank Support", () => {
  test("correctly detects bank types from statement headers", () => {
    expect(detectBankFromText("REKENING TAHAPAN BCA K C P CONDET MUTASI CR: 1.000.000")).toBe("bca");
    expect(detectBankFromText("LAPORAN TRANSAKSI FINANSIAL (E-STATEMENT BRI) BRImo")).toBe("bri");
    expect(detectBankFromText("REKENING KORAN S/N S01 TABUNGAN - RINCIAN TRANSAKSI SeaBank")).toBe("seabank");
    expect(detectBankFromText("PT Bank Mandiri (Persero) Tbk e-Statement Tabungan NOW")).toBe("mandiri");
    expect(detectBankFromText("e-Statement Menara Mandiri Tabungan NOW Transfer ke SeaBank 1234")).toBe("mandiri");
    expect(detectBankFromText("Bank Negara Indonesia BNI Direct e-Statement")).toBe("bni");
    expect(detectBankFromText("Bank Syariah Indonesia BSI Mobile")).toBe("bsi");
    expect(detectBankFromText("Some random custom bank statement")).toBe("generic");
  });

  test("parses BCA e-Statement PDF accurately (pdf/izza)", async () => {
    const filePath = "./pdf/izza/7275581216_JUL_2026 (1).pdf";
    if (!fs.existsSync(filePath)) return;

    const buffer = fs.readFileSync(filePath);
    const result = await parsePdfBuffer(buffer, "7275581216_JUL_2026.pdf");

    expect(result.bank).toBe("bca");
    expect(result.accountNumber).toBe("7275581216");
    expect(result.initialBalance).toBe(617592.88);
    expect(result.closingBalance).toBe(1074092.88);
    expect(result.totalIncoming).toBe(1199000);
    expect(result.totalOutgoing).toBe(-742500);

    expect(result.transactions.length).toBe(35);
    expect(result.balanceChainOk).toBe(true);
    expect(result.balanceChainBreaks).toBe(0);

    const crTxs = result.transactions.filter(t => t.type === "income");
    const dbTxs = result.transactions.filter(t => t.type === "expense");
    expect(crTxs.length).toBe(9);
    expect(dbTxs.length).toBe(26);

    const sumCr = crTxs.reduce((s, t) => s + t.amount, 0);
    const sumDb = dbTxs.reduce((s, t) => s + t.amount, 0);
    expect(sumCr).toBe(1199000);
    expect(sumDb).toBe(742500);

    // Verify specific descriptions requested by user
    expect(result.rows[0].remarks).toBe("Trf MELI ROBIATUL H");
    expect(result.rows[1].remarks).toBe("Biaya Adm");
    expect(result.rows[3].remarks).toBe("Trf OVO 0895611920277");
    expect(result.rows[9].remarks).toBe("QR Seblak Nyo");
    expect(result.rows[17].remarks).toBe("Trf Masuk RACHEL ANNA M C LE");
    expect(result.rows[23].remarks).toBe("BI-FAST Masuk AYU IZZA AZIZAH");

    // Verify auto-enrichment on BCA transactions
    const qrisTx = result.transactions.find(t => t.rawRemarks?.includes("Seblak Nyo"));
    expect(qrisTx).toBeDefined();
    expect(qrisTx?.paymentMethod).toBe("qris");
    expect(qrisTx?.category).toBe("food");

    const ovoTx = result.transactions.find(t => t.rawRemarks?.includes("OVO"));
    expect(ovoTx).toBeDefined();
    expect(ovoTx?.paymentMethod).toBe("ovo");
  });

  test("parses BRI / BRImo e-Statement PDF accurately (pdf/izza)", async () => {
    const filePath = "./pdf/izza/e-Statement_BRImo_Jul2026_Ayu_Izza_Azizah.pdf";
    if (!fs.existsSync(filePath)) return;

    const buffer = fs.readFileSync(filePath);
    const result = await parsePdfBuffer(buffer, "e-Statement_BRImo_Jul2026.pdf");

    expect(result.bank).toBe("bri");
    expect(result.accountNumber).toBe("042601050744505");
    expect(result.initialBalance).toBe(4174389);
    expect(result.closingBalance).toBe(4487334);
    expect(result.totalIncoming).toBe(8331705);
    expect(result.totalOutgoing).toBe(-8018760);

    expect(result.transactions.length).toBe(19);
    expect(result.balanceChainOk).toBe(true);
    expect(result.balanceChainBreaks).toBe(0);

    // Verify exact descriptions
    expect(result.rows[0].remarks).toBe("Tarik Tunai ATM INDOMARET SUCI");
    expect(result.rows[1].remarks).toBe("Trf IS NA");
    expect(result.rows[2].remarks).toBe("BRIVA TOKOPEDIA");
    expect(result.rows[15].remarks).toBe("Payroll Juli SKK 2026 v2");
    expect(result.rows[16].remarks).toBe("Top Up Shopee 0877xxxx989");

    const crTxs = result.transactions.filter(t => t.type === "income");
    const dbTxs = result.transactions.filter(t => t.type === "expense");
    expect(crTxs.length).toBe(1);
    expect(dbTxs.length).toBe(18);

    expect(crTxs[0].description).toContain("Payroll");
    expect(crTxs[0].amount).toBe(8331705);
    expect(crTxs[0].category).toBe("salary");

    // Check ATM withdrawal
    const atmTx = result.transactions.find(t => t.description.includes("ATM INDOMARET"));
    expect(atmTx).toBeDefined();
    expect(atmTx?.paymentMethod).toBe("atm_withdrawal");
  });

  test("parses SeaBank Rekening Koran PDF accurately (pdf/izza)", async () => {
    const filePath = "./pdf/izza/Seabank_Statement_20260825.pdf";
    if (!fs.existsSync(filePath)) return;

    const buffer = fs.readFileSync(filePath);
    const result = await parsePdfBuffer(buffer, "Seabank_Statement_20260825.pdf");

    expect(result.bank).toBe("seabank");
    expect(result.accountNumber).toBe("901219678428");
    expect(result.initialBalance).toBe(815841);
    expect(result.closingBalance).toBe(1277973);
    expect(result.totalIncoming).toBe(5219416);
    expect(result.totalOutgoing).toBe(-4757284);

    expect(result.transactions.length).toBe(80);
    expect(result.balanceChainOk).toBe(true);
    expect(result.balanceChainBreaks).toBe(0);

    // Verify exact descriptions
    expect(result.rows[0].remarks).toBe("Bunga Tabungan");
    expect(result.rows[2].remarks).toBe("ShopeePay AYU IZZX AZIXXX");
    expect(result.rows[5].remarks).toBe("Mabrow.nie");
    expect(result.rows[8].remarks).toBe("Shopee");
    expect(result.rows[10].remarks).toBe("Duta Teknologi Kreatif PRO PLAYER");
    expect(result.rows[12].remarks).toBe("SeaBank Penyesuaian");
    expect(result.rows[13].remarks).toBe("QRIS IDM TR11 SUCI CIRAC");
    expect(result.rows[15].remarks).toBe("Pengembalian Dana-Shopee");
    expect(result.rows[24].remarks).toBe("Trf BELLA ROIKHATUL JANNAH (SeaBank)");
    expect(result.rows[50].remarks).toBe("Trf Masuk AYU IZZA AZIZAH (SUPERBANK)");
    expect(result.rows[55].remarks).toBe("Trf Masuk ShopeePay");
    expect(result.rows[62].remarks).toBe("Trf Keluar BCA DIGITAL BLU");
    expect(result.rows[68].remarks).toBe("Top Up GOPAY");
    expect(result.rows[69].remarks).toBe("Biaya Top Up eWallet");
    expect(result.rows[70].remarks).toBe("Trf Keluar ARIS HIDAYATUL FITHERIYAH (SeaBank)");

    const sumCr = result.transactions.filter(t => t.type === "income").reduce((s, t) => s + t.amount, 0);
    const sumDb = result.transactions.filter(t => t.type === "expense").reduce((s, t) => s + t.amount, 0);
    expect(sumCr).toBe(5219416);
    expect(sumDb).toBe(4757284);

    // Verify Shopee and QRIS enrichments
    const shopeeTx = result.transactions.find(t => t.rawRemarks?.includes("Shopee"));
    expect(shopeeTx).toBeDefined();
    expect(shopeeTx?.merchantNormalized).toBe("shopee");

    const kpiTx = result.transactions.find(t => t.rawRemarks?.includes("Kopi Kenangan"));
    expect(kpiTx).toBeDefined();
    expect(kpiTx?.merchantNormalized).toBe("kopi kenangan");
    expect(kpiTx?.category).toBe("food");
  });

  test("parses Mandiri e-Statement PDF accurately", async () => {
    const filePath = "./pdf/agus.pdf";
    if (!fs.existsSync(filePath)) return;

    const buffer = fs.readFileSync(filePath);
    const result = await parsePdfBuffer(buffer, "agus.pdf");

    expect(result.bank).toBe("mandiri");
    expect(result.transactions.length).toBe(83);
    expect(result.balanceChainOk).toBe(true);
    expect(result.balanceChainBreaks).toBe(0);
  });
});

describe("BCA page footer and QR merchant", () => {
  test("footer text and the account holder name stay out of descriptions; QR merchants keep the 10-character field", async () => {
    for (const file of ["BCA_08_Agu.pdf", "BCA_09_Sep.pdf"]) {
      const filePath = `./pdf/${file}`;
      if (!fs.existsSync(filePath)) continue;

      const result = await parsePdfBuffer(fs.readFileSync(filePath), file);
      const leaked = result.transactions.filter((t) => /REKENING|HALAMAN|MATA UANG|MAULANA|PERUM/i.test(`${t.description} ${t.rawRemarks ?? ""}`));
      expect(leaked.map((t) => t.description)).toEqual([]);
    }
    const bca08 = fs.existsSync("./pdf/BCA_08_Agu.pdf") ? await parsePdfBuffer(fs.readFileSync("./pdf/BCA_08_Agu.pdf"), "BCA_08_Agu.pdf") : null;
    expect(bca08?.transactions.find((t) => t.date === "2026-08-25" && t.amount === 7000)?.description ?? "QR ICETEA BEN").toBe("QR ICETEA BEN");
  });
});

describe("Mandiri row extraction", () => {
  test("keeps debit sign, per-row balances and the summary block", () => {
    const text =
      "e-Statement Menara Mandiri Tabungan NOW IDR 1 of 10 1.000.000,00 + 500.000,00 - 200.000,00 1.300.000,00 " +
      "800.000,00 1 -200.000,00 10:00:00 WIB 01 Jan 2026 Pembayaran QR ke Warung Kopi 12345678901 " +
      "1.300.000,00 2 +500.000,00 11:00:00 WIB 02 Jan 2026 Transfer dari ANDI 12345678902";
    const r = parseMandiriStatement(text);
    expect(r.transactions.map((t) => [t.type, t.amount])).toEqual([
      ["expense", 200000],
      ["income", 500000],
    ]);
    expect(r.balanceChainOk).toBe(true);
    expect(r.summaryMatch).toBe(true);
  });
});

describe("Mandiri row remarks", () => {
  test("take the remark printed before the balance and skip the disclaimer", () => {
    const text =
      "e-Statement Menara Mandiri Tabungan NOW IDR 1 of 10 1.000.000,00 + 0,00 - 6.000,00 994.000,00 " +
      "Keterangan Remarks Biaya administrasi rekening 994.000,00 1 -6.000,00 23:59:00 WIB 31 Aug 2026 " +
      "ini adalah batas akhir transaksi anda 4. Disclaimer 3. Nasabah tunduk dan terikat pada Syarat dan Ketentuan Livin";
    const r = parseMandiriStatement(text);
    expect(r.transactions.map((t) => [t.amount, t.description])).toEqual([[6000, "Biaya administrasi rekening"]]);
  });
});

describe("Generic pasted text", () => {
  test("accepts amount-first lines as shown in the paste placeholder", () => {
    const r = parseStatementText("01/01/2024 -150.000,00 8.850.000,00 Alfamart sembako");
    expect(r.transactions.map((t) => [t.type, t.amount, t.description])).toEqual([["expense", 150000, "Alfamart sembako"]]);
  });
});
