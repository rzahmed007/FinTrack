export type TransactionType = 'income' | 'expense';

export type ExpenseGroup = 'fixed' | 'variable';

export type PaymentMethod =
  | 'upi'
  | 'cash'
  | 'debit_card'
  | 'credit_card'
  | 'bank_transfer';

export type DefaultIncomeCategoryId =
  | 'salary'
  | 'parent_support'
  | 'relatives'
  | 'friends'
  | 'freelance'
  | 'bonus'
  | 'other_income';

export type DefaultExpenseCategoryId =
  | 'ac_emi'
  | 'parents'
  | 'dad'
  | 'brother_madrasa'
  | 'petrol'
  | 'food'
  | 'games'
  | 'mobile_recharge'
  | 'shopping'
  | 'medical'
  | 'other_expenses';

export type CategoryId =
  | DefaultIncomeCategoryId
  | DefaultExpenseCategoryId
  | (string & {});

export type TransactionStatus = 'completed' | 'pending';

export interface Category {
  id: CategoryId;
  slug?: string;
  name: string;
  type: TransactionType;
  expenseGroup?: ExpenseGroup;
  icon: string;
  color?: string;
  isDefault: boolean;
  isArchived?: boolean;
  sortOrder: number;
}

export interface Transaction {
  id: string;
  userId: string;
  type: TransactionType;
  /** Integer paise (1 INR = 100 paise) */
  amountPaise: number;
  categoryId: CategoryId;
  /** Date string YYYY-MM-DD in Asia/Kolkata */
  date: string;
  note?: string;
  /** Optional payment channel */
  paymentMethod?: PaymentMethod;
  /** Completed by default; pending entries excluded from totals */
  status?: TransactionStatus;
  /** True for internal account transfers excluded from income/expense totals */
  isInternalTransfer?: boolean;
  /** Optional link to an EMI installment payment to enforce idempotency */
  emiId?: string;
  emiInstallmentKey?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PlannedFixedPayment {
  id: string;
  categoryId: CategoryId;
  label: string;
  amountPaise: number;
  dueDay: number;
  active: boolean;
}

export interface BudgetConfig {
  id: string;
  userId: string;
  /** Year-month key e.g. '2026-11' or 'default' */
  monthKey: string;
  plannedSalaryPaise: number;
  plannedFixedPayments: PlannedFixedPayment[];
  /** Personal category allocations in paise keyed by CategoryId */
  categoryAllocationsPaise: Record<string, number>;
  updatedAt: string;
}

export type EMIStatus = 'active' | 'completed' | 'paused' | 'archived';

export interface EMIPaymentRecord {
  id: string;
  emiId: string;
  /** Unique installment period key, e.g. '2026-11' or 'inst-5' */
  installmentKey: string;
  installmentNumber: number;
  amountPaise: number;
  paidDate: string;
  transactionId: string;
  note?: string;
}

export interface EMIItem {
  id: string;
  userId: string;
  name: string;
  /** EMI category label e.g. 'AC', 'Laptop', 'Phone', 'Bike', 'Other' */
  emiCategory?: string;
  categoryId: CategoryId;
  monthlyInstallmentPaise: number;
  /** Configurable; null when user hasn't specified loan tenure yet */
  totalInstallments: number | null;
  /** Configurable; null when user hasn't specified total loan amount yet */
  totalLoanPaise: number | null;
  /** Annual interest rate in basis points (e.g. 0 for zero-interest) */
  interestRateBps?: number | null;
  /** Server-managed monotonic installment counter */
  nextInstallmentNumber?: number;
  startDate: string;
  dueDay: number;
  status: EMIStatus;
  payments: EMIPaymentRecord[];
  createdAt: string;
  updatedAt: string;
}

export interface SavingsGoal {
  id: string;
  userId: string;
  name: string;
  targetPaise: number;
  targetDate?: string;
  note?: string;
  createdAt: string;
  updatedAt: string;
}

export type SavingsTransferType = 'deposit' | 'withdrawal';

export interface SavingsTransfer {
  id: string;
  userId: string;
  goalId: string;
  type: SavingsTransferType;
  amountPaise: number;
  date: string;
  note?: string;
  createdAt: string;
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  currency: 'INR';
  timezone: 'Asia/Kolkata';
  initialOpeningBalancePaise: number;
  isDemoUser: boolean;
}

export interface AuthSession {
  user: UserProfile;
  isAuthenticated: boolean;
  rememberMe: boolean;
  signedInAt: string;
  mode: 'demo' | 'supabase';
}

export type ThemeMode = 'light' | 'dark';

export interface UserSettings {
  themeMode: ThemeMode | 'system';
  hideBalances: boolean;
  defaultPaymentMethod?: PaymentMethod;
}

export interface MonthYear {
  year: number;
  /** 1-12 */
  month: number;
}
