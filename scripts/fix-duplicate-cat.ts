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

async function fix() {
  // Update transactions that might have used cat-food
  const { data: txs, error: txErr } = await supabase.from('transactions').select('*').eq('category', 'cat-food');
  if (txErr) console.error(txErr);
  
  if (txs && txs.length > 0) {
    console.log(`Updating ${txs.length} transactions from cat-food to food`);
    for (const tx of txs) {
      await supabase.from('transactions').update({ category: 'food' }).eq('id', tx.id);
    }
  }

  // Delete the duplicate category
  console.log("Deleting cat-food category");
  const { error: delErr } = await supabase.from('categories').delete().eq('id', 'cat-food');
  if (delErr) console.error(delErr);
  else console.log("Success");
}
fix();
