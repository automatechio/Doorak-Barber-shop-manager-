import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = 'https://zrhxmqwijrtjjvtvkaej.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InpyaHhtcXdpanJ0amp2dHZrYWVqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODU0NDU0NzAsImV4cCI6MjEwMTAyMTQ3MH0.lUMJFA-PpXeZcpbrnSPivImFGULR615-WK-4PUEh6Tw';

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

async function test() {
  const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
    email: 'shop@doorak.com',
    password: 'Weedingproject2000@'
  });

  if (authError) {
    console.error("Auth error:", authError);
    return;
  }

  const shopId = authData.user.id;
  console.log("Logged in! Shop ID:", shopId);

  // Test insert customer
  const dummyCustomer = {
    id: 'f87a8f3b-dc94-4d1a-8c79-1d120a1bc7e1', // random uuid
    shop_id: shopId,
    session_id: 'test-session-123',
    number: 1,
    name: 'Test Customer',
    phone: '01000000000',
    status: 'waiting',
    created_at: Date.now()
  };

  const { data, error } = await supabase.from('customers').upsert([dummyCustomer]);

  if (error) {
    console.error("Upsert Error:", error);
  } else {
    console.log("Upsert Success!");
  }
}

test();
