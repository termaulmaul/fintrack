import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { enrichTransaction } from '../src/lib/transaction-enrichment.js';

const envFile = readFileSync(resolve(process.cwd(), '.env.local'), 'utf8');
const env: Record<string, string> = {};
envFile.split('\n').forEach(line => {
  const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
  if (match) {
    let value = match[2] || '';
    if (value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
    env[match[1]] = value;
  }
});
const supabase = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_PUBLISHABLE_KEY);

const DEFAULT_EXPENSE_CATEGORIES = [
  { id: "housing", name: "Housing & Rent", type: "expense", color: "#78716c", icon: "🏠" },
  { id: "shopping", name: "Shopping", type: "expense", color: "#ec4899", icon: "🛍️" },
  { id: "transfer", name: "Transfer Out", type: "expense", color: "#64748b", icon: "↗️" },
];

async function run() {
  const { data: txs, error: fetchErr } = await supabase.from('transactions').select('*');
  if (fetchErr) { console.error(fetchErr); return; }

  for (const tx of txs) {
    if ((tx.raw_remarks || '').toLowerCase().includes('laundry')) {
      const memTx = {
        id: tx.id,
        date: tx.date,
        type: tx.type,
        amount: tx.amount,
        category: tx.category,
        categorySource: 'unknown',
        description: tx.description,
        merchant: tx.merchant,
        paymentMethod: tx.payment_method,
        paymentChannel: tx.payment_channel,
        rawRemarks: tx.raw_remarks,
      };
      console.log("Raw TX:", JSON.stringify(memTx, null, 2));
      const enriched = enrichTransaction(memTx as any, DEFAULT_EXPENSE_CATEGORIES as any);
      console.log("Enriched Category:", enriched.category);
    }
  }
}
run();
