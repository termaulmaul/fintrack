import { createClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';
import { readFileSync } from 'fs';
import { resolve } from 'path';

// Import transaction enrichment logic
import { enrichTransaction } from '../src/lib/transaction-enrichment.js';

// Parse .env.local manually since we are running via CLI
const envFile = readFileSync(resolve(process.cwd(), '.env.local'), 'utf8');
const env: Record<string, string> = {};
envFile.split('\n').forEach(line => {
  const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
  if (match) {
    const key = match[1];
    let value = match[2] || '';
    if (value.startsWith('"') && value.endsWith('"')) {
      value = value.slice(1, -1);
    }
    env[key] = value;
  }
});

const supabaseUrl = env.VITE_SUPABASE_URL;
const supabaseKey = env.VITE_SUPABASE_PUBLISHABLE_KEY;

if (!supabaseUrl || !supabaseKey) {
  console.error("Missing Supabase credentials in .env.local");
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey);

const DEFAULT_EXPENSE_CATEGORIES = [
  { id: "food", name: "Food & Groceries", type: "expense", color: "#f97316", icon: "🍔" },
  { id: "transport", name: "Transport", type: "expense", color: "#3b82f6", icon: "🚗" },
  { id: "bills", name: "Bills & Utilities", type: "expense", color: "#8b5cf6", icon: "⚡" },
  { id: "shopping", name: "Shopping", type: "expense", color: "#ec4899", icon: "🛍️" },
  { id: "health", name: "Health", type: "expense", color: "#10b981", icon: "💊" },
  { id: "subscriptions", name: "Subscriptions", type: "expense", color: "#6366f1", icon: "📱" },
  { id: "transfer", name: "Transfer Out", type: "expense", color: "#64748b", icon: "↗️" },
  { id: "fees", name: "Bank Fees", type: "expense", color: "#ef4444", icon: "💳" },
  { id: "cash", name: "Cash Withdrawal", type: "expense", color: "#a78bfa", icon: "💵" },
  { id: "ewallet", name: "E-Wallet Topup", type: "expense", color: "#14b8a6", icon: "📱" },
  { id: "entertainment", name: "Entertainment", type: "expense", color: "#f59e0b", icon: "🎮" },
  { id: "education", name: "Education", type: "expense", color: "#06b6d4", icon: "📚" },
  { id: "laundry", name: "Laundry", type: "expense", color: "#0ea5e9", icon: "🧺" },
  { id: "travel", name: "Travel", type: "expense", color: "#f472b6", icon: "✈️" },
  { id: "housing", name: "Housing & Rent", type: "expense", color: "#78716c", icon: "🏠" },
  { id: "other_exp", name: "Other", type: "expense", color: "#6b7280", icon: "📦" },
];
const DEFAULT_INCOME_CATEGORIES = [
  { id: "salary", name: "Salary", type: "income", color: "#22c55e", icon: "💼" },
  { id: "transfer_in", name: "Transfer In", type: "income", color: "#84cc16", icon: "↙️" },
  { id: "cashback", name: "Cashback", type: "income", color: "#fbbf24", icon: "💰" },
  { id: "refund", name: "Refund", type: "income", color: "#34d399", icon: "↩️" },
  { id: "sales", name: "Sales", type: "income", color: "#38bdf8", icon: "🛒" },
  { id: "bonus", name: "Bonus", type: "income", color: "#a3e635", icon: "🎁" },
  { id: "other_inc", name: "Other Income", type: "income", color: "#4ade80", icon: "💡" },
];

const ALL_DEFAULT_CATEGORIES = [...DEFAULT_EXPENSE_CATEGORIES, ...DEFAULT_INCOME_CATEGORIES];

async function run() {
  console.log("Fetching transactions...");
  const { data: txs, error } = await supabase.from('transactions').select('*');
  
  if (error) {
    console.error("Error fetching transactions:", error);
    return;
  }
  console.log(`Found ${txs.length} transactions.`);

  const owner = "admin"; // Default fallback owner

  console.log("Upserting new default categories...");
  const catPayload = ALL_DEFAULT_CATEGORIES.map(x => ({
    id: x.id,
    owner: owner,
    name: x.name,
    type: x.type,
    color: x.color,
    icon: x.icon,
  }));

  const { error: catErr } = await supabase.from('categories').upsert(catPayload, { onConflict: 'id,owner' });
  if (catErr) {
    console.error("Error upserting categories:", catErr);
    return;
  }
  console.log("Categories updated.");

  console.log("Re-enriching transactions...");
  const updatedTxs = [];
  for (const tx of txs) {
    const memTx = {
      id: tx.id,
      date: tx.date,
      type: tx.type,
      amount: tx.amount,
      category: '', // Force empty so it re-infers
      categorySource: 'unknown',
      description: tx.description,
      merchant: tx.merchant,
      paymentMethod: tx.payment_method,
      paymentChannel: tx.payment_channel,
      rawRemarks: tx.raw_remarks,
    };
    
    const enriched = enrichTransaction(memTx as any, ALL_DEFAULT_CATEGORIES as any);
    
    // Map back to DB row while preserving all original columns
    updatedTxs.push({
      ...tx,
      category: enriched.category,
      merchant: enriched.merchant,
      payment_method: enriched.paymentMethod,
      payment_channel: enriched.paymentChannel,
      parser_confidence: enriched.parserConfidence,
      merchant_normalized: enriched.merchantNormalized,
    });
  }

  console.log("Upserting enriched transactions...");
  // Bulk upsert in chunks of 50
  for (let i = 0; i < updatedTxs.length; i += 50) {
    const chunk = updatedTxs.slice(i, i + 50);
    const { error: upErr } = await supabase.from('transactions').upsert(chunk, { onConflict: 'id,owner' });
    if (upErr) {
      console.error("Error upserting transactions chunk:", upErr);
    } else {
      console.log(`Upserted ${chunk.length} transactions.`);
    }
  }

  console.log("Done.");
}

run().catch(console.error);
