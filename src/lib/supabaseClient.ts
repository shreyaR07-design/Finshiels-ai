import { createClient, SupabaseClient } from '@supabase/supabase-js';

const rawSupabaseUrl = (import.meta.env?.VITE_SUPABASE_URL as string | undefined) || '';
const rawSupabaseAnonKey = (import.meta.env?.VITE_SUPABASE_ANON_KEY as string | undefined) || '';

const PLACEHOLDER_HOST_PATTERNS = [
  /^your[-_]?project/i,
  /^placeholder/i,
  /^example\.supabase\./i,
  /^xxx+\.supabase\./i,
  /^<.*>$/,
];

const SUPABASE_SERVICE_PATH_REGEX =
  /\/(?:rest|auth|storage|realtime|functions|graphql)\/v\d+(?:\/.*)?$/i;

function stripWrappingQuotes(value: string): string {
  return value.trim().replace(/^["']|["']$/g, '').trim();
}

export function normalizeSupabaseProjectUrl(rawValue: string): {
  url: string | null;
  error: string | null;
} {
  const cleaned = stripWrappingQuotes(rawValue);
  if (!cleaned) {
    return { url: null, error: 'VITE_SUPABASE_URL is missing or empty.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(cleaned);
  } catch {
    return { url: null, error: 'VITE_SUPABASE_URL is malformed (not a valid URL).' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { url: null, error: 'VITE_SUPABASE_URL must start with https:// or http://.' };
  }

  if (parsed.username || parsed.password) {
    return { url: null, error: 'VITE_SUPABASE_URL must not contain embedded credentials.' };
  }

  const hostname = parsed.hostname.toLowerCase();
  if (hostname === 'supabase.com' || hostname === 'app.supabase.com') {
    return {
      url: null,
      error:
        'VITE_SUPABASE_URL points to the Supabase Dashboard instead of the project API URL (https://<project-ref>.supabase.co).',
    };
  }

  if (PLACEHOLDER_HOST_PATTERNS.some((pattern) => pattern.test(hostname))) {
    return { url: null, error: 'VITE_SUPABASE_URL is still set to a placeholder value.' };
  }

  // Hosted Supabase project URLs must strictly be the project origin (strip /rest/v1/, /auth/v1/, trailing slashes, etc.)
  if (
    hostname.endsWith('.supabase.co') ||
    hostname.endsWith('.supabase.in') ||
    hostname.endsWith('.supabase.net')
  ) {
    return { url: parsed.origin, error: null };
  }

  // For custom domains or local Supabase instances, strip accidental service subpaths and trailing slashes
  const strippedPath = parsed.pathname
    .replace(SUPABASE_SERVICE_PATH_REGEX, '')
    .replace(/\/+$/, '');
  const normalizedUrl = strippedPath ? `${parsed.origin}${strippedPath}` : parsed.origin;

  return { url: normalizedUrl, error: null };
}

function validatePublishableKey(rawKey: string): {
  key: string | null;
  error: string | null;
} {
  const cleaned = stripWrappingQuotes(rawKey);
  if (!cleaned) {
    return { key: null, error: 'VITE_SUPABASE_ANON_KEY is missing or empty.' };
  }

  if (/^(?:your[-_]?|placeholder|<.*>)/i.test(cleaned)) {
    return { key: null, error: 'VITE_SUPABASE_ANON_KEY is still set to a placeholder value.' };
  }

  if (cleaned.startsWith('sb_secret_')) {
    return {
      key: null,
      error:
        'VITE_SUPABASE_ANON_KEY appears to be a secret key. Use the public publishable/anon key in the frontend.',
    };
  }

  return { key: cleaned, error: null };
}

const urlCheck = normalizeSupabaseProjectUrl(rawSupabaseUrl);
const keyCheck = validatePublishableKey(rawSupabaseAnonKey);

export const supabaseUrl: string = urlCheck.url || '';

export const isSupabaseConfigured: boolean = Boolean(urlCheck.url && keyCheck.key);

export function getSupabaseConfigError(): string | null {
  if (isSupabaseConfigured) return null;
  const issues = [urlCheck.error, keyCheck.error].filter(Boolean);
  return issues.length > 0
    ? `Supabase client configuration issue: ${issues.join(' ')}`
    : 'Supabase client is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.';
}

const globalForSupabase = globalThis as typeof globalThis & {
  __finshieldSupabaseClient?: SupabaseClient | null;
  __finshieldSupabaseConfigKey?: string;
};

function createSafeAuthStorage() {
  const memoryFallback = new Map<string, string>();
  return {
    getItem(key: string): string | null {
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          const val = window.localStorage.getItem(key);
          if (val !== null) return val;
        }
      } catch {
        // Ignore restricted storage error and try fallback
      }
      try {
        if (typeof window !== 'undefined' && window.sessionStorage) {
          const val = window.sessionStorage.getItem(key);
          if (val !== null) return val;
        }
      } catch {
        // Ignore restricted storage error
      }
      return memoryFallback.get(key) ?? null;
    },
    setItem(key: string, value: string): void {
      memoryFallback.set(key, value);
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.setItem(key, value);
          return;
        }
      } catch {
        // Fall through to sessionStorage if localStorage is blocked
      }
      try {
        if (typeof window !== 'undefined' && window.sessionStorage) {
          window.sessionStorage.setItem(key, value);
        }
      } catch {
        // Memory fallback already saved
      }
    },
    removeItem(key: string): void {
      memoryFallback.delete(key);
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.removeItem(key);
        }
      } catch {
        // Ignore
      }
      try {
        if (typeof window !== 'undefined' && window.sessionStorage) {
          window.sessionStorage.removeItem(key);
        }
      } catch {
        // Ignore
      }
    },
  };
}

function getOrCreateSupabaseClient(): SupabaseClient | null {
  if (!urlCheck.url || !keyCheck.key) {
    globalForSupabase.__finshieldSupabaseClient = null;
    globalForSupabase.__finshieldSupabaseConfigKey = undefined;
    return null;
  }

  const configKey = `${urlCheck.url}::${keyCheck.key}`;
  if (
    globalForSupabase.__finshieldSupabaseClient &&
    globalForSupabase.__finshieldSupabaseConfigKey === configKey
  ) {
    return globalForSupabase.__finshieldSupabaseClient;
  }

  const client = createClient(urlCheck.url, keyCheck.key, {
    auth: {
      storage: createSafeAuthStorage(),
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });

  globalForSupabase.__finshieldSupabaseClient = client;
  globalForSupabase.__finshieldSupabaseConfigKey = configKey;
  return client;
}

export const supabase: SupabaseClient | null = getOrCreateSupabaseClient();

export function requireSupabaseClient(): SupabaseClient {
  if (!supabase) {
    throw new Error(
      getSupabaseConfigError() ||
        'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.'
    );
  }
  return supabase;
}
