import { createClient, SupabaseClient } from '@supabase/supabase-js';

const rawSupabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || '';
const rawSupabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() || '';

function isValidHttpUrl(value: string): boolean {
  if (!value) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export const isSupabaseConfigured: boolean =
  isValidHttpUrl(rawSupabaseUrl) && rawSupabaseAnonKey.length > 0;

export function getSupabaseConfigError(): string | null {
  if (isSupabaseConfigured) return null;
  const missing: string[] = [];
  if (!isValidHttpUrl(rawSupabaseUrl)) missing.push('VITE_SUPABASE_URL');
  if (!rawSupabaseAnonKey) missing.push('VITE_SUPABASE_ANON_KEY');
  return `Supabase client is not configured. Missing or invalid environment variable(s): ${missing.join(', ')}.`;
}

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(rawSupabaseUrl, rawSupabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

export function requireSupabaseClient(): SupabaseClient {
  if (!supabase) {
    throw new Error(
      getSupabaseConfigError() ||
        'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.'
    );
  }
  return supabase;
}
