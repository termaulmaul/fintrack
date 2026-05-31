import { financeRepository } from './src/repositories/financeRepository';
import { supabase } from './src/lib/supabaseClient';

async function test() {
  const tx = {
    id: 'enrich-test-' + Date.now(),
    date: '2026-05-29',
    amount: 150000,
    type: 'expense' as const,
    category: 'food',
    description: 'TEST ENRICHMENT',
    source: 'pdf-import',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    // enrichment fields
    merchantNormalized: 'alfamart',
    paymentMethod: 'cash',
    paymentChannel: null,
    institution: null,
    counterparty: null,
    parserConfidence: 'high',
    parserEvidence: ['test'],
    parserVersion: 'tx-parser-v1',
    merchantSource: 'parser',
    paymentMethodSource: 'parser',
  };

  try {
    await financeRepository.importTransactions([tx], 'admin');
    console.log('SUCCESS: Import with enrichment fields');
    
    // Fetch it back to verify fields persisted
    const { data } = await supabase
      .from('transactions')
      .select('*')
      .eq('id', tx.id)
      .eq('owner', 'admin')
      .single();
    
    console.log('Fetched transaction:', data);
    
    // Cleanup
    await supabase.from('transactions').delete().eq('id', tx.id).eq('owner', 'admin');
  } catch (err) {
    console.error('ERROR:', err);
  }
}
test();
