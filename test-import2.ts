import { financeRepository } from './src/repositories/financeRepository';
import { enrichTransaction } from './src/lib/transaction-enrichment';
import { supabase } from './src/lib/supabaseClient';

async function test() {
  // simulate categories from DB
  const { data: cats } = await supabase.from('categories').select('*');
  const categories = (cats || []).map((c: any) => ({ id: c.id, name: c.name, type: c.type }));

  // simulate PDF-parsed tx
  const raw = {
    id: "test-import-001",
    date: "2026-05-29",
    amount: 50000,
    type: "expense" as const,
    category: "other_exp",
    description: "TRANSFER KE BCA 123456",
    rawRemarks: "TRANSFER KE BCA 123456",
    source: "pdf-import" as const,
    confidence: 0.3,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const enriched = enrichTransaction(raw, categories);
  console.log("enriched category:", enriched.category);
  console.log("enriched categorySource:", (enriched as any).categorySource);
  console.log("enriched keys:", Object.keys(enriched));

  try {
    await financeRepository.importTransactions([enriched as any], "admin");
    console.log("SUCCESS");
    // cleanup
    await supabase.from('transactions').delete().eq('id', 'test-import-001').eq('owner', 'admin');
  } catch (err: any) {
    console.error("FAIL:", err.message || err);
  }
}
test();
