#!/usr/bin/env node
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = (
  process.env.SUPABASE_URL ||
  process.env.EXPO_PUBLIC_SUPABASE_URL ||
  ''
).trim();
const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const userId = (process.env.FINTRACK_USER_UUID || '').trim();
const rawPhone = (process.env.FINTRACK_PHONE || '').trim();
const confirmed = process.env.CONFIRM_PHONE_OWNERSHIP === 'true';

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function normalizeIndianPhone(input) {
  const digits = input.replace(/[\s\-()]/g, '');
  if (/^\+91[6-9]\d{9}$/.test(digits)) return digits;
  if (/^91[6-9]\d{9}$/.test(digits)) return `+${digits}`;
  if (/^[6-9]\d{9}$/.test(digits)) return `+91${digits}`;
  return null;
}

if (!supabaseUrl || !supabaseUrl.startsWith('https://')) {
  console.error('Error: Set SUPABASE_URL (or EXPO_PUBLIC_SUPABASE_URL) to your https:// Supabase project URL.');
  process.exit(1);
}
if (!serviceRoleKey) {
  console.error('Error: Set SUPABASE_SERVICE_ROLE_KEY in your shell environment (never in .env for Expo).');
  process.exit(1);
}
if (!UUID_RE.test(userId)) {
  console.error('Error: Set FINTRACK_USER_UUID to your existing Supabase user UUID.');
  process.exit(1);
}

const phone = normalizeIndianPhone(rawPhone);
if (!phone) {
  console.error('Error: Set FINTRACK_PHONE to a valid Indian mobile number (e.g. +919876543210).');
  process.exit(1);
}
if (!confirmed) {
  console.error('Error: Confirm ownership of the mobile number by setting CONFIRM_PHONE_OWNERSHIP=true.');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const { data, error } = await supabase.auth.admin.updateUserById(userId, {
  phone,
  phone_confirm: true,
});

if (error || !data?.user) {
  console.error('Failed to attach phone number:', error?.message ?? 'Unknown error');
  process.exit(1);
}

console.log('Success: Mobile number attached without modifying UUID, email, password, or financial data.');
console.log({
  id: data.user.id,
  email: data.user.email,
  phone: data.user.phone,
  phone_confirmed_at: data.user.phone_confirmed_at,
});
