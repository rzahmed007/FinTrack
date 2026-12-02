import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import {
  DEFAULT_CATEGORIES,
  DEFAULT_USER_ID,
  createEmptyBudgetConfig,
} from '@/data/defaults';
import { generateId } from '@/lib/utils';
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
  SavingsGoal,
  SavingsTransfer,
  Transaction,
  UserProfile,
} from '@/types/finance';

export const DATA_STORAGE_KEY = 'fintrack_local_data_v2';
export const SESSION_STORAGE_KEY = 'fintrack_local_session_v2';

export interface StoredFinanceState {
  user: UserProfile;
  categories: Category[];
  budgetsByMonth: Record<string, BudgetConfig>;
  transactions: Transaction[];
  emis: EMIItem[];
  savingsGoals: SavingsGoal[];
  savingsTransfers: SavingsTransfer[];
  migratedIncomeSourcesV1?: boolean;
}

export interface FinanceBackupEnvelope {
  app: 'FinTrack';
  version: 2;
  exportedAt: string;
  data: StoredFinanceState;
}

export interface ImportBackupSummary {
  transactionsCount: number;
  categoriesCount: number;
  emisCount: number;
  savingsGoalsCount: number;
}

function deriveNameFromEmail(email: string): string {
  const local = email.split('@')[0]?.trim() || 'FinTrack User';
  return local
    .split(/[._-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function createEmptyState(email = ''): StoredFinanceState {
  const user: UserProfile = {
    id: DEFAULT_USER_ID,
    name: email ? deriveNameFromEmail(email) : 'FinTrack User',
    email,
    currency: 'INR',
    timezone: 'Asia/Kolkata',
    initialOpeningBalancePaise: 0,
    isDemoUser: false,
  };

  return {
    user,
    categories: DEFAULT_CATEGORIES,
    budgetsByMonth: {
      default: createEmptyBudgetConfig(user.id, 'default'),
    },
    transactions: [],
    emis: [],
    savingsGoals: [],
    savingsTransfers: [],
    migratedIncomeSourcesV1: true,
  };
}

let inMemoryStateCache: StoredFinanceState | null = null;
let ephemeralSession: AuthSession | null = null;

async function readState(): Promise<StoredFinanceState> {
  if (inMemoryStateCache) {
    return inMemoryStateCache;
  }

  try {
    const raw = await AsyncStorage.getItem(DATA_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as StoredFinanceState;
      if (parsed && Array.isArray(parsed.transactions)) {
        const hasEmiTx = parsed.transactions.some(
          (tx) => tx.categoryId === 'ac_emi',
        );
        let migrated = false;
        if (
          !hasEmiTx &&
          Array.isArray(parsed.categories) &&
          parsed.categories.some((c) => c.id === 'ac_emi' && c.isDefault)
        ) {
          parsed.categories = parsed.categories.filter(
            (c) => !(c.id === 'ac_emi' && c.isDefault),
          );
          migrated = true;
        }
        if (
          !parsed.migratedIncomeSourcesV1 &&
          Array.isArray(parsed.categories)
        ) {
          const existingIds = new Set(parsed.categories.map((c) => c.id));
          const missingIncomeDefaults = DEFAULT_CATEGORIES.filter(
            (c) => c.type === 'income' && !existingIds.has(c.id),
          );
          if (missingIncomeDefaults.length > 0) {
            parsed.categories = [
              ...parsed.categories,
              ...missingIncomeDefaults,
            ];
          }
          parsed.migratedIncomeSourcesV1 = true;
          migrated = true;
        }
        if (migrated) {
          await writeState(parsed);
        }
        inMemoryStateCache = parsed;
        return parsed;
      }
    }
  } catch {
    // Corrupted state falls back to a clean empty workspace
  }

  const initial = createEmptyState();
  await writeState(initial);
  return initial;
}

async function writeState(state: StoredFinanceState): Promise<void> {
  inMemoryStateCache = state;
  await AsyncStorage.setItem(DATA_STORAGE_KEY, JSON.stringify(state));
}

export async function exportFinanceBackup(): Promise<string> {
  const state = await readState();
  const envelope: FinanceBackupEnvelope = {
    app: 'FinTrack',
    version: 2,
    exportedAt: new Date().toISOString(),
    data: state,
  };
  return JSON.stringify(envelope, null, 2);
}

/**
 * Safely imports either a FinTrack backup envelope OR raw `fintrack_local_data_v2`
 * JSON exported from the legacy web LocalStorage before web removal.
 */
export async function importFinanceBackup(
  rawJson: string,
): Promise<ImportBackupSummary> {
  const parsed = JSON.parse(rawJson) as
    | Partial<FinanceBackupEnvelope>
    | Partial<StoredFinanceState>;

  const candidate =
    parsed &&
    typeof parsed === 'object' &&
    'data' in parsed &&
    parsed.data &&
    typeof parsed.data === 'object'
      ? (parsed.data as Partial<StoredFinanceState>)
      : (parsed as Partial<StoredFinanceState>);

  if (!candidate || !Array.isArray(candidate.transactions)) {
    throw new Error(
      'Invalid FinTrack backup JSON. Expected transactions and categories from FinTrack export or browser localStorage.',
    );
  }

  const current = await readState();
  const nextState: StoredFinanceState = {
    user: candidate.user?.id ? candidate.user : current.user,
    categories:
      Array.isArray(candidate.categories) && candidate.categories.length > 0
        ? candidate.categories
        : current.categories,
    budgetsByMonth:
      candidate.budgetsByMonth && typeof candidate.budgetsByMonth === 'object'
        ? candidate.budgetsByMonth
        : current.budgetsByMonth,
    transactions: candidate.transactions,
    emis: Array.isArray(candidate.emis) ? candidate.emis : [],
    savingsGoals: Array.isArray(candidate.savingsGoals)
      ? candidate.savingsGoals
      : [],
    savingsTransfers: Array.isArray(candidate.savingsTransfers)
      ? candidate.savingsTransfers
      : [],
  };

  await writeState(nextState);

  return {
    transactionsCount: nextState.transactions.length,
    categoriesCount: nextState.categories.length,
    emisCount: nextState.emis.length,
    savingsGoalsCount: nextState.savingsGoals.length,
  };
}

class AsyncStorageAuthRepository implements IAuthRepository {
  async getSession(): Promise<AuthSession | null> {
    if (ephemeralSession) return ephemeralSession;
    try {
      const raw = await SecureStore.getItemAsync(SESSION_STORAGE_KEY);
      if (!raw) return null;
      return JSON.parse(raw) as AuthSession;
    } catch {
      return null;
    }
  }

  async signIn(credentials: SignInCredentials): Promise<AuthSession> {
    const state = await readState();
    const trimmedIdentifier = (credentials.email ?? credentials.phone ?? '').trim();
    const user: UserProfile = {
      ...state.user,
      email: credentials.email?.trim() || state.user.email,
      name:
        state.user.name === 'FinTrack User' && trimmedIdentifier
          ? deriveNameFromEmail(trimmedIdentifier)
          : state.user.name,
    };
    state.user = user;
    await writeState(state);

    const session: AuthSession = {
      user,
      isAuthenticated: true,
      rememberMe: credentials.rememberMe,
      signedInAt: new Date().toISOString(),
      mode: 'demo',
    };

    if (credentials.rememberMe) {
      ephemeralSession = null;
      await SecureStore.setItemAsync(
        SESSION_STORAGE_KEY,
        JSON.stringify(session),
      );
    } else {
      ephemeralSession = session;
      await SecureStore.deleteItemAsync(SESSION_STORAGE_KEY);
    }

    return session;
  }

  async signOut(): Promise<void> {
    ephemeralSession = null;
    await SecureStore.deleteItemAsync(SESSION_STORAGE_KEY);
  }

  async updateProfile(patch: Partial<UserProfile>): Promise<UserProfile> {
    const state = await readState();
    state.user = { ...state.user, ...patch };
    await writeState(state);

    const existing = await this.getSession();
    if (existing) {
      const updatedSession: AuthSession = { ...existing, user: state.user };
      if (existing.rememberMe) {
        await SecureStore.setItemAsync(
          SESSION_STORAGE_KEY,
          JSON.stringify(updatedSession),
        );
      } else {
        ephemeralSession = updatedSession;
      }
    }

    return state.user;
  }
}

class AsyncStorageTransactionRepository implements ITransactionRepository {
  async list(_userId: string): Promise<Transaction[]> {
    const state = await readState();
    return [...state.transactions].sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      return b.createdAt.localeCompare(a.createdAt);
    });
  }

  async create(
    userId: string,
    input: CreateTransactionInput,
  ): Promise<Transaction> {
    const state = await readState();
    const now = new Date().toISOString();
    const tx: Transaction = {
      id: generateId('tx'),
      userId: userId || DEFAULT_USER_ID,
      type: input.type,
      amountPaise: Math.max(0, Math.trunc(input.amountPaise)),
      categoryId: input.categoryId,
      date: input.date,
      note: input.note?.trim() || undefined,
      paymentMethod: input.paymentMethod,
      isInternalTransfer: input.isInternalTransfer,
      emiId: input.emiId,
      emiInstallmentKey: input.emiInstallmentKey,
      createdAt: now,
      updatedAt: now,
    };
    state.transactions = [tx, ...state.transactions];
    await writeState(state);
    return tx;
  }

  async update(
    _userId: string,
    id: string,
    patch: Partial<CreateTransactionInput>,
  ): Promise<Transaction> {
    const state = await readState();
    const idx = state.transactions.findIndex((t) => t.id === id);
    if (idx === -1) {
      throw new Error('Transaction not found.');
    }
    const existing = state.transactions[idx];
    const updated: Transaction = {
      ...existing,
      ...patch,
      amountPaise:
        patch.amountPaise !== undefined
          ? Math.max(0, Math.trunc(patch.amountPaise))
          : existing.amountPaise,
      note:
        patch.note !== undefined ? patch.note.trim() || undefined : existing.note,
      updatedAt: new Date().toISOString(),
    };
    state.transactions[idx] = updated;
    await writeState(state);
    return updated;
  }

  async remove(_userId: string, id: string): Promise<void> {
    const state = await readState();
    const target = state.transactions.find((t) => t.id === id);
    state.transactions = state.transactions.filter((t) => t.id !== id);

    if (target?.emiId && target.emiInstallmentKey) {
      state.emis = state.emis.map((emi) => {
        if (emi.id !== target.emiId) return emi;
        const nextPayments = emi.payments.filter(
          (p) => p.transactionId !== target.id,
        );
        const isCompleted =
          emi.totalInstallments !== null &&
          nextPayments.length >= emi.totalInstallments;
        return {
          ...emi,
          payments: nextPayments,
          status: isCompleted ? 'completed' : 'active',
          updatedAt: new Date().toISOString(),
        };
      });
    }

    await writeState(state);
  }
}

class AsyncStorageBudgetRepository implements IBudgetRepository {
  async getBudgetConfig(userId: string, monthKey: string): Promise<BudgetConfig> {
    const state = await readState();
    const exact = state.budgetsByMonth[monthKey];
    if (exact) return exact;

    const base =
      state.budgetsByMonth.default ?? createEmptyBudgetConfig(userId, 'default');
    return {
      ...base,
      id: `budget_${monthKey}`,
      monthKey,
    };
  }

  async saveBudgetConfig(
    _userId: string,
    config: BudgetConfig,
  ): Promise<BudgetConfig> {
    const state = await readState();
    const updated: BudgetConfig = {
      ...config,
      updatedAt: new Date().toISOString(),
    };
    state.budgetsByMonth[config.monthKey] = updated;
    state.budgetsByMonth.default = {
      ...updated,
      id: 'budget_default',
      monthKey: 'default',
    };
    await writeState(state);
    return updated;
  }

  async listCategories(_userId: string): Promise<Category[]> {
    const state = await readState();
    return [...state.categories].sort((a, b) => a.sortOrder - b.sortOrder);
  }

  async saveCategories(
    _userId: string,
    categories: Category[],
  ): Promise<Category[]> {
    const state = await readState();
    state.categories = categories;
    await writeState(state);
    return categories;
  }
}

class AsyncStorageEMIRepository implements IEMIRepository {
  async list(_userId: string): Promise<EMIItem[]> {
    const state = await readState();
    return state.emis;
  }

  async upsert(_userId: string, emi: EMIItem): Promise<EMIItem> {
    const state = await readState();
    const idx = state.emis.findIndex((e) => e.id === emi.id);
    const updated: EMIItem = { ...emi, updatedAt: new Date().toISOString() };
    if (idx === -1) {
      state.emis = [...state.emis, updated];
    } else {
      state.emis[idx] = updated;
    }
    await writeState(state);
    return updated;
  }

  async remove(_userId: string, id: string): Promise<void> {
    const state = await readState();
    state.emis = state.emis.filter((e) => e.id !== id);
    await writeState(state);
  }
}

class AsyncStorageSavingsRepository implements ISavingsRepository {
  async listGoals(_userId: string): Promise<SavingsGoal[]> {
    const state = await readState();
    return state.savingsGoals;
  }

  async upsertGoal(_userId: string, goal: SavingsGoal): Promise<SavingsGoal> {
    const state = await readState();
    const idx = state.savingsGoals.findIndex((g) => g.id === goal.id);
    const updated: SavingsGoal = { ...goal, updatedAt: new Date().toISOString() };
    if (idx === -1) {
      state.savingsGoals = [...state.savingsGoals, updated];
    } else {
      state.savingsGoals[idx] = updated;
    }
    await writeState(state);
    return updated;
  }

  async removeGoal(_userId: string, id: string): Promise<void> {
    const state = await readState();
    state.savingsGoals = state.savingsGoals.filter((g) => g.id !== id);
    state.savingsTransfers = state.savingsTransfers.filter((t) => t.goalId !== id);
    await writeState(state);
  }

  async listTransfers(_userId: string): Promise<SavingsTransfer[]> {
    const state = await readState();
    return [...state.savingsTransfers].sort((a, b) =>
      b.date.localeCompare(a.date),
    );
  }

  async createTransfer(
    userId: string,
    transfer: Omit<SavingsTransfer, 'id' | 'userId' | 'createdAt'>,
  ): Promise<SavingsTransfer> {
    const state = await readState();
    const item: SavingsTransfer = {
      ...transfer,
      id: generateId('st'),
      userId: userId || DEFAULT_USER_ID,
      amountPaise: Math.max(0, Math.trunc(transfer.amountPaise)),
      createdAt: new Date().toISOString(),
    };
    state.savingsTransfers = [item, ...state.savingsTransfers];
    await writeState(state);
    return item;
  }
}

export function createAsyncStorageRepositories(): IDataRepositorySet {
  return {
    auth: new AsyncStorageAuthRepository(),
    transactions: new AsyncStorageTransactionRepository(),
    budgets: new AsyncStorageBudgetRepository(),
    emis: new AsyncStorageEMIRepository(),
    savings: new AsyncStorageSavingsRepository(),
    async clearAllData() {
      const current = await readState();
      const blank = createEmptyState(current.user.email);
      blank.user.name = current.user.name;
      await writeState(blank);
    },
  };
}
