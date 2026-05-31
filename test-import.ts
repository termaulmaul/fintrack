import { financeRepository } from './src/repositories/financeRepository';
import { supabase } from './src/lib/supabaseClient';

async function test() {
  try {
    await financeRepository.importTransactions([{
      id: "test-123",
      date: "2026-05-29",
      amount: 1000,
      type: "income",
      category: "test",
      description: "test",
      source: "pdf-import",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }], "admin");
    console.log("Success");
  } catch (err) {
    console.error("FAIL", err);
  }
}
test();
