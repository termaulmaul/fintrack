import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'fs';
import { resolve } from 'path';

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

async function analyze() {
  const { data: txs, error } = await supabase.from('transactions').select('description, raw_remarks, category, type');
  if (error) { console.error(error); return; }
  
  const keywords = new Map<string, number>();
  const unhandledTxs = [];
  const noteSnippets = [];

  txs.forEach(tx => {
    const text = ((tx.description || '') + ' ' + (tx.raw_remarks || '')).toLowerCase();
    
    // Look for laundry, kos
    if (text.includes('laundry') || text.includes('kos') || text.includes('kost')) {
      noteSnippets.push({ desc: tx.description, remarks: tx.raw_remarks, cat: tx.category });
    }
    
    // Just grab all texts that are mapped to Other or undefined
    if (!tx.category || tx.category === 'Other') {
      unhandledTxs.push({ desc: tx.description, remarks: tx.raw_remarks });
    }
  });

  console.log("=== Transactions with Laundry / Kos ===");
  console.log(noteSnippets.slice(0, 15));
  
  console.log("\n=== Unhandled/Other Transactions Sample ===");
  console.log(unhandledTxs.slice(0, 20));
}
analyze();
