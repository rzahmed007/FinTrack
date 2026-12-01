import {
  DEFAULT_CATEGORIES,
  createEmptyBudgetConfig,
} from '@/data/defaults';
import { getSupabaseClient, isSupabaseConfigured } from '@/lib/supabase';
import { createAsyncStorageRepositories } from '@/repositories/asyncStorageRepository';
import type {
  CreateTransactionInput,
  IAuthRepository,
  IBudgetRepository,
  IDataRepositorySet,
  IEMIRepository,
  ISavingsRepository,
  ITransactionRepository,
  SignInCredentials,
} from '@/repositories/interfaces';
import type {
  AuthSession,
  BudgetConfig,
  Category,
  EMIItem,
  PaymentMethod,
  SavingsGoal,
  SavingsTransfer,
  Transaction,
  UserProfile,
} from '@/types/finance';

export { isSupabaseConfigured };

function toUserProfile(supabaseUser: {
  id: string;
  email?: string;
  user_metadata?: Record<string, unknown>;
}): UserProfile {
  const meta = supabaseUser.user_metadata ?? {};
  return {
    id: supabaseUser.id,
    name:
      typeof meta.name === 'string' && meta.name.trim()
        ? meta.name.trim()
        : supabaseUser.email?.split('@')[0] || 'FinTrack User',
    email: supabaseUser.email ?? '',
    currency: 'INR',
    timezone: 'Asia/Kolkata',
    initialOpeningBalancePaise:
      typeof meta.initialOpeningBalancePaise === 'number'
        ? Math.trunc(meta.initialOpeningBalancePaise)
        : 0,
    isDemoUser: false,
  };
}

class SupabaseAuthRepository implements IAuthRepository {
  async getSession(): Promise<AuthSession | null> {
    const client = getSupabaseClient();
    if (!client) return null;
    const { data, error } = await client.auth.getSession();
    if (error || !data.session?.user) return null;
    return {
      user: toUserProfile(data.session.user),
      isAuthenticated: true,
      rememberMe: true,
      signedInAt: data.session.user.last_sign_in_at ?? new Date().toISOString(),
      mode: 'supabase',
    };
  }

  async signIn(credentials: SignInCredentials): Promise<AuthSession> {
    const client = getSupabaseClient();
    if (!client) {
      throw new Error('Supabase client is not configured.');
    }
    const { data, error } = await client.auth.signInWithPassword({
      email: credentials.email.trim(),
      password: credentials.password,
    });
    if (error || !data.user) {
      throw new Error(error?.message ?? 'Unable to sign in with Supabase.');
    }
    return {
      user: toUserProfile(data.user),
      isAuthenticated: true,
      rememberMe: credentials.rememberMe,
      signedInAt: new Date().toISOString(),
      mode: 'supabase',
    };
  }

  async signOut(): Promise<void> {
    const client = getSupabaseClient();
    if (!client) return;
    await client.auth.signOut();
  }

  async updateProfile(patch: Partial<UserProfile>): Promise<UserProfile> {
    const client = getSupabaseClient();
    if (!client) {
      throw new Error('Supabase client is not configured.');
    }
    const { data, error } = await client.auth.updateUser({
      data: {
        name: patch.name,
        initialOpeningBalancePaise: patch.initialOpeningBalancePaise,
      },
    });
    if (error || !data.user) {
      throw new Error(error?.message ?? 'Failed to update profile.');
    }
    return toUserProfile(data.user);
  }
}

class SupabaseTransactionRepository implements ITransactionRepository {
  async list(userId: string): Promise<Transaction[]> {
    const client = getSupabaseClient()!;
    const { data, error } = await client
      .from('transactions')
      .select('*')
      .eq('user_id', userId)
      .order('date', { ascending: false })
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return (data ?? []).map((row) => ({
      id: row.id,
      userId: row.user_id,
      type: row.type,
      amountPaise: row.amount_paise,
      categoryId: row.category_id,
      date: row.date,
      note: row.note ?? undefined,
      paymentMethod:
        (row as { payment_method?: PaymentMethod }).payment_method ?? undefined,
      isInternalTransfer:
        (row as { is_internal_transfer?: boolean }).is_internal_transfer ??
        undefined,
      emiId: row.emi_id ?? undefined,
      emiInstallmentKey: row.emi_installment_key ?? undefined,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
  }

  async create(
    userId: string,
    input: CreateTransactionInput,
  ): Promise<Transaction> {
    const client = getSupabaseClient()!;
    const { data, error } = await client
      .from('transactions')
      .insert({
        user_id: userId,
        type: input.type,
        amount_paise: Math.max(0, Math.trunc(input.amountPaise)),
        category_id: input.categoryId,
        date: input.date,
        note: input.note?.trim() || null,
        emi_id: input.emiId ?? null,
        emi_installment_key: input.emiInstallmentKey ?? null,
      })
      .select('*')
      .single();
    if (error || !data) throw new Error(error?.message ?? 'Failed to create transaction.');
    return {
      id: data.id,
      userId: data.user_id,
      type: data.type,
      amountPaise: data.amount_paise,
      categoryId: data.category_id,
      date: data.date,
      note: data.note ?? undefined,
      emiId: data.emi_id ?? undefined,
      emiInstallmentKey: data.emi_installment_key ?? undefined,
      createdAt: data.created_at,
      updatedAt: data.updated_at,
    };
  }

  async update(
    userId: string,
    id: string,
    patch: Partial<CreateTransactionInput>,
  ): Promise<Transaction> {
    const client = getSupabaseClient()!;
    const payload: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (patch.type !== undefined) payload.type = patch.type;
    if (patch.amountPaise !== undefined) {
      payload.amount_paise = Math.max(0, Math.trunc(patch.amountPaise));
    }
    if (patch.categoryId !== undefined) payload.category_id = patch.categoryId;
    if (patch.date !== undefined) payload.date = patch.date;
    if (patch.note !== undefined) payload.note = patch.note.trim() || null;

    const { data, error } = await client
      .from('transactions')
      .update(payload)
      .eq('id', id)
      .eq('user_id', userId)
      .select('*')
      .single();
    if (error || !data) throw new Error(error?.message ?? 'Failed to update transaction.');
    return {
      id: data.id,
      userId: data.user_id,
      type: data.type,
      amountPaise: data.amount_paise,
      categoryId: data.category_id,
      date: data.date,
      note: data.note ?? undefined,
      emiId: data.emi_id ?? undefined,
      emiInstallmentKey: data.emi_installment_key ?? undefined,
      createdAt: data.created_at,
      updatedAt: data.updated_at,
    };
  }

  async remove(userId: string, id: string): Promise<void> {
    const client = getSupabaseClient()!;
    const { error } = await client
      .from('transactions')
      .delete()
      .eq('id', id)
      .eq('user_id', userId);
    if (error) throw new Error(error.message);
  }
}

class SupabaseBudgetRepository implements IBudgetRepository {
  async getBudgetConfig(userId: string, monthKey: string): Promise<BudgetConfig> {
    const client = getSupabaseClient()!;
    const { data } = await client
      .from('budget_configs')
      .select('*')
      .eq('user_id', userId)
      .in('month_key', [monthKey, 'default']);

    const exact = data?.find((r) => r.month_key === monthKey);
    const row = exact ?? data?.find((r) => r.month_key === 'default');
    if (!row) return createEmptyBudgetConfig(userId, monthKey);
    return {
      id: row.id,
      userId: row.user_id,
      monthKey,
      plannedSalaryPaise: row.planned_salary_paise,
      plannedFixedPayments: row.planned_fixed_payments ?? [],
      categoryAllocationsPaise: row.category_allocations_paise ?? {},
      updatedAt: row.updated_at,
    };
  }

  async saveBudgetConfig(
    userId: string,
    config: BudgetConfig,
  ): Promise<BudgetConfig> {
    const client = getSupabaseClient()!;
    const updatedAt = new Date().toISOString();
    const { error } = await client.from('budget_configs').upsert(
      {
        user_id: userId,
        month_key: config.monthKey,
        planned_salary_paise: config.plannedSalaryPaise,
        planned_fixed_payments: config.plannedFixedPayments,
        category_allocations_paise: config.categoryAllocationsPaise,
        updated_at: updatedAt,
      },
      { onConflict: 'user_id,month_key' },
    );
    if (error) throw new Error(error.message);
    return { ...config, updatedAt };
  }

  async listCategories(userId: string): Promise<Category[]> {
    const client = getSupabaseClient()!;
    const { data, error } = await client
      .from('categories')
      .select('*')
      .eq('user_id', userId)
      .order('sort_order', { ascending: true });
    if (error) throw new Error(error.message);
    if (!data || data.length === 0) return DEFAULT_CATEGORIES;
    return data.map((c) => ({
      id: c.id,
      name: c.name,
      type: c.type,
      expenseGroup: c.expense_group ?? undefined,
      icon: c.icon,
      isDefault: c.is_default,
      sortOrder: c.sort_order,
    }));
  }

  async saveCategories(
    userId: string,
    categories: Category[],
  ): Promise<Category[]> {
    const client = getSupabaseClient()!;
    await client.from('categories').delete().eq('user_id', userId);
    if (categories.length > 0) {
      const { error } = await client.from('categories').insert(
        categories.map((c, idx) => ({
          id: c.id,
          user_id: userId,
          name: c.name,
          type: c.type,
          expense_group: c.expenseGroup ?? null,
          icon: c.icon,
          is_default: c.isDefault,
          sort_order: c.sortOrder ?? idx + 1,
        })),
      );
      if (error) throw new Error(error.message);
    }
    return categories;
  }
}

class SupabaseEMIRepository implements IEMIRepository {
  async list(userId: string): Promise<EMIItem[]> {
    const client = getSupabaseClient()!;
    const { data, error } = await client
      .from('emis')
      .select('*')
      .eq('user_id', userId);
    if (error) throw new Error(error.message);
    return (data ?? []).map((e) => ({
      id: e.id,
      userId: e.user_id,
      name: e.name,
      categoryId: e.category_id,
      monthlyInstallmentPaise: e.monthly_installment_paise,
      totalInstallments: e.total_installments,
      totalLoanPaise: e.total_loan_paise,
      startDate: e.start_date,
      dueDay: e.due_day,
      status: e.status,
      payments: e.payments ?? [],
      createdAt: e.created_at,
      updatedAt: e.updated_at,
    }));
  }

  async upsert(userId: string, emi: EMIItem): Promise<EMIItem> {
    const client = getSupabaseClient()!;
    const updatedAt = new Date().toISOString();
    const { error } = await client.from('emis').upsert({
      id: emi.id,
      user_id: userId,
      name: emi.name,
      category_id: emi.categoryId,
      monthly_installment_paise: emi.monthlyInstallmentPaise,
      total_installments: emi.totalInstallments,
      total_loan_paise: emi.totalLoanPaise,
      start_date: emi.startDate,
      due_day: emi.dueDay,
      status: emi.status,
      payments: emi.payments,
      created_at: emi.createdAt,
      updated_at: updatedAt,
    });
    if (error) throw new Error(error.message);
    return { ...emi, updatedAt };
  }

  async remove(userId: string, id: string): Promise<void> {
    const client = getSupabaseClient()!;
    const { error } = await client
      .from('emis')
      .delete()
      .eq('id', id)
      .eq('user_id', userId);
    if (error) throw new Error(error.message);
  }
}

class SupabaseSavingsRepository implements ISavingsRepository {
  async listGoals(userId: string): Promise<SavingsGoal[]> {
    const client = getSupabaseClient()!;
    const { data, error } = await client
      .from('savings_goals')
      .select('*')
      .eq('user_id', userId);
    if (error) throw new Error(error.message);
    return (data ?? []).map((g) => ({
      id: g.id,
      userId: g.user_id,
      name: g.name,
      targetPaise: g.target_paise,
      targetDate: g.target_date ?? undefined,
      note: g.note ?? undefined,
      createdAt: g.created_at,
      updatedAt: g.updated_at,
    }));
  }

  async upsertGoal(userId: string, goal: SavingsGoal): Promise<SavingsGoal> {
    const client = getSupabaseClient()!;
    const updatedAt = new Date().toISOString();
    const { error } = await client.from('savings_goals').upsert({
      id: goal.id,
      user_id: userId,
      name: goal.name,
      target_paise: goal.targetPaise,
      target_date: goal.targetDate ?? null,
      note: goal.note ?? null,
      created_at: goal.createdAt,
      updated_at: updatedAt,
    });
    if (error) throw new Error(error.message);
    return { ...goal, updatedAt };
  }

  async removeGoal(userId: string, id: string): Promise<void> {
    const client = getSupabaseClient()!;
    await client
      .from('savings_transfers')
      .delete()
      .eq('goal_id', id)
      .eq('user_id', userId);
    const { error } = await client
      .from('savings_goals')
      .delete()
      .eq('id', id)
      .eq('user_id', userId);
    if (error) throw new Error(error.message);
  }

  async listTransfers(userId: string): Promise<SavingsTransfer[]> {
    const client = getSupabaseClient()!;
    const { data, error } = await client
      .from('savings_transfers')
      .select('*')
      .eq('user_id', userId)
      .order('date', { ascending: false });
    if (error) throw new Error(error.message);
    return (data ?? []).map((t) => ({
      id: t.id,
      userId: t.user_id,
      goalId: t.goal_id,
      type: t.type,
      amountPaise: t.amount_paise,
      date: t.date,
      note: t.note ?? undefined,
      createdAt: t.created_at,
    }));
  }

  async createTransfer(
    userId: string,
    transfer: Omit<SavingsTransfer, 'id' | 'userId' | 'createdAt'>,
  ): Promise<SavingsTransfer> {
    const client = getSupabaseClient()!;
    const { data, error } = await client
      .from('savings_transfers')
      .insert({
        user_id: userId,
        goal_id: transfer.goalId,
        type: transfer.type,
        amount_paise: Math.max(0, Math.trunc(transfer.amountPaise)),
        date: transfer.date,
        note: transfer.note ?? null,
      })
      .select('*')
      .single();
    if (error || !data) throw new Error(error?.message ?? 'Failed to record transfer.');
    return {
      id: data.id,
      userId: data.user_id,
      goalId: data.goal_id,
      type: data.type,
      amountPaise: data.amount_paise,
      date: data.date,
      note: data.note ?? undefined,
      createdAt: data.created_at,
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
    async clearAllData() {
      const client = getSupabaseClient();
      if (!client) return;
      const { data } = await client.auth.getUser();
      const userId = data.user?.id;
      if (!userId) return;
      await Promise.all([
        client.from('transactions').delete().eq('user_id', userId),
        client.from('budget_configs').delete().eq('user_id', userId),
        client.from('emis').delete().eq('user_id', userId),
        client.from('savings_transfers').delete().eq('user_id', userId),
        client.from('savings_goals').delete().eq('user_id', userId),
      ]);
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
