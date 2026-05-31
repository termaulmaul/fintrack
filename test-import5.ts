import { financeRepository } from './src/repositories/financeRepository';
import { enrichTransaction } from './src/lib/transaction-enrichment';
import { supabase } from './src/lib/supabaseClient';

async function test() {
  const { data: cats } = await supabase.from('categories').select('*');
  const categories = (cats || []).map((c: any) => ({ id: c.id, name: c.name, type: c.type }));

  // Simulate a large batch like real PDF import
  const txs = [];
  for (let i = 0; i < 50; i++) {
    const raw = {
      id: `batch-test-${i}`,
      date: "2026-05-15",
      amount: 10000 + i * 100,
      type: "expense" as const,
      category: i % 3 === 0 ? "other_exp" : i % 3 === 1 ? "food" : "transport",
      description: i % 3 === 0 ? "random stuff" : i % 3 === 1 ? "ALFAMART belanja" : "GRAB ride",
      rawRemarks: "test",
      source: "pdf-import" as const,
      confidence: 0.5,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    txs.push(enrichTransaction(raw, categories));
  }

  try {
    await financeRepository.importTransactions(txs as any[], "admin");
    console.log("BATCH SUCCESS: ", txs.length, "rows");
    // cleanup
    const ids = txs.map(t => t.id!);
    await supabase.from('transactions').delete().eq('owner', 'admin').in('id', ids);
  } catch (err: any) {
    console.error("BATCH FAIL:", err.message || err);
    console.error("Full error:", err);
  }
}
test();
