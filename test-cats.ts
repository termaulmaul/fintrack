import { supabase } from './src/lib/supabaseClient';

async function test() {
  const { data } = await supabase.from('categories').select('*');
  console.log(data);
}
test();
