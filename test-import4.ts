import { supabase } from './src/lib/supabaseClient';

// Simulate what toTransactionRow produces from enriched data WITHOUT userId set
// This simulates if { ...x, userId: owner } fails somehow

const tx = {
  id: "test-nouserid-001",
  date: "2026-05-29",
  type: "expense",
  amount: 50000,
  category: "other_exp",
  description: "test no userId",
  source: "pdf-import",
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

// toTransactionRow maps userId → owner. If userId is undefined...
function toTransactionRow(tx: any) {
  return {
    id: tx.id,
    owner: tx.userId,  // if undefined → null → violates NOT NULL
    date: tx.date,
    type: tx.type,
    amount: tx.amount,
    category: tx.category,
    description: tx.description,
    source: tx.source,
    created_at: tx.createdAt,
    updated_at: tx.updatedAt,
  };
}

async function test() {
  // With userId
  const withOwner = toTransactionRow({ ...tx, userId: "admin" });
  console.log("with owner:", withOwner.owner);

  // Without userId (if enrichTransaction strips it or something)
  const withoutOwner = toTransactionRow(tx);
  console.log("without owner:", withoutOwner.owner);

  const { error } = await supabase.from('transactions').upsert(withoutOwner, { onConflict: 'id,owner' });
  if (error) console.error("ERROR:", error);
  else console.log("SUCCESS (unexpected)");
}
test();
