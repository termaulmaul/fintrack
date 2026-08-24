import { describe, expect, test } from "bun:test";
import fs from "fs";
import {
  parsePdfBuffer,
  parseStatementText,
  detectBankFromText,
  getBankDisplayName,
} from "./statement-parser";

describe("Statement Parser - Multi-Bank Support", () => {
  test("correctly detects bank types from statement headers", () => {
    expect(detectBankFromText("REKENING TAHAPAN BCA K C P CONDET MUTASI CR: 1.000.000")).toBe("bca");
    expect(detectBankFromText("LAPORAN TRANSAKSI FINANSIAL (E-STATEMENT BRI) BRImo")).toBe("bri");
    expect(detectBankFromText("REKENING KORAN S/N S01 TABUNGAN - RINCIAN TRANSAKSI SeaBank")).toBe("seabank");
    expect(detectBankFromText("PT Bank Mandiri (Persero) Tbk e-Statement Tabungan NOW")).toBe("mandiri");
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
