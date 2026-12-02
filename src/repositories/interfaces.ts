import type {
  AuthSession,
  BudgetConfig,
  Category,
  EMIItem,
  EMIPaymentRecord,
  PaymentMethod,
  SavingsGoal,
  SavingsTransfer,
  Transaction,
  TransactionStatus,
  UserProfile,
  UserSettings,
} from '@/types/finance';
import type {
  EMIReportAnalysis,
  GroupedPeriodPoint,
  PaymentMethodBreakdownItem,
  ReportDateRange,
  ReportFilters,
  ReportSummaryMetrics,
} from '@/utils/reports';
import type { CategoryBreakdownItem } from '@/utils/calculations';

export interface SignInCredentials {
  phone?: string;
  email?: string;
  password: string;
  rememberMe: boolean;
}

export interface IAuthRepository {
  getSession(): Promise<AuthSession | null>;
  signIn(credentials: SignInCredentials): Promise<AuthSession>;
  signOut(): Promise<void>;
  updateProfile(patch: Partial<UserProfile>): Promise<UserProfile>;
  requestPasswordReset?(email: string): Promise<void>;
  completePasswordRecovery?(newPassword: string): Promise<void>;
  setSessionFromTokens?(accessToken: string, refreshToken: string): Promise<AuthSession | null>;
  onAuthStateChange?(callback: (session: AuthSession | null) => void): () => void;
  getUserSettings?(userId: string): Promise<UserSettings>;
  updateUserSettings?(
    userId: string,
    patch: Partial<UserSettings>,
  ): Promise<UserSettings>;
}

export interface CreateTransactionInput {
  type: Transaction['type'];
  amountPaise: number;
  categoryId: Transaction['categoryId'];
  date: string;
  note?: string;
  paymentMethod?: PaymentMethod;
  status?: TransactionStatus;
  isInternalTransfer?: boolean;
  emiId?: string;
  emiInstallmentKey?: string;
  idempotencyKey?: string;
}

export interface TransactionQueryOptions {
  search?: string;
  type?: 'all' | 'income' | 'expense';
  categoryId?: string;
  paymentMethod?: string;
  startDate?: string;
  endDate?: string;
  limit?: number;
  offset?: number;
}

export interface ITransactionRepository {
  list(userId: string): Promise<Transaction[]>;
  listPaginated?(
    userId: string,
    options?: TransactionQueryOptions,
  ): Promise<{ items: Transaction[]; totalCount: number; hasMore: boolean }>;
  create(userId: string, input: CreateTransactionInput): Promise<Transaction>;
  update(
    userId: string,
    id: string,
    patch: Partial<CreateTransactionInput>,
  ): Promise<Transaction>;
  remove(userId: string, id: string): Promise<void>;
}

export interface IBudgetRepository {
  getBudgetConfig(userId: string, monthKey: string): Promise<BudgetConfig>;
  saveBudgetConfig(userId: string, config: BudgetConfig): Promise<BudgetConfig>;
  listCategories(userId: string): Promise<Category[]>;
  saveCategories(userId: string, categories: Category[]): Promise<Category[]>;
  restoreDefaultCategories?(userId: string): Promise<Category[]>;
}

export interface CreateEMIWithFirstPaymentInput {
  name: string;
  emiCategory?: string;
  categoryId: string;
  monthlyInstallmentPaise: number;
  installmentKey: string;
  paidDate: string;
  totalInstallments?: number | null;
  totalLoanPaise?: number | null;
  interestRateBps?: number | null;
  dueDay?: number;
  note?: string;
  paymentMethod?: PaymentMethod;
  idempotencyKey?: string;
}

export interface IEMIRepository {
  list(userId: string): Promise<EMIItem[]>;
  upsert(userId: string, emi: EMIItem): Promise<EMIItem>;
  remove(userId: string, id: string): Promise<void>;
  createWithFirstPayment?(
    userId: string,
    input: CreateEMIWithFirstPaymentInput,
  ): Promise<{ emi: EMIItem; transaction: Transaction; payment: EMIPaymentRecord }>;
  recordPayment?(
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
  ): Promise<{ emi: EMIItem; transaction: Transaction; payment: EMIPaymentRecord }>;
  updatePayment?(
    userId: string,
    params: {
      installmentId: string;
      amountPaise?: number;
      paidDate?: string;
      note?: string;
      paymentMethod?: PaymentMethod;
    },
  ): Promise<void>;
  reversePayment?(
    userId: string,
    params: { installmentId?: string; transactionId?: string },
  ): Promise<void>;
}

export interface ISavingsRepository {
  listGoals(userId: string): Promise<SavingsGoal[]>;
  upsertGoal(userId: string, goal: SavingsGoal): Promise<SavingsGoal>;
  removeGoal(userId: string, id: string): Promise<void>;
  listTransfers(userId: string): Promise<SavingsTransfer[]>;
  createTransfer(
    userId: string,
    transfer: Omit<SavingsTransfer, 'id' | 'userId' | 'createdAt'>,
  ): Promise<SavingsTransfer>;
}

export interface CloudDashboardSummary {
  monthKey: string;
  openingBalancePaise: number;
  closingBalancePaise: number;
  availableBalancePaise: number;
  salaryPaise: number;
  parentSupportPaise: number;
  relativesPaise: number;
  friendsPaise: number;
  freelancePaise: number;
  bonusPaise: number;
  otherIncomePaise: number;
  totalIncomePaise: number;
  fixedExpensesPaise: number;
  variableExpensesPaise: number;
  totalExpensesPaise: number;
  netCashFlowPaise: number;
  recentTransactions: Transaction[];
}

export interface CloudFinancialReport {
  summary: ReportSummaryMetrics;
  groupedSeries: GroupedPeriodPoint[];
  expenseBreakdown: CategoryBreakdownItem[];
  incomeBreakdown: CategoryBreakdownItem[];
  paymentMethods: PaymentMethodBreakdownItem[];
  emiAnalysis: EMIReportAnalysis & {
    outstandingPrincipalPaise: number | null;
    remainingScheduledPaise: number | null;
  };
}

export interface LegacyImportResult {
  idempotentReplay: boolean;
  transactionsImported: number;
  emiPlansImported: number;
  emiInstallmentsImported: number;
  categoriesImported: number;
}

export interface IReportRepository {
  getDashboardSummary(year: number, month: number): Promise<CloudDashboardSummary>;
  getFinancialReport(
    range: ReportDateRange,
    filters: ReportFilters,
    emis: EMIItem[],
    referenceDateIST: string,
  ): Promise<CloudFinancialReport>;
}

export interface IDataRepositorySet {
  auth: IAuthRepository;
  transactions: ITransactionRepository;
  budgets: IBudgetRepository;
  emis: IEMIRepository;
  savings: ISavingsRepository;
  reports?: IReportRepository;
  clearAllData(): Promise<void>;
  importLegacyData?(
    rawPayload: Record<string, unknown>,
    idempotencyKey: string,
    replaceOpeningBalance?: boolean,
  ): Promise<LegacyImportResult>;
}
