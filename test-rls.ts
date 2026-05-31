import { supabase } from './src/lib/supabaseClient';

async function test() {
  // Check current session
  const { data: session } = await supabase.auth.getSession();
  console.log("Session:", session?.session ? "authenticated" : "anonymous");

  // Try direct insert
  const { data, error } = await supabase
    .from('transactions')
    .insert({
      id: "rls-test-001",
      owner: "admin",
      date: "2026-05-29",
      type: "expense",
      amount: 1000,
      category: "other_exp",
      description: "RLS test",
      source: "pdf-import",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .select();

  if (error) {
    console.error("INSERT FAILED:", error);
  } else {
    console.log("INSERT OK:", data);
    await supabase.from('transactions').delete().eq('id', 'rls-test-001').eq('owner', 'admin');
  }
}
test();
