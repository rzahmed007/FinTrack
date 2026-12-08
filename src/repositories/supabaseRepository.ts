import * as SecureStore from 'expo-secure-store';
import { createEmptyBudgetConfig } from '@/data/defaults';
import {
  getSupabaseClient,
  isSupabaseConfigured,
  mapSupabaseError,
} from '@/lib/supabase';
import { generateId } from '@/lib/utils';
import { createAsyncStorageRepositories } from '@/repositories/asyncStorageRepository';
import type {
  CloudDashboardSummary,
  CloudFinancialReport,
  CreateEMIWithFirstPaymentInput,
  CreateTransactionInput,
  IAuthRepository,
  IBudgetRepository,
  IDataRepositorySet,
  IEMIRepository,
  IReportRepository,
  ISavingsRepository,
  ITransactionRepository,
  LegacyImportResult,
  SignInCredentials,
  TransactionQueryOptions,
} from '@/repositories/interfaces';
import type {
  AuthSession,
  BudgetConfig,
  Category,
  EMIItem,
  EMIPaymentRecord,
  EMIStatus,
  PaymentMethod,
  SavingsGoal,
  SavingsTransfer,
  ThemeMode,
  Transaction,
  TransactionStatus,
  TransactionType,
  UserProfile,
  UserSettings,
} from '@/types/finance';
import {
  type EMIUpcomingSchedule,
  type PaymentMethodBucketKey,
  type ReportDateRange,
  type ReportFilters,
  PAYMENT_METHOD_LABELS,
  buildCategoryMap,
  calculateEMIReportAnalysis,
} from '@/utils/reports';
import type { CategoryBreakdownItem } from '@/utils/calculations';

export { isSupabaseConfigured };

const REMEMBER_ME_KEY = 'fintrack_remember_me_v1';
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isUuid(value: string | undefined | null): value is string {
  return Boolean(value && UUID_REGEX.test(value));
}

function makeSlug(name: string, existingSlugs: Set<string>): string {
  let base = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  if (base.length < 2) {
    base = `cat_${Date.now().toString(36).slice(-4)}`;
  }
  let candidate = base;
  let suffix = 2;
  while (existingSlugs.has(candidate)) {
    candidate = `${base.slice(0, 56)}_${suffix}`;
    suffix += 1;
  }
  existingSlugs.add(candidate);
  return candidate;
}

interface ProfileRow {
  id: string;
  display_name: string;
  email: string;
  currency: string;
  timezone: string;
  initial_opening_balance_paise: number;
}

interface UserSettingsRow {
  user_id: string;
  theme_mode: string;
  hide_balances: boolean;
  default_payment_method: PaymentMethod | null;
}

interface CategoryRow {
  id: string;
  user_id: string;
  slug: string;
  name: string;
  type: TransactionType;
  expense_group: 'fixed' | 'variable' | null;
  icon: string;
  is_default: boolean;
  is_archived: boolean;
  sort_order: number;
}

interface TransactionRow {
  id: string;
  user_id: string;
  category_id: string;
  emi_plan_id: string | null;
  emi_installment_key: string | null;
  type: TransactionType;
  amount_paise: number;
  transaction_date: string;
  note: string | null;
  payment_method: PaymentMethod | null;
  status: TransactionStatus;
  is_internal_transfer: boolean;
  created_at: string;
  updated_at: string;
}

interface EMIPlanRow {
  id: string;
  user_id: string;
  category_id: string;
  name: string;
  emi_category: string;
  monthly_installment_paise: number;
  total_installments: number | null;
  total_loan_paise: number | null;
  interest_rate_bps: number | null;
  start_date: string;
  due_day: number;
  status: EMIStatus;
  next_installment_number: number;
  created_at: string;
  updated_at: string;
}

interface EMIInstallmentRow {
  id: string;
  user_id: string;
  emi_plan_id: string;
  transaction_id: string;
  installment_key: string;
  installment_number: number;
  amount_paise: number;
  paid_date: string;
  note: string | null;
}

function mapTransactionRow(row: TransactionRow): Transaction {
  return {
    id: row.id,
    userId: row.user_id,
    type: row.type,
    amountPaise: Number(row.amount_paise ?? 0),
    categoryId: row.category_id,
    date: row.transaction_date,
    note: row.note ?? undefined,
    paymentMethod: row.payment_method ?? undefined,
    status: row.status ?? 'completed',
    isInternalTransfer: Boolean(row.is_internal_transfer),
    emiId: row.emi_plan_id ?? undefined,
    emiInstallmentKey: row.emi_installment_key ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapCategoryRow(row: CategoryRow): Category {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    type: row.type,
    expenseGroup: row.expense_group ?? undefined,
    icon: row.icon,
    isDefault: Boolean(row.is_default),
    isArchived: Boolean(row.is_archived),
    sortOrder: Number(row.sort_order ?? 0),
  };
}

function mapInstallmentRow(row: EMIInstallmentRow): EMIPaymentRecord {
  return {
    id: row.id,
    emiId: row.emi_plan_id,
    installmentKey: row.installment_key,
    installmentNumber: Number(row.installment_number),
    amountPaise: Number(row.amount_paise),
    paidDate: row.paid_date,
    transactionId: row.transaction_id,
    note: row.note ?? undefined,
  };
}

function mapEMIPlanRow(
  row: EMIPlanRow,
  payments: EMIPaymentRecord[],
): EMIItem {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    emiCategory: row.emi_category || undefined,
    categoryId: row.category_id,
    monthlyInstallmentPaise: Number(row.monthly_installment_paise),
    totalInstallments:
      row.total_installments !== null ? Number(row.total_installments) : null,
    totalLoanPaise:
      row.total_loan_paise !== null ? Number(row.total_loan_paise) : null,
    interestRateBps:
      row.interest_rate_bps !== null ? Number(row.interest_rate_bps) : null,
    nextInstallmentNumber: Number(row.next_installment_number ?? 1),
    startDate: row.start_date,
    dueDay: Number(row.due_day ?? 5),
    status: row.status,
    payments: [...payments].sort(
      (a, b) => a.installmentNumber - b.installmentNumber,
    ),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toUserProfileFromRow(
  authUser: { id: string; email?: string; user_metadata?: Record<string, unknown> },
  profileRow?: ProfileRow | null,
): UserProfile {
  const metaName =
    typeof authUser.user_metadata?.display_name === 'string'
      ? authUser.user_metadata.display_name
      : typeof authUser.user_metadata?.name === 'string'
        ? authUser.user_metadata.name
        : undefined;

  return {
    id: authUser.id,
    name:
      profileRow?.display_name?.trim() ||
      metaName?.trim() ||
      authUser.email?.split('@')[0] ||
      'FinTrack User',
    email: profileRow?.email || authUser.email || '',
    currency: 'INR',
    timezone: 'Asia/Kolkata',
    initialOpeningBalancePaise: Number(
      profileRow?.initial_opening_balance_paise ?? 0,
    ),
    isDemoUser: false,
  };
}

async function fetchOrProvisionProfile(authUser: {
  id: string;
  email?: string;
  user_metadata?: Record<string, unknown>;
}): Promise<UserProfile> {
  const client = getSupabaseClient();
  if (!client) {
    return toUserProfileFromRow(authUser, null);
  }

  const { data: existing, error: fetchError } = await client
    .from('profiles')
    .select(
      'id, display_name, email, currency, timezone, initial_opening_balance_paise',
    )
    .eq('id', authUser.id)
    .maybeSingle<ProfileRow>();

  if (!fetchError && existing) {
    return toUserProfileFromRow(authUser, existing);
  }

  // Provision profile + user_settings + 17 default categories if missing
  const { data: rpcProfile, error: rpcError } = await client.rpc(
    'initialize_user_profile',
  );
  if (rpcError) {
    throw mapSupabaseError(rpcError, 'Unable to initialize cloud user profile.');
  }
  return toUserProfileFromRow(authUser, rpcProfile as ProfileRow | null);
}

let sessionEphemeralActive = false;

class SupabaseAuthRepository implements IAuthRepository {
  async getSession(): Promise<AuthSession | null> {
    const client = getSupabaseClient();
    if (!client) return null;

    if (!sessionEphemeralActive) {
      try {
        const rememberPref = await SecureStore.getItemAsync(REMEMBER_ME_KEY);
        if (rememberPref === 'false') {
          await client.auth.signOut().catch(() => {});
          await SecureStore.deleteItemAsync(REMEMBER_ME_KEY).catch(() => {});
          return null;
        }
      } catch {
        // Ignore SecureStore preference read errors
      }
    }

    const { data, error } = await client.auth.getSession();
    if (error) {
      await client.auth.signOut().catch(() => {});
      return null;
    }
    if (!data.session?.user) return null;

    try {
      const profile = await fetchOrProvisionProfile(data.session.user);
      return {
        user: profile,
        isAuthenticated: true,
        rememberMe: true,
        signedInAt:
          data.session.user.last_sign_in_at ?? new Date().toISOString(),
        mode: 'supabase',
      };
    } catch {
      await client.auth.signOut().catch(() => {});
      return null;
    }
  }

  async signIn(credentials: SignInCredentials): Promise<AuthSession> {
    const client = getSupabaseClient();
    if (!client) {
      throw new Error('Supabase credentials are not configured in .env.');
    }
    const { data, error } = await client.auth.signInWithPassword({
      email: credentials.email.trim(),
      password: credentials.password,
    });
    if (error || !data.user) {
      throw mapSupabaseError(error, 'Unable to sign in with Supabase.');
    }

    sessionEphemeralActive = !credentials.rememberMe;
    await SecureStore.setItemAsync(
      REMEMBER_ME_KEY,
      credentials.rememberMe ? 'true' : 'false',
    ).catch(() => {});

    const profile = await fetchOrProvisionProfile(data.user);
    return {
      user: profile,
      isAuthenticated: true,
      rememberMe: credentials.rememberMe,
      signedInAt: new Date().toISOString(),
      mode: 'supabase',
    };
  }

  async signOut(): Promise<void> {
    const client = getSupabaseClient();
    sessionEphemeralActive = false;
    await SecureStore.deleteItemAsync(REMEMBER_ME_KEY).catch(() => {});
    if (!client) return;
    const { error } = await client.auth.signOut();
    if (error) {
      throw mapSupabaseError(error, 'Unable to sign out.');
    }
  }

  async updateProfile(patch: Partial<UserProfile>): Promise<UserProfile> {
    const client = getSupabaseClient();
    if (!client) {
      throw new Error('Supabase client is not configured.');
    }

    const { data: userData, error: authErr } = await client.auth.getUser();
    if (authErr || !userData.user) {
      throw mapSupabaseError(authErr, 'Authentication required.');
    }

    const updateFields: Record<string, unknown> = {};
    if (patch.name !== undefined) {
      const cleanName = patch.name.trim();
      if (!cleanName) throw new Error('Display name cannot be empty.');
      updateFields.display_name = cleanName.slice(0, 80);
    }
    if (patch.initialOpeningBalancePaise !== undefined) {
      updateFields.initial_opening_balance_paise = Math.trunc(
        patch.initialOpeningBalancePaise,
      );
    }

    if (Object.keys(updateFields).length === 0) {
      return fetchOrProvisionProfile(userData.user);
    }

    const { data, error } = await client
      .from('profiles')
      .update(updateFields)
      .eq('id', userData.user.id)
      .select(
        'id, display_name, email, currency, timezone, initial_opening_balance_paise',
      )
      .single<ProfileRow>();

    if (error || !data) {
      throw mapSupabaseError(error, 'Failed to update profile settings.');
    }

    return toUserProfileFromRow(userData.user, data);
  }

  async requestPasswordReset(email: string): Promise<void> {
    const client = getSupabaseClient();
    if (!client) {
      throw new Error('Supabase client is not configured.');
    }
    const { error } = await client.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: 'fintrack://auth/reset-password',
    });
    if (error) {
      throw mapSupabaseError(error, 'Failed to send password reset email.');
    }
  }

  async completePasswordRecovery(newPassword: string): Promise<void> {
    const client = getSupabaseClient();
    if (!client) {
      throw new Error('Supabase client is not configured.');
    }
    const { error } = await client.auth.updateUser({
      password: newPassword,
    });
    if (error) {
      throw mapSupabaseError(error, 'Failed to update password.');
    }
  }

  async setSessionFromTokens(
    accessToken: string,
    refreshToken: string,
  ): Promise<AuthSession | null> {
    const client = getSupabaseClient();
    if (!client) return null;
    const { data, error } = await client.auth.setSession({
      access_token: accessToken,
      refresh_token: refreshToken,
    });
    if (error || !data.user) {
      throw mapSupabaseError(error, 'Invalid or expired recovery session.');
    }
    const profile = await fetchOrProvisionProfile(data.user);
    return {
      user: profile,
      isAuthenticated: true,
      rememberMe: true,
      signedInAt: new Date().toISOString(),
      mode: 'supabase',
    };
  }

  onAuthStateChange(
    callback: (session: AuthSession | null) => void,
  ): () => void {
    const client = getSupabaseClient();
    if (!client) return () => {};
    const { data } = client.auth.onAuthStateChange((_event, nextSession) => {
      if (!nextSession?.user) {
        callback(null);
        return;
      }
      void fetchOrProvisionProfile(nextSession.user)
        .then((profile) => {
          callback({
            user: profile,
            isAuthenticated: true,
            rememberMe: true,
            signedInAt:
              nextSession.user.last_sign_in_at ?? new Date().toISOString(),
            mode: 'supabase',
          });
        })
        .catch(() => {
          callback({
            user: toUserProfileFromRow(nextSession.user, null),
            isAuthenticated: true,
            rememberMe: true,
            signedInAt:
              nextSession.user.last_sign_in_at ?? new Date().toISOString(),
            mode: 'supabase',
          });
        });
    });
    return () => {
      data.subscription.unsubscribe();
    };
  }

  async getUserSettings(userId: string): Promise<UserSettings> {
    const client = getSupabaseClient();
    if (!client) {
      return { themeMode: 'light', hideBalances: false, defaultPaymentMethod: 'upi' };
    }
    const { data, error } = await client
      .from('user_settings')
      .select('user_id, theme_mode, hide_balances, default_payment_method')
      .eq('user_id', userId)
      .maybeSingle<UserSettingsRow>();

    if (error || !data) {
      return { themeMode: 'light', hideBalances: false, defaultPaymentMethod: 'upi' };
    }

    const themeMode: ThemeMode | 'system' =
      data.theme_mode === 'dark' || data.theme_mode === 'system'
        ? data.theme_mode
        : 'light';

    return {
      themeMode,
      hideBalances: Boolean(data.hide_balances),
      defaultPaymentMethod: data.default_payment_method ?? 'upi',
    };
  }

  async updateUserSettings(
    userId: string,
    patch: Partial<UserSettings>,
  ): Promise<UserSettings> {
    const client = getSupabaseClient();
    if (!client) {
      throw new Error('Supabase client is not configured.');
    }
    const payload: Record<string, unknown> = {
      user_id: userId,
    };
    if (patch.themeMode !== undefined) payload.theme_mode = patch.themeMode;
    if (patch.hideBalances !== undefined) payload.hide_balances = patch.hideBalances;
    if (patch.defaultPaymentMethod !== undefined) {
      payload.default_payment_method = patch.defaultPaymentMethod;
    }

    const { data, error } = await client
      .from('user_settings')
      .upsert(payload, { onConflict: 'user_id' })
      .select('user_id, theme_mode, hide_balances, default_payment_method')
      .single<UserSettingsRow>();

    if (error || !data) {
      throw mapSupabaseError(error, 'Failed to save user settings.');
    }

    return {
      themeMode:
        data.theme_mode === 'dark' || data.theme_mode === 'system'
          ? data.theme_mode
          : 'light',
      hideBalances: Boolean(data.hide_balances),
      defaultPaymentMethod: data.default_payment_method ?? 'upi',
    };
  }
}

class SupabaseTransactionRepository implements ITransactionRepository {
  async list(userId: string): Promise<Transaction[]> {
    const client = getSupabaseClient();
    if (!client) throw new Error('Supabase client is not configured.');
    const { data, error } = await client
      .from('transactions')
      .select(
        'id, user_id, category_id, emi_plan_id, emi_installment_key, type, amount_paise, transaction_date, note, payment_method, status, is_internal_transfer, created_at, updated_at',
      )
      .eq('user_id', userId)
      .order('transaction_date', { ascending: false })
      .order('created_at', { ascending: false });
    if (error) throw mapSupabaseError(error, 'Failed to load transactions.');
    return ((data ?? []) as TransactionRow[]).map(mapTransactionRow);
  }

  async listPaginated(
    userId: string,
    options: TransactionQueryOptions = {},
  ): Promise<{ items: Transaction[]; totalCount: number; hasMore: boolean }> {
    const client = getSupabaseClient();
    if (!client) throw new Error('Supabase client is not configured.');

    const limit = Math.max(1, Math.min(200, options.limit ?? 50));
    const offset = Math.max(0, options.offset ?? 0);

    let query = client
      .from('transactions')
      .select(
        'id, user_id, category_id, emi_plan_id, emi_installment_key, type, amount_paise, transaction_date, note, payment_method, status, is_internal_transfer, created_at, updated_at',
        { count: 'exact' },
      )
      .eq('user_id', userId);

    if (options.type && options.type !== 'all') {
      query = query.eq('type', options.type);
    }
    if (options.categoryId && options.categoryId !== 'all') {
      query = query.eq('category_id', options.categoryId);
    }
    if (options.paymentMethod && options.paymentMethod !== 'all') {
      if (options.paymentMethod === 'unspecified') {
        query = query.is('payment_method', null);
      } else {
        query = query.eq('payment_method', options.paymentMethod);
      }
    }
    if (options.startDate) {
      query = query.gte('transaction_date', options.startDate);
    }
    if (options.endDate) {
      query = query.lte('transaction_date', options.endDate);
    }
    if (options.search?.trim()) {
      query = query.ilike('note', `%${options.search.trim()}%`);
    }

    const { data, error, count } = await query
      .order('transaction_date', { ascending: false })
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1);

    if (error) throw mapSupabaseError(error, 'Failed to filter transactions.');
    const items = ((data ?? []) as TransactionRow[]).map(mapTransactionRow);
    const totalCount = count ?? items.length;
    return {
      items,
      totalCount,
      hasMore: offset + items.length < totalCount,
    };
  }

  async create(
    _userId: string,
    input: CreateTransactionInput,
  ): Promise<Transaction> {
    const client = getSupabaseClient();
    if (!client) throw new Error('Supabase client is not configured.');

    const amountPaise = Math.trunc(input.amountPaise);
    if (!Number.isFinite(amountPaise) || amountPaise <= 0) {
      throw new Error('Transaction amount must be greater than ₹0.');
    }

    const idempotencyKey = input.idempotencyKey ?? generateId('tx');

    const { data, error } = await client
      .rpc('create_transaction_v2', {
        p_type: input.type,
        p_amount_paise: amountPaise,
        p_category_id: input.categoryId,
        p_transaction_date: input.date,
        p_note: input.note?.trim() ? input.note.trim().slice(0, 160) : null,
        p_payment_method: input.paymentMethod ?? 'upi',
        p_status: input.status ?? 'completed',
        p_is_internal_transfer: Boolean(input.isInternalTransfer),
        p_idempotency_key: idempotencyKey,
      })
      .single<TransactionRow>();

    if (error && error.message?.includes('Could not find the function public.create_transaction_v2')) {
      const { data: fallbackData, error: fallbackError } = await client
        .from('transactions')
        .insert({
          user_id: _userId,
          type: input.type,
          amount_paise: amountPaise,
          category_id: input.categoryId,
          transaction_date: input.date,
          note: input.note?.trim() ? input.note.trim().slice(0, 160) : null,
          payment_method: input.paymentMethod ?? 'upi',
          status: input.status ?? 'completed',
          is_internal_transfer: Boolean(input.isInternalTransfer),
          emi_plan_id: input.emiId ?? null,
          emi_installment_key: input.emiInstallmentKey ?? null,
          idempotency_key: idempotencyKey,
        })
        .select(
          'id, user_id, category_id, emi_plan_id, emi_installment_key, type, amount_paise, transaction_date, note, payment_method, status, is_internal_transfer, created_at, updated_at',
        )
        .single<TransactionRow>();

      if (fallbackError || !fallbackData) {
        throw mapSupabaseError(fallbackError, 'Failed to save transaction.');
      }
      return mapTransactionRow(fallbackData);
    }

    if (error || !data) {
      throw mapSupabaseError(error, 'Failed to save transaction.');
    }
    return mapTransactionRow(data);
  }

  async update(
    userId: string,
    id: string,
    patch: Partial<CreateTransactionInput>,
  ): Promise<Transaction> {
    const client = getSupabaseClient();
    if (!client) throw new Error('Supabase client is not configured.');

    const { data: existing, error: lookupError } = await client
      .from('transactions')
      .select(
        'id, user_id, category_id, emi_plan_id, emi_installment_key, type, amount_paise, transaction_date, note, payment_method, status, is_internal_transfer, created_at, updated_at',
      )
      .eq('id', id)
      .eq('user_id', userId)
      .single<TransactionRow>();

    if (lookupError || !existing) {
      throw mapSupabaseError(lookupError, 'Transaction not found.');
    }

    if (existing.emi_plan_id) {
      const { data: inst, error: instError } = await client
        .from('emi_installments')
        .select('id')
        .eq('transaction_id', id)
        .eq('user_id', userId)
        .single<{ id: string }>();

      if (instError || !inst) {
        throw mapSupabaseError(
          instError,
          'Linked EMI installment not found for update.',
        );
      }

      const nextAmount =
        patch.amountPaise !== undefined ? Math.trunc(patch.amountPaise) : null;
      if (nextAmount !== null && nextAmount <= 0) {
        throw new Error('EMI payment amount must be greater than ₹0.');
      }

      const { data: rpcResult, error: rpcError } = await client.rpc(
        'update_emi_payment',
        {
          p_installment_id: inst.id,
          p_amount_paise: nextAmount,
          p_paid_date: patch.date ?? null,
          p_note:
            patch.note !== undefined ? patch.note.trim().slice(0, 160) : null,
          p_payment_method: patch.paymentMethod ?? null,
        },
      );

      if (rpcError || !rpcResult) {
        throw mapSupabaseError(rpcError, 'Failed to update EMI transaction.');
      }

      const txJson = (rpcResult as { transaction?: TransactionRow }).transaction;
      if (txJson) {
        return mapTransactionRow(txJson);
      }
      return this.list(userId).then(
        (list) => list.find((item) => item.id === id) ?? mapTransactionRow(existing),
      );
    }

    const payload: Record<string, unknown> = {};
    if (patch.type !== undefined) payload.type = patch.type;
    if (patch.amountPaise !== undefined) {
      const nextAmt = Math.trunc(patch.amountPaise);
      if (nextAmt <= 0) {
        throw new Error('Transaction amount must be greater than ₹0.');
      }
      payload.amount_paise = nextAmt;
    }
    if (patch.categoryId !== undefined) payload.category_id = patch.categoryId;
    if (patch.date !== undefined) payload.transaction_date = patch.date;
    if (patch.note !== undefined) {
      payload.note = patch.note.trim() ? patch.note.trim().slice(0, 160) : null;
    }
    if (patch.paymentMethod !== undefined) {
      payload.payment_method = patch.paymentMethod;
    }
    if (patch.status !== undefined) {
      payload.status = patch.status;
    }
    if (patch.isInternalTransfer !== undefined) {
      payload.is_internal_transfer = Boolean(patch.isInternalTransfer);
    }

    const { data, error } = await client
      .from('transactions')
      .update(payload)
      .eq('id', id)
      .eq('user_id', userId)
      .select(
        'id, user_id, category_id, emi_plan_id, emi_installment_key, type, amount_paise, transaction_date, note, payment_method, status, is_internal_transfer, created_at, updated_at',
      )
      .single<TransactionRow>();

    if (error || !data) {
      throw mapSupabaseError(error, 'Failed to update transaction.');
    }
    return mapTransactionRow(data);
  }

  async remove(userId: string, id: string): Promise<void> {
    const client = getSupabaseClient();
    if (!client) throw new Error('Supabase client is not configured.');

    const { data: existing, error: lookupError } = await client
      .from('transactions')
      .select('id, emi_plan_id')
      .eq('id', id)
      .eq('user_id', userId)
      .maybeSingle<{ id: string; emi_plan_id: string | null }>();

    if (lookupError) {
      throw mapSupabaseError(lookupError, 'Unable to verify transaction.');
    }

    if (existing?.emi_plan_id) {
      const { error: reverseError } = await client.rpc('reverse_emi_payment', {
        p_installment_id: null,
        p_transaction_id: id,
      });
      if (reverseError) {
        throw mapSupabaseError(
          reverseError,
          'Failed to reverse linked EMI payment.',
        );
      }
      return;
    }

    const { error } = await client
      .from('transactions')
      .delete()
      .eq('id', id)
      .eq('user_id', userId);
    if (error) throw mapSupabaseError(error, 'Failed to delete transaction.');
  }
}

class SupabaseBudgetRepository implements IBudgetRepository {
  async getBudgetConfig(userId: string, monthKey: string): Promise<BudgetConfig> {
    // Budget module intentionally hidden/deferred for this release
    return createEmptyBudgetConfig(userId, monthKey);
  }

  async saveBudgetConfig(
    _userId: string,
    config: BudgetConfig,
  ): Promise<BudgetConfig> {
    return config;
  }

  async listCategories(userId: string): Promise<Category[]> {
    const client = getSupabaseClient();
    if (!client) throw new Error('Supabase client is not configured.');

    const { data, error } = await client
      .from('categories')
      .select(
        'id, user_id, slug, name, type, expense_group, icon, is_default, is_archived, sort_order',
      )
      .eq('user_id', userId)
      .eq('is_archived', false)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true });

    if (error) throw mapSupabaseError(error, 'Failed to load categories.');

    if (!data || data.length === 0) {
      // Ensure defaults exist via server RPC if account had no active categories
      const { error: initErr } = await client.rpc('initialize_user_profile');
      if (initErr) {
        throw mapSupabaseError(initErr, 'Failed to provision default categories.');
      }
      const { data: retryData, error: retryErr } = await client
        .from('categories')
        .select(
          'id, user_id, slug, name, type, expense_group, icon, is_default, is_archived, sort_order',
        )
        .eq('user_id', userId)
        .eq('is_archived', false)
        .order('sort_order', { ascending: true });
      if (retryErr) throw mapSupabaseError(retryErr, 'Failed to load categories.');
      return ((retryData ?? []) as CategoryRow[]).map(mapCategoryRow);
    }

    return (data as CategoryRow[]).map(mapCategoryRow);
  }

  async saveCategories(
    userId: string,
    nextCategories: Category[],
  ): Promise<Category[]> {
    const client = getSupabaseClient();
    if (!client) throw new Error('Supabase client is not configured.');

    const { data: existingRows, error: fetchErr } = await client
      .from('categories')
      .select(
        'id, user_id, slug, name, type, expense_group, icon, is_default, is_archived, sort_order',
      )
      .eq('user_id', userId);

    if (fetchErr) {
      throw mapSupabaseError(fetchErr, 'Failed to inspect categories.');
    }

    const existingList = (existingRows ?? []) as CategoryRow[];
    const existingById = new Map(existingList.map((row) => [row.id, row]));
    const existingSlugs = new Set(existingList.map((row) => row.slug));
    const retainedIds = new Set<string>();

    for (let idx = 0; idx < nextCategories.length; idx += 1) {
      const cat = nextCategories[idx];
      const existing = isUuid(cat.id) ? existingById.get(cat.id) : undefined;
      const desiredGroup =
        cat.type === 'expense' ? (cat.expenseGroup ?? 'variable') : null;
      const desiredSort = cat.sortOrder ?? idx + 1;

      if (existing) {
        retainedIds.add(existing.id);
        const changed =
          existing.name !== cat.name.trim() ||
          existing.type !== cat.type ||
          existing.expense_group !== desiredGroup ||
          existing.icon !== cat.icon ||
          existing.sort_order !== desiredSort ||
          existing.is_archived;

        if (changed) {
          const updatePayload: Record<string, unknown> = {
            name: cat.name.trim(),
            expense_group: desiredGroup,
            icon: cat.icon,
            sort_order: desiredSort,
            is_archived: false,
          };
          if (existing.type !== cat.type) {
            updatePayload.type = cat.type;
          }
          const { error: updErr } = await client
            .from('categories')
            .update(updatePayload)
            .eq('id', existing.id)
            .eq('user_id', userId);
          if (updErr) {
            throw mapSupabaseError(updErr, `Cannot update "${cat.name}".`);
          }
        }
      } else {
        const slug =
          cat.slug && /^[a-z0-9_]{2,64}$/.test(cat.slug) && !existingSlugs.has(cat.slug)
            ? (existingSlugs.add(cat.slug), cat.slug)
            : makeSlug(cat.name, existingSlugs);

        const { error: insErr } = await client.from('categories').insert({
          user_id: userId,
          slug,
          name: cat.name.trim(),
          type: cat.type,
          expense_group: desiredGroup,
          icon: cat.icon || 'Tag',
          is_default: false,
          is_archived: false,
          sort_order: desiredSort,
        });
        if (insErr) {
          throw mapSupabaseError(insErr, `Cannot create "${cat.name}".`);
        }
      }
    }

    // Delete or archive omitted categories
    for (const oldRow of existingList) {
      if (oldRow.is_archived || retainedIds.has(oldRow.id)) continue;

      const { error: delErr } = await client
        .from('categories')
        .delete()
        .eq('id', oldRow.id)
        .eq('user_id', userId);

      if (delErr) {
        // Historical transactions or EMI plans reference this category -> archive it safely
        const { error: archErr } = await client
          .from('categories')
          .update({ is_archived: true })
          .eq('id', oldRow.id)
          .eq('user_id', userId);
        if (archErr) {
          throw mapSupabaseError(archErr, `Cannot remove "${oldRow.name}".`);
        }
      }
    }

    return this.listCategories(userId);
  }

  async restoreDefaultCategories(userId: string): Promise<Category[]> {
    const client = getSupabaseClient();
    if (!client) throw new Error('Supabase client is not configured.');
    const { error } = await client.rpc('restore_default_categories');
    if (error) {
      throw mapSupabaseError(error, 'Failed to restore default categories.');
    }
    return this.listCategories(userId);
  }
}

class SupabaseEMIRepository implements IEMIRepository {
  async list(userId: string): Promise<EMIItem[]> {
    const client = getSupabaseClient();
    if (!client) throw new Error('Supabase client is not configured.');

    const [{ data: plans, error: plansErr }, { data: installments, error: instErr }] =
      await Promise.all([
        client
          .from('emi_plans')
          .select(
            'id, user_id, category_id, name, emi_category, monthly_installment_paise, total_installments, total_loan_paise, interest_rate_bps, start_date, due_day, status, next_installment_number, created_at, updated_at',
          )
          .eq('user_id', userId)
          .neq('status', 'archived')
          .order('start_date', { ascending: false }),
        client
          .from('emi_installments')
          .select(
            'id, user_id, emi_plan_id, transaction_id, installment_key, installment_number, amount_paise, paid_date, note',
          )
          .eq('user_id', userId)
          .order('installment_number', { ascending: true }),
      ]);

    if (plansErr) throw mapSupabaseError(plansErr, 'Failed to load EMI plans.');
    if (instErr) throw mapSupabaseError(instErr, 'Failed to load EMI installments.');

    const byPlan = new Map<string, EMIPaymentRecord[]>();
    for (const row of (installments ?? []) as EMIInstallmentRow[]) {
      const list = byPlan.get(row.emi_plan_id) ?? [];
      list.push(mapInstallmentRow(row));
      byPlan.set(row.emi_plan_id, list);
    }

    return ((plans ?? []) as EMIPlanRow[]).map((plan) =>
      mapEMIPlanRow(plan, byPlan.get(plan.id) ?? []),
    );
  }

  async upsert(userId: string, emi: EMIItem): Promise<EMIItem> {
    const client = getSupabaseClient();
    if (!client) throw new Error('Supabase client is not configured.');

    if (!isUuid(emi.id)) {
      throw new Error(
        'New EMI plans must be created with an initial payment via create_emi_and_record_first_payment.',
      );
    }

    const { data, error } = await client
      .from('emi_plans')
      .update({
        name: emi.name.trim(),
        emi_category: emi.emiCategory?.trim() || 'Other',
        category_id: emi.categoryId,
        monthly_installment_paise: Math.max(
          1,
          Math.trunc(emi.monthlyInstallmentPaise),
        ),
        total_installments: emi.totalInstallments,
        total_loan_paise: emi.totalLoanPaise,
        interest_rate_bps: emi.interestRateBps ?? null,
        due_day: Math.min(28, Math.max(1, Math.trunc(emi.dueDay || 5))),
        status: emi.status,
      })
      .eq('id', emi.id)
      .eq('user_id', userId)
      .select(
        'id, user_id, category_id, name, emi_category, monthly_installment_paise, total_installments, total_loan_paise, interest_rate_bps, start_date, due_day, status, next_installment_number, created_at, updated_at',
      )
      .single<EMIPlanRow>();

    if (error || !data) {
      throw mapSupabaseError(error, 'Failed to update EMI plan.');
    }
    return mapEMIPlanRow(data, emi.payments);
  }

  async remove(_userId: string, id: string): Promise<void> {
    const client = getSupabaseClient();
    if (!client) throw new Error('Supabase client is not configured.');

    const { error } = await client.rpc('archive_emi_plan', {
      p_emi_plan_id: id,
    });
    if (error) throw mapSupabaseError(error, 'Failed to archive EMI plan.');
  }

  async createWithFirstPayment(
    _userId: string,
    input: CreateEMIWithFirstPaymentInput,
  ): Promise<{ emi: EMIItem; transaction: Transaction; payment: EMIPaymentRecord }> {
    const client = getSupabaseClient();
    if (!client) throw new Error('Supabase client is not configured.');

    const { data, error } = await client.rpc(
      'create_emi_and_record_first_payment',
      {
        p_name: input.name.trim(),
        p_emi_category: input.emiCategory?.trim() || 'Other',
        p_category_id: input.categoryId,
        p_monthly_installment_paise: Math.max(
          1,
          Math.trunc(input.monthlyInstallmentPaise),
        ),
        p_installment_key: input.installmentKey,
        p_paid_date: input.paidDate,
        p_total_installments: input.totalInstallments ?? null,
        p_total_loan_paise: input.totalLoanPaise ?? null,
        p_interest_rate_bps: input.interestRateBps ?? null,
        p_due_day: Math.min(28, Math.max(1, Math.trunc(input.dueDay ?? 5))),
        p_note: input.note?.trim() || null,
        p_payment_method: input.paymentMethod ?? 'upi',
        p_idempotency_key: input.idempotencyKey ?? generateId('emi_create'),
      },
    );

    if (error || !data) {
      throw mapSupabaseError(error, 'Failed to create EMI plan.');
    }

    const res = data as {
      emi_plan: EMIPlanRow;
      transaction: TransactionRow;
      installment: EMIInstallmentRow;
    };
    const payment = mapInstallmentRow(res.installment);
    return {
      emi: mapEMIPlanRow(res.emi_plan, [payment]),
      transaction: mapTransactionRow(res.transaction),
      payment,
    };
  }

  async recordPayment(
    userId: string,
    params: {
      emi: EMIItem;
      installmentKey: string;
      paidDate: string;
      amountPaise?: number;
      note?: string;
      paymentMethod?: PaymentMethod;
      idempotencyKey?: string;
    },
  ): Promise<{ emi: EMIItem; transaction: Transaction; payment: EMIPaymentRecord }> {
    const client = getSupabaseClient();
    if (!client) throw new Error('Supabase client is not configured.');

    const { data, error } = await client.rpc('record_emi_payment', {
      p_emi_plan_id: params.emi.id,
      p_installment_key: params.installmentKey,
      p_paid_date: params.paidDate,
      p_amount_paise:
        params.amountPaise !== undefined
          ? Math.max(1, Math.trunc(params.amountPaise))
          : null,
      p_note: params.note?.trim() || null,
      p_payment_method: params.paymentMethod ?? 'upi',
      p_idempotency_key:
        params.idempotencyKey ?? `${params.emi.id}::${params.installmentKey}`,
    });

    if (error || !data) {
      throw mapSupabaseError(error, 'Failed to record EMI installment payment.');
    }

    const res = data as {
      emi_plan?: EMIPlanRow;
      transaction: TransactionRow;
      installment: EMIInstallmentRow;
    };
    const payment = mapInstallmentRow(res.installment);
    const updatedList = await this.list(userId);
    const refreshedEmi =
      updatedList.find((item) => item.id === params.emi.id) ??
      (res.emi_plan
        ? mapEMIPlanRow(res.emi_plan, [...params.emi.payments, payment])
        : { ...params.emi, payments: [...params.emi.payments, payment] });

    return {
      emi: refreshedEmi,
      transaction: mapTransactionRow(res.transaction),
      payment,
    };
  }

  async updatePayment(
    _userId: string,
    params: {
      installmentId: string;
      amountPaise?: number;
      paidDate?: string;
      note?: string;
      paymentMethod?: PaymentMethod;
    },
  ): Promise<void> {
    const client = getSupabaseClient();
    if (!client) throw new Error('Supabase client is not configured.');
    const { error } = await client.rpc('update_emi_payment', {
      p_installment_id: params.installmentId,
      p_amount_paise:
        params.amountPaise !== undefined ? Math.trunc(params.amountPaise) : null,
      p_paid_date: params.paidDate ?? null,
      p_note: params.note !== undefined ? params.note : null,
      p_payment_method: params.paymentMethod ?? null,
    });
    if (error) throw mapSupabaseError(error, 'Failed to update EMI payment.');
  }

  async reversePayment(
    _userId: string,
    params: { installmentId?: string; transactionId?: string },
  ): Promise<void> {
    const client = getSupabaseClient();
    if (!client) throw new Error('Supabase client is not configured.');
    const { error } = await client.rpc('reverse_emi_payment', {
      p_installment_id: params.installmentId ?? null,
      p_transaction_id: params.transactionId ?? null,
    });
    if (error) throw mapSupabaseError(error, 'Failed to reverse EMI payment.');
  }
}

class SupabaseSavingsRepository implements ISavingsRepository {
  async listGoals(): Promise<SavingsGoal[]> {
    return [];
  }

  async upsertGoal(): Promise<SavingsGoal> {
    throw new Error('Savings module is disabled in this release.');
  }

  async removeGoal(): Promise<void> {
    // Disabled module
  }

  async listTransfers(): Promise<SavingsTransfer[]> {
    return [];
  }

  async createTransfer(): Promise<SavingsTransfer> {
    throw new Error('Savings module is disabled in this release.');
  }
}

class SupabaseReportRepository implements IReportRepository {
  async getDashboardSummary(
    year: number,
    month: number,
  ): Promise<CloudDashboardSummary> {
    const client = getSupabaseClient();
    if (!client) throw new Error('Supabase client is not configured.');

    const { data, error } = await client.rpc('get_dashboard_summary', {
      p_year: year,
      p_month: month,
    });

    if (error || !data) {
      throw mapSupabaseError(error, 'Failed to load cloud dashboard summary.');
    }

    const raw = data as {
      month_key: string;
      opening_balance_paise: number;
      closing_balance_paise: number;
      available_balance_paise: number;
      salary_paise: number;
      parent_support_paise: number;
      relatives_paise: number;
      friends_paise: number;
      freelance_paise: number;
      bonus_paise: number;
      other_income_paise: number;
      total_income_paise: number;
      fixed_expenses_paise: number;
      variable_expenses_paise: number;
      total_expenses_paise: number;
      net_cash_flow_paise: number;
      recent_transactions?: TransactionRow[];
    };

    return {
      monthKey: raw.month_key,
      openingBalancePaise: Number(raw.opening_balance_paise ?? 0),
      closingBalancePaise: Number(raw.closing_balance_paise ?? 0),
      availableBalancePaise: Number(raw.available_balance_paise ?? 0),
      salaryPaise: Number(raw.salary_paise ?? 0),
      parentSupportPaise: Number(raw.parent_support_paise ?? 0),
      relativesPaise: Number(raw.relatives_paise ?? 0),
      friendsPaise: Number(raw.friends_paise ?? 0),
      freelancePaise: Number(raw.freelance_paise ?? 0),
      bonusPaise: Number(raw.bonus_paise ?? 0),
      otherIncomePaise: Number(raw.other_income_paise ?? 0),
      totalIncomePaise: Number(raw.total_income_paise ?? 0),
      fixedExpensesPaise: Number(raw.fixed_expenses_paise ?? 0),
      variableExpensesPaise: Number(raw.variable_expenses_paise ?? 0),
      totalExpensesPaise: Number(raw.total_expenses_paise ?? 0),
      netCashFlowPaise: Number(raw.net_cash_flow_paise ?? 0),
      recentTransactions: (raw.recent_transactions ?? []).map(mapTransactionRow),
    };
  }

  async getFinancialReport(
    range: ReportDateRange,
    filters: ReportFilters,
    emis: EMIItem[],
    referenceDateIST: string,
  ): Promise<CloudFinancialReport> {
    const client = getSupabaseClient();
    if (!client) throw new Error('Supabase client is not configured.');

    const { data, error } = await client.rpc('get_financial_report', {
      p_start: range.start,
      p_end: range.end,
      p_prev_start: range.previousStart,
      p_prev_end: range.previousEnd,
      p_type: filters.type,
      p_category_id:
        filters.categoryId !== 'all' && isUuid(filters.categoryId)
          ? filters.categoryId
          : null,
      p_payment_method: filters.paymentMethod,
      p_granularity: range.bucketGranularity,
    });

    if (error || !data) {
      throw mapSupabaseError(error, 'Failed to load financial report.');
    }

    const raw = data as {
      summary: {
        total_income_paise: number;
        total_expenses_paise: number;
        net_cash_flow_paise: number;
        prev_income_paise: number;
        prev_expenses_paise: number;
        prev_net_cash_flow_paise: number;
        income_change_pct: number | null;
        expense_change_pct: number | null;
        net_cash_flow_change_pct: number | null;
        total_emi_paid_paise: number;
        average_daily_expense_paise: number;
        total_transactions_count: number;
        income_count: number;
        expense_count: number;
        highest_expense: {
          id: string;
          amount_paise: number;
          transaction_date: string;
          note: string | null;
          category_id: string;
        } | null;
      };
      grouped_series: {
        key: string;
        label: string;
        full_label: string;
        income_paise: number;
        expense_paise: number;
      }[];
      expense_breakdown: {
        category_id: string;
        category_name: string;
        expense_group: 'fixed' | 'variable' | null;
        total_paise: number;
        transaction_count: number;
        percentage: number;
      }[];
      income_breakdown: {
        category_id: string;
        category_name: string;
        total_paise: number;
        transaction_count: number;
        percentage: number;
      }[];
      payment_methods: {
        method: PaymentMethodBucketKey;
        total_paise: number;
        income_paise: number;
        expense_paise: number;
        transaction_count: number;
        percentage: number;
      }[];
      emi_analysis: {
        period_emi_paid_paise: number;
        overall_emi_paid_paise: number;
        active_emi_count: number;
        upcoming_emi_amount_paise: number;
        unpaid_cycle_count: number;
        pending_installments_count: number | null;
        outstanding_principal_paise: number | null;
        remaining_scheduled_paise: number | null;
        emi_to_income_ratio_pct: number;
      };
    };

    const totalIncomePaise = Number(raw.summary.total_income_paise ?? 0);
    const totalEMIPaidPaise = Number(raw.summary.total_emi_paid_paise ?? 0);
    const highest = raw.summary.highest_expense;

    const upcomingFallback = calculateEMIReportAnalysis(
      emis,
      [],
      totalIncomePaise,
      referenceDateIST,
    );
    const upcomingSchedules: EMIUpcomingSchedule[] =
      upcomingFallback.upcomingSchedules;

    const expenseBreakdown: CategoryBreakdownItem[] = (
      raw.expense_breakdown ?? []
    ).map((item) => ({
      categoryId: item.category_id,
      categoryName: item.category_name,
      expenseGroup: item.expense_group === 'fixed' ? 'fixed' : 'variable',
      totalPaise: Number(item.total_paise ?? 0),
      percentage: Number(item.percentage ?? 0),
      transactionCount: Number(item.transaction_count ?? 0),
    }));

    const incomeBreakdown: CategoryBreakdownItem[] = (
      raw.income_breakdown ?? []
    ).map((item) => ({
      categoryId: item.category_id,
      categoryName: item.category_name,
      expenseGroup: 'variable',
      totalPaise: Number(item.total_paise ?? 0),
      percentage: Number(item.percentage ?? 0),
      transactionCount: Number(item.transaction_count ?? 0),
    }));

    return {
      summary: {
        totalIncomePaise,
        totalExpensesPaise: Number(raw.summary.total_expenses_paise ?? 0),
        netCashFlowPaise: Number(raw.summary.net_cash_flow_paise ?? 0),
        prevIncomePaise: Number(raw.summary.prev_income_paise ?? 0),
        prevExpensesPaise: Number(raw.summary.prev_expenses_paise ?? 0),
        prevNetCashFlowPaise: Number(raw.summary.prev_net_cash_flow_paise ?? 0),
        incomeChangePct:
          raw.summary.income_change_pct !== null
            ? Number(raw.summary.income_change_pct)
            : null,
        expenseChangePct:
          raw.summary.expense_change_pct !== null
            ? Number(raw.summary.expense_change_pct)
            : null,
        netCashFlowChangePct:
          raw.summary.net_cash_flow_change_pct !== null
            ? Number(raw.summary.net_cash_flow_change_pct)
            : null,
        totalEMIPaidPaise,
        averageDailyExpensePaise: Number(
          raw.summary.average_daily_expense_paise ?? 0,
        ),
        totalTransactionsCount: Number(
          raw.summary.total_transactions_count ?? 0,
        ),
        incomeCount: Number(raw.summary.income_count ?? 0),
        expenseCount: Number(raw.summary.expense_count ?? 0),
        highestExpenseTx: highest
          ? {
              id: highest.id,
              userId: '',
              type: 'expense',
              amountPaise: Number(highest.amount_paise ?? 0),
              categoryId: highest.category_id,
              date: highest.transaction_date,
              note: highest.note ?? undefined,
              createdAt: '',
              updatedAt: '',
            }
          : null,
        emiBurdenPct: Number(raw.emi_analysis.emi_to_income_ratio_pct ?? 0),
      },
      groupedSeries: (raw.grouped_series ?? []).map((pt) => ({
        key: pt.key,
        label: pt.label,
        fullLabel: pt.full_label,
        incomePaise: Number(pt.income_paise ?? 0),
        expensePaise: Number(pt.expense_paise ?? 0),
      })),
      expenseBreakdown,
      incomeBreakdown,
      paymentMethods: (raw.payment_methods ?? []).map((pm) => ({
        method: pm.method,
        label: PAYMENT_METHOD_LABELS[pm.method] ?? pm.method,
        totalPaise: Number(pm.total_paise ?? 0),
        incomePaise: Number(pm.income_paise ?? 0),
        expensePaise: Number(pm.expense_paise ?? 0),
        transactionCount: Number(pm.transaction_count ?? 0),
        percentage: Number(pm.percentage ?? 0),
      })),
      emiAnalysis: {
        periodEMIPaidPaise: Number(
          raw.emi_analysis.period_emi_paid_paise ?? totalEMIPaidPaise,
        ),
        overallEMIPaidPaise: Number(raw.emi_analysis.overall_emi_paid_paise ?? 0),
        upcomingEMIAmountPaise: Number(
          raw.emi_analysis.upcoming_emi_amount_paise ?? 0,
        ),
        activeEMICount: Number(raw.emi_analysis.active_emi_count ?? 0),
        unpaidCycleCount: Number(raw.emi_analysis.unpaid_cycle_count ?? 0),
        pendingInstallmentsCount:
          raw.emi_analysis.pending_installments_count !== null
            ? Number(raw.emi_analysis.pending_installments_count)
            : null,
        outstandingLoanPaise:
          raw.emi_analysis.outstanding_principal_paise !== null
            ? Number(raw.emi_analysis.outstanding_principal_paise)
            : null,
        outstandingPrincipalPaise:
          raw.emi_analysis.outstanding_principal_paise !== null
            ? Number(raw.emi_analysis.outstanding_principal_paise)
            : null,
        remainingScheduledPaise:
          raw.emi_analysis.remaining_scheduled_paise !== null
            ? Number(raw.emi_analysis.remaining_scheduled_paise)
            : null,
        emiToIncomeRatioPct: Number(
          raw.emi_analysis.emi_to_income_ratio_pct ?? 0,
        ),
        upcomingSchedules,
      },
    };
  }
}

export function createSupabaseRepositories(): IDataRepositorySet {
  return {
    auth: new SupabaseAuthRepository(),
    transactions: new SupabaseTransactionRepository(),
    budgets: new SupabaseBudgetRepository(),
    emis: new SupabaseEMIRepository(),
    savings: new SupabaseSavingsRepository(),
    reports: new SupabaseReportRepository(),
    async clearAllData() {
      const client = getSupabaseClient();
      if (!client) throw new Error('Supabase client is not configured.');
      const { error } = await client.rpc('clear_user_financial_data', {
        p_reseed_defaults: false,
      });
      if (error) {
        throw mapSupabaseError(error, 'Failed to reset cloud financial data.');
      }
    },
    async importLegacyData(
      rawPayload: Record<string, unknown>,
      idempotencyKey: string,
      replaceOpeningBalance = false,
    ): Promise<LegacyImportResult> {
      const client = getSupabaseClient();
      if (!client) throw new Error('Supabase client is not configured.');
      const { data, error } = await client.rpc('import_legacy_financial_data', {
        p_payload: rawPayload,
        p_idempotency_key: idempotencyKey,
        p_replace_opening_balance: replaceOpeningBalance,
      });
      if (error || !data) {
        throw mapSupabaseError(
          error,
          'Failed to import financial data into Supabase.',
        );
      }
      const res = data as {
        idempotent_replay?: boolean;
        summary?: {
          transactions_imported?: number;
          emi_plans_imported?: number;
          emi_installments_imported?: number;
          categories_imported?: number;
        };
      };
      return {
        idempotentReplay: Boolean(res.idempotent_replay),
        transactionsImported: Number(res.summary?.transactions_imported ?? 0),
        emiPlansImported: Number(res.summary?.emi_plans_imported ?? 0),
        emiInstallmentsImported: Number(
          res.summary?.emi_installments_imported ?? 0,
        ),
        categoriesImported: Number(res.summary?.categories_imported ?? 0),
      };
    },
  };
}

let cachedRepos: IDataRepositorySet | null = null;

export function getActiveRepositories(): IDataRepositorySet {
  if (!cachedRepos) {
    cachedRepos = isSupabaseConfigured()
      ? createSupabaseRepositories()
      : createAsyncStorageRepositories();
  }
  return cachedRepos;
}

export { buildCategoryMap };
