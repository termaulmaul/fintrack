import { financeRepository } from './src/repositories/financeRepository';
import { enrichTransaction } from './src/lib/transaction-enrichment';
import { supabase } from './src/lib/supabaseClient';

async function test() {
  const { data: cats } = await supabase.from('categories').select('*');
  const categories = (cats || []).map((c: any) => ({ id: c.id, name: c.name, type: c.type }));

  // simulate various types from PDF parser
  const samples = [
    { desc: "TRANSFER KE BCA 123456", amount: -50000, cat: "transfer" },
    { desc: "BIAYA ADMINISTRASI", amount: -6500, cat: "fees" },
    { desc: "PEMBAYARAN QR KE ALFAMART", amount: -25000, cat: "shopping" },
    { desc: "GAJI BULAN MEI", amount: 5000000, cat: "salary" },
    { desc: "random unknown desc", amount: -10000, cat: "other_exp" },
    { desc: "PENARIKAN TUNAI ATM", amount: -500000, cat: "cash" },
  ];

  const txs = samples.map((s, i) => {
    const type = s.amount >= 0 ? "income" : "expense";
    return enrichTransaction({
      id: `test-batch-${i}`,
      date: "2026-05-29",
      amount: Math.abs(s.amount),
      type: type as "income" | "expense",
      category: s.cat,
      description: s.desc,
      rawRemarks: s.desc,
      source: "pdf-import" as const,
      confidence: 0.3,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }, categories);
  });

  console.log("Categories after enrichment:");
  txs.forEach((t) => console.log(`  ${t.description}: category=${t.category}, src=${(t as any).categorySource}`));

  try {
    await financeRepository.importTransactions(txs as any[], "admin");
    console.log("ALL SUCCESS");
    // cleanup
    const ids = txs.map(t => t.id!);
    await supabase.from('transactions').delete().eq('owner', 'admin').in('id', ids);
  } catch (err: any) {
    console.error("FAIL:", err.message || err);
  }
}
test();
