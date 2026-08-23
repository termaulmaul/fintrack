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
  const { data: txs, error } = await supabase.from('transactions').select('description, raw_remarks, amount');
  if (error) { console.error(error); return; }
  
  const descriptions = new Set<string>();
  const ewalletTxs = [];
  
  txs.forEach(tx => {
    const desc = (tx.description || '').toLowerCase();
    const remarks = (tx.raw_remarks || '').toLowerCase();
    descriptions.add(desc);
    
    if (desc.includes('dana') || desc.includes('shopee') || desc.includes('gopay') || desc.includes('ovo') || desc.includes('qris')) {
      ewalletTxs.push({ desc, remarks, amount: tx.amount });
    }
  });

  console.log(`Total unique descriptions: ${descriptions.size}`);
  console.log("Sample of E-Wallet / QRIS transactions:");
  console.log(ewalletTxs.slice(0, 30)); // Print up to 30 to see patterns
}
analyze();
