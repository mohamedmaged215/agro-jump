import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

export const sb = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { storageKey: 'agro-jump-auth-v1', persistSession: true, autoRefreshToken: true }
});
export const AGRO_ACCOUNTS = Object.freeze({
  factory: Object.freeze({email:'factory@agro-jump.local', id:'357b35ef-2f5f-4259-97c8-92f90787d00a'}),
  store: Object.freeze({email:'store@agro-jump.local', id:'8dbeb8bc-4b38-420a-ab79-151478005ca7'})
});
export function getAgroRole(user) {
  return Object.keys(AGRO_ACCOUNTS).find(role => user?.id === AGRO_ACCOUNTS[role].id) || null;
}
