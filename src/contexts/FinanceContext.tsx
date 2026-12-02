import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState } from 'react-native';
import {
  DEFAULT_CATEGORIES,
  DEFAULT_USER_ID,
  createEmptyBudgetConfig,
} from '@/data/defaults';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { hapticLight, hapticSelection } from '@/lib/haptics';
import { isSupabaseConfigured } from '@/lib/supabase';
import { generateId } from '@/lib/utils';
import {
  DATA_STORAGE_KEY,
  type FinanceBackupEnvelope,
  type ImportBackupSummary,
  type StoredFinanceState,
  exportFinanceBackup,
  importFinanceBackup,
} from '@/repositories/asyncStorageRepository';
import type {
  CloudDashboardSummary,
  CloudFinancialReport,
  CreateEMIWithFirstPaymentInput,
  CreateTransactionInput,
  LegacyImportResult,
  TransactionQueryOptions,
} from '@/repositories/interfaces';
import { getActiveRepositories } from '@/repositories/supabaseRepository';
import { recordEMIPayment } from '@/services/financeService';
import type {
  BudgetConfig,
  Category,
  CategoryId,
  EMIItem,
  MonthYear,
  PaymentMethod,
  SavingsGoal,
  SavingsTransfer,
  Transaction,
  TransactionType,
} from '@/types/finance';
import {
  type CategoryBreakdownItem,
  type CategoryBudgetStatus,
  type MonthlyFinancialSummary,
  type TotalSavingsSummary,
  type YearlyFinancialSummary,
  calculateCategoryBudgetStatuses,
  calculateDailySpendingSeries,
  calculateExpenseBreakdown,
  calculateMonthlySummary,
  calculateSavingsSummary,
  calculateYearlySummary,
} from '@/utils/calculations';
import {
  getCurrentMonthYearIST,
  getMonthKeyFromDate,
  getTodayIST,
  toMonthKey,
} from '@/utils/date';
import type { ReportDateRange, ReportFilters } from '@/utils/reports';

export interface QuickAddPreset {
  type?: TransactionType;
  categoryId?: CategoryId;
  editingTransaction?: Transaction | null;
}

export interface LocalMigrationPreview {
  hasData: boolean;
  transactionsCount: number;
  customCategoriesCount: number;
  emisCount: number;
  initialOpeningBalancePaise: number;
  payload: StoredFinanceState | null;
}

interface FinanceContextValue {
  isLoading: boolean;
  isRefreshing: boolean;
  syncError: string | null;
  reportVersion: number;
  selectedMonthYear: MonthYear;
  setSelectedMonthYear: React.Dispatch<React.SetStateAction<MonthYear>>;
  hideBalances: boolean;
  toggleHideBalances: () => void;

  // Raw data
  transactions: Transaction[];
  monthTransactions: Transaction[];
  categories: Category[];
  budgetConfig: BudgetConfig;
  emis: EMIItem[];
  savingsGoals: SavingsGoal[];
  savingsTransfers: SavingsTransfer[];

  // Derived & cloud-backed calculations
  summary: MonthlyFinancialSummary;
  yearlySummary: YearlyFinancialSummary;
  expenseBreakdown: CategoryBreakdownItem[];
  categoryBudgetStatuses: CategoryBudgetStatus[];
  dailySpendingSeries: {
    day: number;
    label: string;
    expensePaise: number;
    incomePaise: number;
  }[];
  savingsSummary: TotalSavingsSummary;

  // Quick add bottom-sheet controls
  quickAddOpen: boolean;
  quickAddPreset: QuickAddPreset;
  openQuickAdd: (preset?: QuickAddPreset) => void;
  closeQuickAdd: () => void;

  // Mutations
  addTransaction: (input: CreateTransactionInput) => Promise<Transaction>;
  editTransaction: (
    id: string,
    patch: Partial<CreateTransactionInput>,
  ) => Promise<Transaction>;
  deleteTransaction: (id: string) => Promise<void>;
  saveBudgetConfig: (config: BudgetConfig) => Promise<BudgetConfig>;
  saveCategories: (categories: Category[]) => Promise<Category[]>;
  restoreDefaultCategories: () => Promise<Category[]>;
  createEMIWithFirstPayment: (
    input: CreateEMIWithFirstPaymentInput,
  ) => Promise<EMIItem>;
  payEMIInstallment: (params: {
    emi: EMIItem;
    installmentKey: string;
    paidDate: string;
    amountPaise?: number;
    note?: string;
    paymentMethod?: PaymentMethod;
  }) => Promise<void>;
  updateEMIInstallment: (params: {
    installmentId: string;
    amountPaise?: number;
    paidDate?: string;
    note?: string;
    paymentMethod?: PaymentMethod;
  }) => Promise<void>;
  reverseEMIInstallment: (installmentId: string) => Promise<void>;
  upsertEMI: (emi: EMIItem) => Promise<EMIItem>;
  deleteEMI: (id: string) => Promise<void>;
  upsertSavingsGoal: (goal: SavingsGoal) => Promise<SavingsGoal>;
  deleteSavingsGoal: (id: string) => Promise<void>;
  addSavingsTransfer: (
    transfer: Omit<SavingsTransfer, 'id' | 'userId' | 'createdAt'>,
  ) => Promise<SavingsTransfer>;
  clearAllData: () => Promise<void>;
  refreshAll: (silent?: boolean) => Promise<void>;
  exportBackupJson: () => Promise<string>;
  importBackupJson: (
    rawJson: string,
    replaceOpeningBalance?: boolean,
  ) => Promise<ImportBackupSummary>;
  getLocalMigrationPreview: () => Promise<LocalMigrationPreview>;
  migrateLocalDataToCloud: (
    replaceOpeningBalance?: boolean,
  ) => Promise<LegacyImportResult>;
  listPaginatedTransactions: (
    options?: TransactionQueryOptions,
  ) => Promise<{ items: Transaction[]; totalCount: number; hasMore: boolean }>;
  fetchCloudReport: (
    range: ReportDateRange,
    filters: ReportFilters,
  ) => Promise<CloudFinancialReport | null>;
}

const HIDE_BALANCE_KEY = 'fintrack_hide_balances_v1';

const FinanceContext = createContext<FinanceContextValue | undefined>(undefined);

function parseLegacyEnvelopeOrState(rawJson: string): Partial<StoredFinanceState> {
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
      'Invalid FinTrack backup JSON. Expected transactions and categories.',
    );
  }
  return candidate;
}

export function FinanceProvider({ children }: { children: React.ReactNode }) {
  const repos = useMemo(() => getActiveRepositories(), []);
  const { user, userSettings, isAuthenticated, updateUserSettings, refreshProfile } =
    useAuth();
  const { showToast } = useToast();
  const userId = user?.id ?? DEFAULT_USER_ID;
  const isCloud = isSupabaseConfigured();

  const [selectedMonthYear, setSelectedMonthYear] = useState<MonthYear>(() =>
    getCurrentMonthYearIST(),
  );
  const [localHideBalances, setLocalHideBalances] = useState<boolean>(false);
  const [hideBalancesOverride, setHideBalancesOverride] = useState<boolean | null>(
    null,
  );
  const hideBalances =
    hideBalancesOverride ?? userSettings?.hideBalances ?? localHideBalances;

  const [isLoading, setIsLoading] = useState(isAuthenticated);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [reportVersion, setReportVersion] = useState(0);

  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [categories, setCategories] = useState<Category[]>(
    isCloud ? [] : DEFAULT_CATEGORIES,
  );
  const [budgetConfig, setBudgetConfig] = useState<BudgetConfig>(() =>
    createEmptyBudgetConfig(DEFAULT_USER_ID),
  );
  const [emis, setEmis] = useState<EMIItem[]>([]);
  const [savingsGoals, setSavingsGoals] = useState<SavingsGoal[]>([]);
  const [savingsTransfers, setSavingsTransfers] = useState<SavingsTransfer[]>([]);
  const [cloudDashboard, setCloudDashboard] =
    useState<CloudDashboardSummary | null>(null);

  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickAddPreset, setQuickAddPreset] = useState<QuickAddPreset>({});
  const inFlightLockRef = useRef<Set<string>>(new Set());

  const monthKey = toMonthKey(selectedMonthYear.year, selectedMonthYear.month);

  useEffect(() => {
    AsyncStorage.getItem(HIDE_BALANCE_KEY)
      .then((val) => {
        if (val === 'true') setLocalHideBalances(true);
      })
      .catch(() => {});
  }, []);

  const refreshCloudDashboardOnly = useCallback(
    async (yr = selectedMonthYear.year, mo = selectedMonthYear.month) => {
      if (!isAuthenticated || !repos.reports) return;
      try {
        const summary = await repos.reports.getDashboardSummary(yr, mo);
        setCloudDashboard(summary);
      } catch {
        // Non-fatal; client derived summary remains valid fallback
      }
    },
    [isAuthenticated, repos, selectedMonthYear.year, selectedMonthYear.month],
  );

  const refreshAll = useCallback(
    async (silent = false) => {
      if (!isAuthenticated) {
        setTransactions([]);
        setEmis([]);
        setCloudDashboard(null);
        setCategories(isCloud ? [] : DEFAULT_CATEGORIES);
        setIsLoading(false);
        setIsRefreshing(false);
        return;
      }

      if (silent) setIsRefreshing(true);
      else setIsLoading(true);
      setSyncError(null);

      try {
        const [txList, catList, budget, emiList, dashSummary] =
          await Promise.all([
            repos.transactions.list(userId),
            repos.budgets.listCategories(userId),
            repos.budgets.getBudgetConfig(userId, monthKey),
            repos.emis.list(userId),
            repos.reports
              ? repos.reports
                  .getDashboardSummary(
                    selectedMonthYear.year,
                    selectedMonthYear.month,
                  )
                  .catch(() => null)
              : Promise.resolve(null),
          ]);

        setTransactions(txList);
        setCategories(catList);
        setBudgetConfig(budget);
        setEmis(emiList);
        setCloudDashboard(dashSummary);
        setSavingsGoals([]);
        setSavingsTransfers([]);
        setReportVersion((v) => v + 1);
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Unable to sync financial records.';
        setSyncError(msg);
        showToast({
          variant: 'error',
          title: 'Sync failed',
          description: msg,
        });
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [
      isAuthenticated,
      isCloud,
      repos,
      userId,
      monthKey,
      selectedMonthYear.year,
      selectedMonthYear.month,
      showToast,
    ],
  );

  useEffect(() => {
    if (!isAuthenticated) return;
    let active = true;
    Promise.all([
      repos.transactions.list(userId),
      repos.budgets.listCategories(userId),
      repos.budgets.getBudgetConfig(userId, monthKey),
      repos.emis.list(userId),
      repos.reports
        ? repos.reports
            .getDashboardSummary(
              selectedMonthYear.year,
              selectedMonthYear.month,
            )
            .catch(() => null)
        : Promise.resolve(null),
    ])
      .then(([txList, catList, budget, emiList, dashSummary]) => {
        if (!active) return;
        setSyncError(null);
        setTransactions(txList);
        setCategories(catList);
        setBudgetConfig(budget);
        setEmis(emiList);
        setCloudDashboard(dashSummary);
        setSavingsGoals([]);
        setSavingsTransfers([]);
        setReportVersion((v) => v + 1);
      })
      .catch((err) => {
        if (!active) return;
        setSyncError(
          err instanceof Error
            ? err.message
            : 'Unable to sync financial records.',
        );
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [
    isAuthenticated,
    repos,
    userId,
    monthKey,
    selectedMonthYear.year,
    selectedMonthYear.month,
  ]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active' && isAuthenticated) {
        void refreshAll(true);
      }
    });
    return () => sub.remove();
  }, [isAuthenticated, refreshAll]);

  const toggleHideBalances = useCallback(() => {
    void hapticSelection();
    const next = !hideBalances;
    setHideBalancesOverride(next);
    setLocalHideBalances(next);
    AsyncStorage.setItem(HIDE_BALANCE_KEY, String(next)).catch(() => {});
    if (isCloud && isAuthenticated) {
      void updateUserSettings({ hideBalances: next }).catch(() => {});
    }
  }, [hideBalances, isCloud, isAuthenticated, updateUserSettings]);

  const openQuickAdd = useCallback((preset: QuickAddPreset = {}) => {
    void hapticLight();
    setQuickAddPreset(preset);
    setQuickAddOpen(true);
  }, []);

  const closeQuickAdd = useCallback(() => {
    setQuickAddOpen(false);
    setQuickAddPreset({});
  }, []);

  const addTransaction = useCallback(
    async (input: CreateTransactionInput) => {
      const lockKey = `add:${input.type}:${input.categoryId}:${input.amountPaise}:${input.date}:${input.note ?? ''}`;
      if (inFlightLockRef.current.has(lockKey)) {
        throw new Error('Transaction submission already in progress.');
      }
      inFlightLockRef.current.add(lockKey);
      try {
        const created = await repos.transactions.create(userId, input);
        setTransactions((prev) =>
          [created, ...prev].sort((a, b) => {
            if (a.date !== b.date) return b.date.localeCompare(a.date);
            return b.createdAt.localeCompare(a.createdAt);
          }),
        );
        setReportVersion((v) => v + 1);
        void refreshCloudDashboardOnly();
        showToast({
          variant: 'success',
          title:
            input.type === 'income' ? 'Income recorded' : 'Expense recorded',
          description: isCloud
            ? 'Saved to Supabase Cloud.'
            : 'Balances updated.',
        });
        return created;
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Unable to save transaction.';
        showToast({
          variant: 'error',
          title: 'Save failed',
          description: msg,
        });
        throw err;
      } finally {
        inFlightLockRef.current.delete(lockKey);
      }
    },
    [repos, userId, isCloud, showToast, refreshCloudDashboardOnly],
  );

  const editTransaction = useCallback(
    async (id: string, patch: Partial<CreateTransactionInput>) => {
      try {
        const updated = await repos.transactions.update(userId, id, patch);
        setTransactions((prev) =>
          prev
            .map((t) => (t.id === id ? updated : t))
            .sort((a, b) => {
              if (a.date !== b.date) return b.date.localeCompare(a.date);
              return b.createdAt.localeCompare(a.createdAt);
            }),
        );
        if (updated.emiId) {
          const emiList = await repos.emis.list(userId);
          setEmis(emiList);
        }
        setReportVersion((v) => v + 1);
        void refreshCloudDashboardOnly();
        showToast({
          variant: 'success',
          title: 'Transaction updated',
        });
        return updated;
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Unable to update transaction.';
        showToast({
          variant: 'error',
          title: 'Update failed',
          description: msg,
        });
        throw err;
      }
    },
    [repos, userId, showToast, refreshCloudDashboardOnly],
  );

  const deleteTransaction = useCallback(
    async (id: string) => {
      try {
        await repos.transactions.remove(userId, id);
        const [txList, emiList] = await Promise.all([
          repos.transactions.list(userId),
          repos.emis.list(userId),
        ]);
        setTransactions(txList);
        setEmis(emiList);
        setReportVersion((v) => v + 1);
        void refreshCloudDashboardOnly();
        showToast({
          variant: 'info',
          title: 'Transaction deleted',
        });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Unable to delete transaction.';
        showToast({
          variant: 'error',
          title: 'Delete failed',
          description: msg,
        });
        throw err;
      }
    },
    [repos, userId, showToast, refreshCloudDashboardOnly],
  );

  const saveBudgetConfig = useCallback(
    async (config: BudgetConfig) => {
      const saved = await repos.budgets.saveBudgetConfig(userId, config);
      setBudgetConfig(saved);
      return saved;
    },
    [repos, userId],
  );

  const saveCategories = useCallback(
    async (next: Category[]) => {
      try {
        const saved = await repos.budgets.saveCategories(userId, next);
        setCategories(saved);
        setReportVersion((v) => v + 1);
        void refreshCloudDashboardOnly();
        showToast({
          variant: 'success',
          title: 'Categories updated',
        });
        return saved;
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Unable to update categories.';
        showToast({
          variant: 'error',
          title: 'Category update failed',
          description: msg,
        });
        throw err;
      }
    },
    [repos, userId, showToast, refreshCloudDashboardOnly],
  );

  const restoreDefaultCategories = useCallback(async () => {
    try {
      let updated: Category[];
      if (repos.budgets.restoreDefaultCategories) {
        updated = await repos.budgets.restoreDefaultCategories(userId);
      } else {
        const existingSlugs = new Set(categories.map((c) => c.slug ?? c.id));
        const missing = DEFAULT_CATEGORIES.filter(
          (d) => !existingSlugs.has(d.slug ?? d.id),
        );
        updated =
          missing.length > 0
            ? await repos.budgets.saveCategories(userId, [
                ...categories,
                ...missing,
              ])
            : categories;
      }
      setCategories(updated);
      showToast({
        variant: 'success',
        title: 'Default categories restored',
      });
      return updated;
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to restore defaults.';
      showToast({
        variant: 'error',
        title: 'Restore failed',
        description: msg,
      });
      throw err;
    }
  }, [repos, userId, categories, showToast]);

  const createEMIWithFirstPayment = useCallback(
    async (input: CreateEMIWithFirstPaymentInput) => {
      if (repos.emis.createWithFirstPayment) {
        const res = await repos.emis.createWithFirstPayment(userId, input);
        setEmis((prev) => [res.emi, ...prev]);
        setTransactions((prev) =>
          [res.transaction, ...prev].sort((a, b) => {
            if (a.date !== b.date) return b.date.localeCompare(a.date);
            return b.createdAt.localeCompare(a.createdAt);
          }),
        );
        setReportVersion((v) => v + 1);
        void refreshCloudDashboardOnly();
        showToast({
          variant: 'success',
          title: `${input.name} saved & marked paid`,
          description: `Recorded first installment for ${input.installmentKey}.`,
        });
        return res.emi;
      }

      const nowIso = new Date().toISOString();
      const newEmi: EMIItem = {
        id: generateId('emi'),
        userId,
        name: input.name.trim(),
        emiCategory: input.emiCategory,
        categoryId: input.categoryId,
        monthlyInstallmentPaise: input.monthlyInstallmentPaise,
        totalInstallments: input.totalInstallments ?? null,
        totalLoanPaise: input.totalLoanPaise ?? null,
        interestRateBps: input.interestRateBps ?? null,
        startDate: input.paidDate,
        dueDay: input.dueDay ?? 5,
        status: 'active',
        payments: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      const savedEmi = await repos.emis.upsert(userId, newEmi);
      const res = await recordEMIPayment({
        repos,
        userId,
        emi: savedEmi,
        installmentKey: input.installmentKey,
        paidDate: input.paidDate,
        existingTransactions: transactions,
        amountPaise: input.monthlyInstallmentPaise,
        note: input.note,
        paymentMethod: input.paymentMethod,
      });
      setEmis((prev) => [res.emi, ...prev]);
      setTransactions((prev) =>
        [res.transaction, ...prev].sort((a, b) => {
          if (a.date !== b.date) return b.date.localeCompare(a.date);
          return b.createdAt.localeCompare(a.createdAt);
        }),
      );
      setReportVersion((v) => v + 1);
      showToast({
        variant: 'success',
        title: `${input.name} saved & marked paid`,
        description: `Created 1 expense transaction for ${input.installmentKey}.`,
      });
      return res.emi;
    },
    [repos, userId, transactions, showToast, refreshCloudDashboardOnly],
  );

  const payEMIInstallment = useCallback(
    async (params: {
      emi: EMIItem;
      installmentKey: string;
      paidDate: string;
      amountPaise?: number;
      note?: string;
      paymentMethod?: PaymentMethod;
    }) => {
      const result = await recordEMIPayment({
        repos,
        userId,
        emi: params.emi,
        installmentKey: params.installmentKey,
        paidDate: params.paidDate,
        existingTransactions: transactions,
        amountPaise: params.amountPaise,
        note: params.note,
        paymentMethod: params.paymentMethod,
      });

      setEmis((prev) =>
        prev.map((item) => (item.id === result.emi.id ? result.emi : item)),
      );
      setTransactions((prev) =>
        [result.transaction, ...prev].sort((a, b) => {
          if (a.date !== b.date) return b.date.localeCompare(a.date);
          return b.createdAt.localeCompare(a.createdAt);
        }),
      );
      setReportVersion((v) => v + 1);
      void refreshCloudDashboardOnly();
      showToast({
        variant: 'success',
        title: `${params.emi.name} marked as paid`,
        description: `Recorded expense for ${params.installmentKey}.`,
      });
    },
    [repos, userId, transactions, showToast, refreshCloudDashboardOnly],
  );

  const updateEMIInstallment = useCallback(
    async (params: {
      installmentId: string;
      amountPaise?: number;
      paidDate?: string;
      note?: string;
      paymentMethod?: PaymentMethod;
    }) => {
      if (!repos.emis.updatePayment) {
        throw new Error('Installment updates require Supabase Cloud RPC.');
      }
      await repos.emis.updatePayment(userId, params);
      await refreshAll(true);
      showToast({ variant: 'success', title: 'EMI payment updated' });
    },
    [repos, userId, refreshAll, showToast],
  );

  const reverseEMIInstallment = useCallback(
    async (installmentId: string) => {
      if (!repos.emis.reversePayment) {
        throw new Error('Installment reversal requires Supabase Cloud RPC.');
      }
      await repos.emis.reversePayment(userId, { installmentId });
      await refreshAll(true);
      showToast({ variant: 'info', title: 'EMI payment reversed' });
    },
    [repos, userId, refreshAll, showToast],
  );

  const upsertEMI = useCallback(
    async (emi: EMIItem) => {
      const saved = await repos.emis.upsert(userId, emi);
      setEmis((prev) => {
        const exists = prev.some((e) => e.id === saved.id);
        return exists
          ? prev.map((e) => (e.id === saved.id ? saved : e))
          : [...prev, saved];
      });
      setReportVersion((v) => v + 1);
      showToast({ variant: 'success', title: 'EMI schedule saved' });
      return saved;
    },
    [repos, userId, showToast],
  );

  const deleteEMI = useCallback(
    async (id: string) => {
      await repos.emis.remove(userId, id);
      setEmis((prev) => prev.filter((e) => e.id !== id));
      setReportVersion((v) => v + 1);
      void refreshCloudDashboardOnly();
      showToast({
        variant: 'info',
        title: isCloud ? 'EMI archived' : 'EMI removed',
      });
    },
    [repos, userId, isCloud, showToast, refreshCloudDashboardOnly],
  );

  const upsertSavingsGoal = useCallback(
    async (goal: SavingsGoal) => {
      const saved = await repos.savings.upsertGoal(userId, goal);
      return saved;
    },
    [repos, userId],
  );

  const deleteSavingsGoal = useCallback(
    async (id: string) => {
      await repos.savings.removeGoal(userId, id);
    },
    [repos, userId],
  );

  const addSavingsTransfer = useCallback(
    async (transfer: Omit<SavingsTransfer, 'id' | 'userId' | 'createdAt'>) => {
      return repos.savings.createTransfer(userId, transfer);
    },
    [repos, userId],
  );

  const clearAllData = useCallback(async () => {
    await repos.clearAllData();
    await refreshProfile();
    await refreshAll();
    showToast({
      variant: 'success',
      title: isCloud ? 'Cloud data reset' : 'Local data cleared',
      description: isCloud
        ? 'Cloud transactions & EMIs cleared and default categories reseeded.'
        : 'All transactions and EMIs reset to empty.',
    });
  }, [repos, isCloud, refreshProfile, refreshAll, showToast]);

  const exportBackupJson = useCallback(async () => {
    if (!isCloud) {
      return exportFinanceBackup();
    }
    const envelope: FinanceBackupEnvelope = {
      app: 'FinTrack',
      version: 2,
      exportedAt: new Date().toISOString(),
      data: {
        user: user ?? {
          id: userId,
          name: 'FinTrack User',
          email: '',
          currency: 'INR',
          timezone: 'Asia/Kolkata',
          initialOpeningBalancePaise: 0,
          isDemoUser: false,
        },
        categories,
        budgetsByMonth: {},
        transactions,
        emis,
        savingsGoals: [],
        savingsTransfers: [],
        migratedIncomeSourcesV1: true,
      },
    };
    return JSON.stringify(envelope, null, 2);
  }, [isCloud, user, userId, categories, transactions, emis]);

  const importBackupJson = useCallback(
    async (
      rawJson: string,
      replaceOpeningBalance = false,
    ): Promise<ImportBackupSummary> => {
      if (!isCloud || !repos.importLegacyData) {
        const summary = await importFinanceBackup(rawJson);
        await refreshAll();
        showToast({
          variant: 'success',
          title: 'Backup imported',
          description: `${summary.transactionsCount} transactions, ${summary.emisCount} EMIs restored.`,
        });
        return summary;
      }

      const candidate = parseLegacyEnvelopeOrState(rawJson);
      const idempotencyKey = `backup_${Date.now()}_${(candidate.transactions ?? []).length}`;
      const result = await repos.importLegacyData(
        candidate as Record<string, unknown>,
        idempotencyKey,
        replaceOpeningBalance,
      );
      await refreshProfile();
      await refreshAll();
      showToast({
        variant: 'success',
        title: 'Cloud backup imported',
        description: `${result.transactionsImported} transactions and ${result.emiPlansImported} EMIs imported safely.`,
      });
      return {
        transactionsCount: result.transactionsImported,
        categoriesCount: result.categoriesImported,
        emisCount: result.emiPlansImported,
        savingsGoalsCount: 0,
      };
    },
    [isCloud, repos, refreshProfile, refreshAll, showToast],
  );

  const getLocalMigrationPreview =
    useCallback(async (): Promise<LocalMigrationPreview> => {
      try {
        const raw = await AsyncStorage.getItem(DATA_STORAGE_KEY);
        if (!raw) {
          return {
            hasData: false,
            transactionsCount: 0,
            customCategoriesCount: 0,
            emisCount: 0,
            initialOpeningBalancePaise: 0,
            payload: null,
          };
        }
        const parsed = JSON.parse(raw) as StoredFinanceState;
        const txCount = Array.isArray(parsed.transactions)
          ? parsed.transactions.length
          : 0;
        const emiCount = Array.isArray(parsed.emis) ? parsed.emis.length : 0;
        const customCats = Array.isArray(parsed.categories)
          ? parsed.categories.filter((c) => !c.isDefault).length
          : 0;
        const opening = Number(parsed.user?.initialOpeningBalancePaise ?? 0);
        return {
          hasData: txCount > 0 || emiCount > 0 || customCats > 0 || opening !== 0,
          transactionsCount: txCount,
          customCategoriesCount: customCats,
          emisCount: emiCount,
          initialOpeningBalancePaise: opening,
          payload: parsed,
        };
      } catch {
        return {
          hasData: false,
          transactionsCount: 0,
          customCategoriesCount: 0,
          emisCount: 0,
          initialOpeningBalancePaise: 0,
          payload: null,
        };
      }
    }, []);

  const migrateLocalDataToCloud = useCallback(
    async (replaceOpeningBalance = false): Promise<LegacyImportResult> => {
      if (!isCloud || !repos.importLegacyData) {
        throw new Error('Cloud migration requires Supabase configuration.');
      }
      const preview = await getLocalMigrationPreview();
      if (!preview.hasData || !preview.payload) {
        throw new Error('No local records found in AsyncStorage to migrate.');
      }
      const idempotencyKey = `local_device_migration_v1_${preview.transactionsCount}_${preview.emisCount}_${preview.initialOpeningBalancePaise}`;
      const result = await repos.importLegacyData(
        preview.payload as unknown as Record<string, unknown>,
        idempotencyKey,
        replaceOpeningBalance,
      );
      await refreshProfile();
      await refreshAll();
      showToast({
        variant: 'success',
        title: result.idempotentReplay
          ? 'Already migrated to cloud'
          : 'Local data migrated to cloud',
        description: `${result.transactionsImported} transactions and ${result.emiPlansImported} EMIs synced without removing local backup.`,
      });
      return result;
    },
    [isCloud, repos, getLocalMigrationPreview, refreshProfile, refreshAll, showToast],
  );

  const listPaginatedTransactions = useCallback(
    async (options: TransactionQueryOptions = {}) => {
      if (repos.transactions.listPaginated) {
        return repos.transactions.listPaginated(userId, options);
      }
      const limit = options.limit ?? 50;
      const offset = options.offset ?? 0;
      const slice = transactions.slice(offset, offset + limit);
      return {
        items: slice,
        totalCount: transactions.length,
        hasMore: offset + slice.length < transactions.length,
      };
    },
    [repos, userId, transactions],
  );

  const fetchCloudReport = useCallback(
    async (
      range: ReportDateRange,
      filters: ReportFilters,
    ): Promise<CloudFinancialReport | null> => {
      if (!isCloud || !isAuthenticated || !repos.reports) return null;
      return repos.reports.getFinancialReport(
        range,
        filters,
        emis,
        getTodayIST(),
      );
    },
    [isCloud, isAuthenticated, repos, emis],
  );

  const monthTransactions = useMemo(
    () =>
      transactions.filter((tx) => getMonthKeyFromDate(tx.date) === monthKey),
    [transactions, monthKey],
  );

  const derivedSummary = useMemo(
    () =>
      calculateMonthlySummary({
        year: selectedMonthYear.year,
        month: selectedMonthYear.month,
        transactions,
        categories,
        budgetConfig,
        initialOpeningBalancePaise: user?.initialOpeningBalancePaise ?? 0,
        referenceDateIST: getTodayIST(),
      }),
    [
      selectedMonthYear.year,
      selectedMonthYear.month,
      transactions,
      categories,
      budgetConfig,
      user?.initialOpeningBalancePaise,
    ],
  );

  const summary = useMemo<MonthlyFinancialSummary>(() => {
    if (!cloudDashboard || cloudDashboard.monthKey !== monthKey) {
      return derivedSummary;
    }
    return {
      ...derivedSummary,
      openingBalancePaise: cloudDashboard.openingBalancePaise,
      closingBalancePaise: cloudDashboard.closingBalancePaise,
      availableBalancePaise: cloudDashboard.availableBalancePaise,
      salaryPaise: cloudDashboard.salaryPaise,
      parentSupportPaise: cloudDashboard.parentSupportPaise,
      freelancePaise: cloudDashboard.freelancePaise,
      otherIncomePaise:
        cloudDashboard.otherIncomePaise +
        cloudDashboard.relativesPaise +
        cloudDashboard.friendsPaise +
        cloudDashboard.bonusPaise,
      totalIncomePaise: cloudDashboard.totalIncomePaise,
      fixedExpensesPaise: cloudDashboard.fixedExpensesPaise,
      variableExpensesPaise: cloudDashboard.variableExpensesPaise,
      totalExpensesPaise: cloudDashboard.totalExpensesPaise,
      netCashFlowPaise: cloudDashboard.netCashFlowPaise,
    };
  }, [cloudDashboard, monthKey, derivedSummary]);

  const yearlySummary = useMemo(
    () =>
      calculateYearlySummary(selectedMonthYear.year, transactions, categories),
    [selectedMonthYear.year, transactions, categories],
  );

  const expenseBreakdown = useMemo(
    () => calculateExpenseBreakdown(monthTransactions, categories),
    [monthTransactions, categories],
  );

  const categoryBudgetStatuses = useMemo(
    () =>
      calculateCategoryBudgetStatuses(
        budgetConfig,
        monthTransactions,
        categories,
      ),
    [budgetConfig, monthTransactions, categories],
  );

  const dailySpendingSeries = useMemo(
    () =>
      calculateDailySpendingSeries(
        selectedMonthYear.year,
        selectedMonthYear.month,
        transactions,
      ),
    [selectedMonthYear.year, selectedMonthYear.month, transactions],
  );

  const savingsSummary = useMemo(
    () => calculateSavingsSummary(savingsGoals, savingsTransfers),
    [savingsGoals, savingsTransfers],
  );

  return (
    <FinanceContext.Provider
      value={{
        isLoading,
        isRefreshing,
        syncError,
        reportVersion,
        selectedMonthYear,
        setSelectedMonthYear,
        hideBalances,
        toggleHideBalances,
        transactions,
        monthTransactions,
        categories,
        budgetConfig,
        emis,
        savingsGoals,
        savingsTransfers,
        summary,
        yearlySummary,
        expenseBreakdown,
        categoryBudgetStatuses,
        dailySpendingSeries,
        savingsSummary,
        quickAddOpen,
        quickAddPreset,
        openQuickAdd,
        closeQuickAdd,
        addTransaction,
        editTransaction,
        deleteTransaction,
        saveBudgetConfig,
        saveCategories,
        restoreDefaultCategories,
        createEMIWithFirstPayment,
        payEMIInstallment,
        updateEMIInstallment,
        reverseEMIInstallment,
        upsertEMI,
        deleteEMI,
        upsertSavingsGoal,
        deleteSavingsGoal,
        addSavingsTransfer,
        clearAllData,
        refreshAll,
        exportBackupJson,
        importBackupJson,
        getLocalMigrationPreview,
        migrateLocalDataToCloud,
        listPaginatedTransactions,
        fetchCloudReport,
      }}
    >
      {children}
    </FinanceContext.Provider>
  );
}

export function useFinance(): FinanceContextValue {
  const ctx = useContext(FinanceContext);
  if (!ctx) throw new Error('useFinance must be used within FinanceProvider');
  return ctx;
}
