import 'react-native-url-polyfill/auto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';

const CHUNK_SIZE = 1800;

/**
 * SecureStore adapter with transparent chunking so Supabase JWT sessions
 * exceeding Expo SecureStore's 2048-byte limit persist safely on iOS and Android.
 */
export const ExpoSecureStoreAdapter = {
  async getItem(key: string): Promise<string | null> {
    try {
      const countRaw = await SecureStore.getItemAsync(`${key}__chunks`);
      if (!countRaw) {
        return await SecureStore.getItemAsync(key);
      }
      const count = parseInt(countRaw, 10);
      if (!Number.isFinite(count) || count <= 0) return null;
      const parts: string[] = [];
      for (let i = 0; i < count; i++) {
        const chunk = await SecureStore.getItemAsync(`${key}__${i}`);
        if (chunk === null) return null;
        parts.push(chunk);
      }
      return parts.join('');
    } catch {
      return null;
    }
  },

  async setItem(key: string, value: string): Promise<void> {
    if (value.length <= CHUNK_SIZE) {
      await SecureStore.deleteItemAsync(`${key}__chunks`);
      await SecureStore.setItemAsync(key, value);
      return;
    }
    const chunks: string[] = [];
    for (let i = 0; i < value.length; i += CHUNK_SIZE) {
      chunks.push(value.slice(i, i + CHUNK_SIZE));
    }
    await SecureStore.deleteItemAsync(key);
    await SecureStore.setItemAsync(`${key}__chunks`, String(chunks.length));
    await Promise.all(
      chunks.map((chunk, idx) => SecureStore.setItemAsync(`${key}__${idx}`, chunk)),
    );
  },

  async removeItem(key: string): Promise<void> {
    try {
      const countRaw = await SecureStore.getItemAsync(`${key}__chunks`);
      if (countRaw) {
        const count = parseInt(countRaw, 10);
        if (Number.isFinite(count) && count > 0) {
          await Promise.all(
            Array.from({ length: count }, (_, idx) =>
              SecureStore.deleteItemAsync(`${key}__${idx}`),
            ),
          );
        }
        await SecureStore.deleteItemAsync(`${key}__chunks`);
      }
      await SecureStore.deleteItemAsync(key);
    } catch {
      // Ignore cleanup errors
    }
  },
};

const rawSupabaseUrl = (process.env.EXPO_PUBLIC_SUPABASE_URL ?? '').trim();
const rawSupabaseAnonKey = (process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '').trim();

const PLACEHOLDER_PATTERNS = [
  'your_project',
  'your-project',
  'your_supabase',
  'placeholder',
  'example.com',
];

function isValidSupabaseUrl(value: string): boolean {
  if (!value || value.length < 18) return false;
  const lower = value.toLowerCase();
  if (PLACEHOLDER_PATTERNS.some((p) => lower.includes(p))) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' && parsed.hostname.includes('.');
  } catch {
    return false;
  }
}

function isValidSupabaseAnonKey(value: string): boolean {
  if (!value || value.length < 30) return false;
  const lower = value.toLowerCase();
  if (PLACEHOLDER_PATTERNS.some((p) => lower.includes(p))) return false;
  return !lower.includes('service_role');
}

export function getSupabaseConfigIssue(): string | null {
  if (!rawSupabaseUrl || !rawSupabaseAnonKey) {
    return 'Missing EXPO_PUBLIC_SUPABASE_URL or EXPO_PUBLIC_SUPABASE_ANON_KEY.';
  }
  if (!isValidSupabaseUrl(rawSupabaseUrl)) {
    return 'EXPO_PUBLIC_SUPABASE_URL must be a valid https:// Supabase project URL.';
  }
  if (!isValidSupabaseAnonKey(rawSupabaseAnonKey)) {
    return 'EXPO_PUBLIC_SUPABASE_ANON_KEY appears invalid or placeholder.';
  }
  return null;
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseConfigIssue() === null;
}

export function mapSupabaseError(
  error: unknown,
  fallback = 'Unable to sync with FinTrack Cloud. Please retry.',
): Error {
  const errObj = error as { code?: string; message?: string; status?: number } | null;
  const rawMsg =
    error instanceof Error
      ? error.message
      : typeof errObj?.message === 'string'
        ? errObj.message
        : fallback;
  const lower = rawMsg.toLowerCase();

  if (
    lower.includes('network request failed') ||
    lower.includes('failed to fetch') ||
    lower.includes('timeout') ||
    lower.includes('aborted')
  ) {
    return new Error(
      'Network unavailable. Check your internet connection and retry.',
    );
  }
  if (lower.includes('invalid login credentials')) {
    return new Error('Incorrect email or password.');
  }
  if (lower.includes('email not confirmed')) {
    return new Error(
      'Your email is not confirmed yet. Confirm it in Supabase Authentication → Users.',
    );
  }
  if (lower.includes('user already registered') || lower.includes('signup')) {
    return new Error('Public registration is disabled for this workspace.');
  }
  if (errObj?.code === '23505') {
    if (lower.includes('installment') || lower.includes('emi')) {
      return new Error('This EMI installment has already been recorded.');
    }
    if (lower.includes('categories')) {
      return new Error('A category with this name already exists.');
    }
    if (lower.includes('idempotency')) {
      return new Error('This request was already submitted with different data.');
    }
  }
  if (errObj?.code === '42501') {
    return new Error('Your session expired or lacks permission. Please sign in again.');
  }
  return new Error(rawMsg || fallback);
}

let cachedClient: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) {
    return null;
  }
  if (!cachedClient) {
    cachedClient = createClient(rawSupabaseUrl, rawSupabaseAnonKey, {
      auth: {
        storage: ExpoSecureStoreAdapter,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
    });
  }
  return cachedClient;
}
