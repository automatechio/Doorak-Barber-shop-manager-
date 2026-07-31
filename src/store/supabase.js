import { createClient } from '@supabase/supabase-js';
import { CONFIG } from '../config.js';

let supabaseInstance = null;

/**
 * Get or initialize the Supabase client.
 * Returns null if URL and KEY are not configured.
 */
export function getSupabase() {
  if (supabaseInstance) return supabaseInstance;
  
  if (!CONFIG.SUPABASE_URL || !CONFIG.SUPABASE_ANON_KEY) {
    console.warn('Supabase is not configured. Cloud sync is disabled.');
    return null;
  }
  
  supabaseInstance = createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY);
  return supabaseInstance;
}

/**
 * Sign in a shop (tenant) with email and password.
 * @param {string} email 
 * @param {string} password 
 */
export async function signInShop(email, password) {
  const supabase = getSupabase();
  if (!supabase) throw new Error('Supabase is not configured.');
  
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });
  
  if (error) throw error;
  if (data.session) {
    localStorage.setItem('doorak_shop_id', data.session.user.id);
  }
  return data;
}

/**
 * Get current shop ID (synchronous)
 */
export function getCurrentShopId() {
  return localStorage.getItem('doorak_shop_id');
}

/**
 * Get current logged in shop session
 */
export async function getCurrentSession() {
  const supabase = getSupabase();
  if (!supabase) return null;
  
  const { data: { session }, error } = await supabase.auth.getSession();
  if (error) {
    console.error('Error getting session:', error);
    return null;
  }
  return session;
}

/**
 * Sign out
 */
export async function signOutShop() {
  const supabase = getSupabase();
  if (!supabase) return;
  await supabase.auth.signOut();
  localStorage.removeItem('doorak_shop_id');
}

/**
 * Fetch Shop Profile (White-label data)
 * @param {string} shopId 
 */
export async function fetchShopProfile(shopId) {
  const supabase = getSupabase();
  if (!supabase) return null;
  
  const { data, error } = await supabase
    .from('shops')
    .select('name, logo_url, subscription_end_date')
    .eq('id', shopId)
    .single();
    
  if (error) {
    console.error('Error fetching shop profile:', error);
    return null;
  }
  return data;
}
