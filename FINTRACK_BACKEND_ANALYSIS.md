# FinTrack — Complete Application Analysis & Supabase Backend Planning

**Document Status:** Analysis & Architecture Plan Only (No SQL migrations executed, no backend changes implemented)  
**Target Platform:** FinTrack Mobile (React Native / Expo SDK 58 — iOS & Android)  
**Target Backend:** Supabase (PostgreSQL, Supabase Auth, Row Level Security, RPCs, Views, Edge Functions)  
**Active Scope:** Authentication, Dashboard, Income, Expenses, Activity/Transactions, Categories, EMI Management, Payment Methods, Reports, Profile, Settings  
**Deferred Modules (Out of Scope for Schema Creation):** Budget Management, Savings Management, Financial Goals, Investments

---

## 1. Executive Summary

FinTrack is a mobile-only personal income, expense, EMI, and financial reporting application built with **React Native `0.88.1`**, **Expo `~58.1.0`**, **Expo Router `~58.0.33`**, **TypeScript `~6.0.3`**, and **NativeWind `^4.2.7`**. It currently runs primarily in **Local Offline Mode** backed by `@react-native-async-storage/async-storage` for ledger data (`fintrack_local_data_v2`) and `expo-secure-store` for session tokens (`fintrack_local_session_v2`), while already containing a **repository abstraction (`IDataRepositorySet`)** and a **partial prototype Supabase layer (`src/lib/supabase.ts`, `src/repositories/supabaseRepository.ts`)**.

### Key Architectural Findings

1. **Solid Monetary & Calculation Foundation:** All monetary figures use **integer paise** (`1 INR = 100 paise`) via `rupeesToPaise` / `formatINR` (`en-IN`) and `Asia/Kolkata` (`YYYY-MM-DD`) date strings, eliminating floating-point drift across Dashboard, Activity, EMI, and Reports.
2. **Prototype Supabase Layer Requires Refactoring Before Production:**
   - The prototype `src/repositories/supabaseRepository.ts` expects an older flat/denormalized shape (e.g., `emis.payments` JSON array, missing `emi_category`, missing `payment_method` and `is_internal_transfer` on transaction writes, non-atomic `DELETE + INSERT` on `saveCategories`, non-UUID prefixed IDs from `generateId()`, and missing `user_settings` sync).
   - No `.env` file or SQL migration files currently exist in the workspace.
3. **Authentication Is Incomplete for Multi-Device Production:** `app/login.tsx` only implements email/password sign-in (`min(4)` password validation), lacks registration, email verification, password reset (`resetPasswordForEmail` / `updateUser`), `onAuthStateChange` subscription, and account deletion.
4. **Deferred Modules Still Exist in Codebase:** Budget (`app/(tabs)/budget.tsx` hidden via `href: null`) and Savings (`app/savings.tsx` still linked in Profile) remain in frontend code. Per scope rules, **no database tables or migrations are proposed for Budget, Savings, Financial Goals, or Investments in this phase**.
5. **Recommended Backend Design:** A normalized **6-table PostgreSQL architecture** (`profiles`, `user_settings`, `categories`, `emi_plans`, `transactions`, `emi_installments`) plus a `payment_method_enum`, strict **Row Level Security (RLS)** on every user-owned table, **atomic PostgreSQL RPCs** for EMI payment recording (`record_emi_payment`) and deletion safety, and **SQL Views / RPCs** for high-precision date-range reporting.

---

## 2. Existing Application Architecture

### 2.1 Technology Stack & Exact Versions (`package.json`)

| Layer | Package | Version | Role in FinTrack |
|---|---|---|---|
| Runtime / Framework | `react` / `react-native` | `19.3.0` / `0.88.1` | Core mobile UI engine (New Architecture enabled) |
| Expo SDK | `expo` | `~58.1.0` | Managed workflow for iOS & Android (`app.json`) |
| Routing | `expo-router` | `~58.0.33` | File-based stack + bottom tab navigation |
| Language | `typescript` | `~6.0.3` | Strict static typing |
| Styling | `nativewind` / `tailwindcss` / `clsx` / `tailwind-merge` | `^4.2.7` / `^3.4.19` | Utility styling + inline `ThemeColors` tokens |
| Typography | `@expo-google-fonts/manrope` | `^0.4.3` | Manrope (`400`, `500`, `600`, `700`, `800`) |
| Icons | `lucide-react-native` | `^0.511.0` | Minimal monochrome outline icons |
| Charts | `react-native-gifted-charts` + `react-native-svg` | `^1.4.83` / `15.16.0` | Grouped bar, donut, and area/line charts |
| Animation & Gestures | `react-native-reanimated` / `react-native-gesture-handler` / `react-native-worklets` | `4.7.1` / `~3.3.0` / `0.13.0` | Transitions, reduced-motion hooks, swipe actions |
| Forms & Validation | `react-hook-form` + `zod` + `@hookform/resolvers` | `^7.56.0` / `^4.6.7` / `^7.0.9` | Login & Transaction form validation |
| Backend SDK | `@supabase/supabase-js` + `react-native-url-polyfill` | `^2.49.4` / `^2.0.0` | Optional remote auth & PostgreSQL client |
| Local Storage & Security | `@react-native-async-storage/async-storage` / `expo-secure-store` | `2.2.0` / `~58.0.3` | Offline ledger storage & chunked token storage |
| Native Utilities | `expo-file-system`, `expo-sharing`, `expo-clipboard`, `expo-haptics`, `@react-native-community/datetimepicker` | SDK `~58.0.x` / `9.2.1` | PDF/Excel/CSV/JSON export, picker, haptics |
| Testing & Linting | `vitest` / `eslint` / `eslint-config-expo` | `^3.2.0` / `^9.25.0` / `~58.0.4` | Financial unit tests & static checks |

### 2.2 Folder Structure

```text
FinTrack/
├── app/                         # Expo Router pages
│   ├── _layout.tsx              # Root Stack + Font/Splash + Auth guard + QuickTransactionSheet + ToastHost
│   ├── index.tsx                # Auth redirector -> /(tabs) or /login
│   ├── login.tsx                # Sign-in screen + Password Recovery info sheet
│   ├── income.tsx               # Income breakdown screen (Salary, Extra from Parents, Additional)
│   ├── expenses.tsx             # Expense screen (All / Fixed / Personal tabs)
│   ├── emi.tsx                  # EMI manager (category cards, add/edit/delete, immediate payment)
│   ├── categories.tsx           # Category CRUD, multi-row/bulk add, icon picker, restore defaults
│   ├── reports.tsx              # Stack wrapper around ReportsView (showBack=true)
│   ├── report-detail.tsx        # 6 detailed sub-reports (income, expense, category, emi, payment_method, transactions)
│   ├── savings.tsx              # Deferred Savings Goals screen (still present in route tree)
│   ├── settings.tsx             # Display name, initial opening balance, theme, JSON backup/import, reset, sign out
│   └── (tabs)/
│       ├── _layout.tsx          # Bottom tabs: Home | Activity | + | Reports | Profile (Budget href: null)
│       ├── index.tsx            # Dashboard (Balance hero, 4 quick actions, Income/Expense cards, Recent Transactions)
│       ├── activity.tsx         # Transaction ledger grouped by day + Search + Filter BottomSheet + Swipe Edit/Delete
│       ├── add.tsx              # Fallback route for '+' Quick Entry tab
│       ├── budget.tsx           # Deferred Budget screen (hidden from tab bar via href: null)
│       ├── reports.tsx          # Bottom-tab wrapper around ReportsView (showBack=false)
│       └── profile.tsx          # User identity card, theme toggle, sign out, All FinTrack Modules directory
└── src/
    ├── components/
    │   ├── charts/              # ChartCard.tsx, MonochromeCharts.tsx (Bar, Donut, Area/Line charts)
    │   ├── finance/             # BalanceCard, BudgetProgressCard, EMICard, MonthSelector, StatCard, TransactionCard
    │   ├── forms/               # TransactionForm.tsx, QuickTransactionSheet.tsx
    │   ├── layout/              # MobileHeader.tsx
    │   ├── screens/             # ReportsView.tsx
    │   └── ui/                  # AnimatedNumber, Badge, BottomSheet, Button, CategoryIcon, ConfirmationDialog, CurrencyInput, DatePicker, EmptyState, Input, Select, SkeletonLoader, ThemeToggle, ToastHost
    ├── contexts/                # AuthContext.tsx, FinanceContext.tsx, ThemeContext.tsx, ToastContext.tsx
    ├── data/                    # defaults.ts (DEFAULT_USER_ID, DEFAULT_CATEGORIES, budget seed helpers)
    ├── lib/                     # haptics.ts, supabase.ts, theme.ts, utils.ts
    ├── repositories/            # interfaces.ts, asyncStorageRepository.ts, supabaseRepository.ts
    ├── services/                # financeService.ts, reportExportService.ts
    ├── types/                   # finance.ts
    └── utils/                   # calculations.ts, currency.ts, date.ts, reports.ts + __tests__/
```

### 2.3 Navigation & State Management

- **Navigation (`app/_layout.tsx` & `app/(tabs)/_layout.tsx`):**
  - Root `Stack` switches between `login` and `(tabs)` via an `useEffect` on `isAuthenticated` and `segments[0]`.
  - Bottom tab bar displays 5 visible items: **Home** (`index`), **Activity** (`activity`), **+** (`add` — hijacked `tabBarButton` opening `QuickTransactionSheet`), **Reports** (`reports`), and **Profile** (`profile`). `budget` has `options={{ href: null }}`.
- **State Management:** Pure React Context API (no Redux, Zustand, or TanStack Query):
  - `ThemeContext`: Stores `theme` (`'light' | 'dark'`) in `AsyncStorage` (`fintrack_theme_v1`) and syncs NativeWind `setColorScheme`.
  - `ToastContext`: Ephemeral in-memory toast queue.
  - `AuthContext`: Holds `session`, `user`, `isAuthenticated`, `isLoading`, delegating to `repos.auth`.
  - `FinanceContext`: Loads all datasets in parallel (`transactions`, `categories`, `budgetConfig`, `emis`, `savingsGoals`, `savingsTransfers`) into React state on login, performs optimistic/local state updates after repo mutations, and derives `summary`, `yearlySummary`, `expenseBreakdown`, `categoryBudgetStatuses`, `dailySpendingSeries`, and `savingsSummary` with `useMemo`.

### 2.4 Local Storage, API Integrations & Existing Supabase Setup

- **Local Storage Keys:**
  - `fintrack_local_data_v2` (`AsyncStorage`): JSON blob storing `StoredFinanceState` (`user`, `categories`, `budgetsByMonth`, `transactions`, `emis`, `savingsGoals`, `savingsTransfers`, `migratedIncomeSourcesV1`).
  - `fintrack_local_session_v2` (`SecureStore`): `AuthSession` JSON when `rememberMe === true` (otherwise held in module-level memory `ephemeralSession`).
  - `fintrack_theme_v1` & `fintrack_hide_balances_v1` (`AsyncStorage`): UI preferences.
- **Supabase Configuration (`src/lib/supabase.ts`):**
  - Reads `process.env.EXPO_PUBLIC_SUPABASE_URL` and `process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY`.
  - Currently **no `.env*` files exist** in the project root, so `isSupabaseConfigured()` returns `false` and `getActiveRepositories()` selects `createAsyncStorageRepositories()`.
  - Includes a well-built `ExpoSecureStoreAdapter` that splits strings > `1800` characters across `__chunks` + `__0..N` keys to stay under `expo-secure-store`'s 2048-byte limit on iOS/Android.
- **Mock / Default Data (`src/data/defaults.ts`):**
  - `DEFAULT_USER_ID = 'local-user'`.
  - `DEFAULT_CATEGORIES`: 7 income defaults (`salary`, `parent_support`, `relatives`, `friends`, `freelance`, `bonus`, `other_income`), 3 active fixed expense defaults (`parents`, `dad`, `brother_madrasa`; `ac_emi` is commented out), and 7 personal expense defaults (`petrol`, `food`, `games`, `mobile_recharge`, `shopping`, `medical`, `other_expenses`).
  - No fake seed transactions are auto-populated (`createEmptyState` starts with `transactions: []`, `emis: []`).

---

## 3. Module-Wise Feature Inventory

| Module | Status | Screen(s) & File Paths | Existing Functionality | CRUD & Dependencies | Required Backend Functionality |
|---|---|---|---|---|---|
| **Authentication** | **Partial (Local Ready / Supabase Prototype)** | `app/login.tsx`, `src/contexts/AuthContext.tsx`, `src/repositories/supabaseRepository.ts` | Email + password login (`min(4)`), `Remember me`, show/hide password, info-only "Forgot password?" sheet, Sign Out in Profile & Settings. | Reads/deletes session; updates profile name & opening balance. | Full Supabase Auth: `signUp`, `signInWithPassword`, email verification/resend, `resetPasswordForEmail`, `updateUser` password reset, `onAuthStateChange`, Edge Function `delete-account`. |
| **Dashboard** | **Implemented (UI Complete)** | `app/(tabs)/index.tsx` | IST greeting, Available Balance (`opening + net cash flow`), Hide/Reveal toggle, compact `MonthSelector`, 4 quick actions (`Expense`, `Income`, `EMI`, `Reports`), `Income (mo)`, `Expense (mo)`, `From Parents`, `Recent Transactions` (top 5). Budget UI commented out. | Reads `summary`, `monthTransactions`, `categories`, `user`; opens `QuickTransactionSheet`. | Server-hydrated `profiles`, `transactions`, `categories`; optional summary RPC/view matching exact frontend math. |
| **Income Management** | **Implemented** | `app/income.tsx`, `src/components/forms/TransactionForm.tsx` | Monthly Total Income, Salary Received, Extra from Parents (dashed card), Additional Income (Relatives, Friends, Freelance, Bonus, Other), filtered lists, tap-to-edit. | Creates/edits `income` transactions via `QuickTransactionSheet`. | `transactions` + `categories` (`type = 'income'`) CRUD with RLS & category ownership checks. |
| **Expense Management** | **Implemented** | `app/expenses.tsx`, `src/components/forms/TransactionForm.tsx` | Today / This Week / Fixed Paid / Personal cards, Quick Daily Entry shortcuts (`Petrol`, `Food`, `Games`, `Mobile Recharge`, `Shopping`), `All / Fixed / Personal` tabs, tap-to-edit. | Creates/edits `expense` transactions via `QuickTransactionSheet`. | `transactions` + `categories` (`type = 'expense'`) CRUD with RLS & `expense_group` enforcement. |
| **Transactions (Activity)** | **Implemented** | `app/(tabs)/activity.tsx`, `src/components/finance/TransactionCard.tsx`, `src/components/forms/QuickTransactionSheet.tsx` | Date-grouped ledger, search (notes/category/date), **Filter BottomSheet** (Period Scope, Type, Category, Payment Method, From/To Dates), `In / Out / Net` summary strip, swipe left to Edit/Delete + confirmation dialog. | Full CRUD (`list`, `create`, `update`, `remove`). Deleting an EMI-linked tx reverses `emi.payments` locally. | Paginated/indexed `transactions` CRUD, cascade/sync when deleting EMI-linked transactions, filtering by date/type/category/payment method. |
| **Categories** | **Implemented** | `app/categories.tsx`, `src/components/ui/CategoryIcon.tsx` | Search, `All / Income / Fixed / Personal` filter, single/multi-row creation, bulk comma/newline paste, inline icon/type/group picker, Edit, Delete (warns if tx exist), Restore Defaults. | Replaces full `categories` array via `saveCategories`. | Per-user `categories` CRUD (`INSERT/UPDATE/DELETE` individually instead of wipe-and-reinsert), `handle_new_user` default seeding trigger, soft-archive or `ON DELETE RESTRICT` check. |
| **EMI Management** | **Implemented (Minimal Transaction Flow)** | `app/emi.tsx`, `src/components/finance/EMICard.tsx`, `src/services/financeService.ts` | Category chips (`AC`, `Laptop`, `Phone`, `Bike`, `Appliance`, `Other`), Hero Total EMI Paid card, Add EMI bottom sheet (category, name, amount, month) that saves EMI & immediately logs 1 expense transaction without duplicate installment creation, expandable payment history, Edit & Delete EMI. | `emis` `list`, `upsert`, `remove`; `recordEMIPayment` creates 1 `Transaction` + appends `EMIPaymentRecord`. Note: `totalInstallments`, `totalLoanPaise`, `dueDay` exist in model (`null`/`5` defaults), simplified out of minimal UI form. | Normalized `emi_plans` + `emi_installments` tables; atomic `record_emi_payment` PostgreSQL RPC with `UNIQUE (emi_plan_id, installment_key)` preventing race-condition duplicates. |
| **Payment Methods** | **Implemented (Frontend Tagging & Reporting)** | `src/components/forms/TransactionForm.tsx`, `src/components/finance/TransactionCard.tsx`, `src/components/screens/ReportsView.tsx`, `app/(tabs)/activity.tsx` | Fixed 5 options (`UPI`, `Cash`, `Debit Card`, `Credit Card`, `Bank Transfer`) + `Not Tagged` fallback for legacy entries; filterable in Activity & Reports; grouped in Reports. | Stored optionally on `Transaction.paymentMethod`; NOT yet persisted by `SupabaseTransactionRepository`. | PostgreSQL `payment_method_enum` column `transactions.payment_method` (nullable) persisted on insert/update/select. |
| **Reports** | **Implemented (Comprehensive Redesign)** | `app/(tabs)/reports.tsx`, `app/reports.tsx`, `src/components/screens/ReportsView.tsx`, `app/report-detail.tsx`, `src/utils/reports.ts`, `src/services/reportExportService.ts` | `This Week / This Month / Last Month / This Year / Custom Range` (BottomSheet), Filter BottomSheet, Black Hero KPI Card (`Net Cash Flow`, `Total Income`, `Total Expenses`, `% vs prev`), 4 KPIs, Grouped Bar Chart, Interactive Expense Donut + drilldown, Income Sources list + drilldown, EMI Analysis card, Expense Trends line chart, Payment Method breakdown, Insights, 6 Detailed Report routes, PDF (vector grid)/Excel/CSV export. | Read-only aggregation over `transactions`, `categories`, `emis`; client-side export generation. | Indexed server queries / SQL Views & RPCs for period comparison, category/income/payment-method aggregations, and server-compatible export datasets. |
| **User Profile** | **Implemented** | `app/(tabs)/profile.tsx` | Initials avatar, display name, email, storage badge (`Supabase` / `Local Device`), theme toggle, Sign Out, module directory (currently includes `/savings` link). | Reads `AuthContext`; signs out; routes to modules. | `profiles` table synced with `auth.users` + `user_settings` sync. |
| **Settings** | **Implemented** | `app/settings.tsx` | Edit display name & `initialOpeningBalancePaise`, Monochrome theme toggle, JSON Backup Export (`fintrack-backup-v2.json`), JSON Backup Import (file picker or clipboard, supporting legacy browser `fintrack_local_data_v2`), Clear All Data, Sign Out. | `updateProfile`, `exportFinanceBackup`, `importFinanceBackup`, `clearAllData`. | `profiles` update (`display_name`, `initial_opening_balance_paise`), `user_settings` upsert, server-side bulk JSON import RPC / `clear_user_data` RPC (preserving or re-seeding defaults). |
| **Budget *(Deferred)*** | **Hidden (`href: null`)** | `app/(tabs)/budget.tsx` | Route exists in file tree; tab & Dashboard/Profile/Settings links commented out per user instruction. | `budgetConfig` still loaded in `FinanceContext`. | **Do not create `budget_configs` tables now.** |
| **Savings *(Deferred)*** | **Present (Scope Excluded)** | `app/savings.tsx` | Goals & deposit/withdrawal transfers screen still reachable from `profile.tsx` module list. | `savingsGoals` & `savingsTransfers` still loaded in `FinanceContext`. | **Do not create `savings_goals` or `savings_transfers` tables now.** |

---

## 4. Screen-Wise Data Requirements

| Screen Route | Reads Required | Writes / Mutations | Local UI / Ephemeral State | Navigation Dependencies |
|---|---|---|---|---|
| `app/index.tsx` | `AuthContext` (`isAuthenticated`, `isLoading`) | None | None | Redirects to `/login` or `/(tabs)` |
| `app/login.tsx` | `isAuthenticated`, `isSupabaseConfigured()` | `signIn(email, password, rememberMe)` | `showPassword`, `forgotOpen`, RHF form state | Redirects to `/(tabs)` on auth |
| `app/(tabs)/index.tsx` | `user.name`, `summary`, `monthTransactions` (top 5), `categories`, `hideBalances` | `toggleHideBalances`, `refreshAll` | None | `/income`, `/expenses`, `/emi`, `/(tabs)/reports`, `/(tabs)/activity`, `QuickTransactionSheet` |
| `app/(tabs)/activity.tsx` | `transactions`, `categories`, `selectedMonthYear`, `hideBalances` | `deleteTransaction`, `refreshAll`, edits via `QuickTransactionSheet` | `search`, `filterSheetOpen`, `typeFilter`, `categoryFilter`, `paymentMethodFilter`, `scopeFilter`, `startDate`, `endDate`, `deleteTarget` | `QuickTransactionSheet` |
| `app/(tabs)/reports.tsx` & `app/reports.tsx` | `transactions`, `categories`, `emis`, `selectedMonthYear`, `hideBalances` | `refreshAll`, `toggleHideBalances`, file export | `preset`, `customStart`, `customEnd`, `filters`, sheet modals, `drilldown` | `/report-detail`, `QuickTransactionSheet` |
| `app/report-detail.tsx` | `transactions`, `categories`, `emis`, `hideBalances`, route query params | Edits via `QuickTransactionSheet` | `searchQuery`, `categoryTab` | `/emi`, `QuickTransactionSheet` |
| `app/income.tsx` | `monthTransactions`, `categories`, `summary`, `hideBalances` | Opens `QuickTransactionSheet` with income category preset | None | `QuickTransactionSheet` |
| `app/expenses.tsx` | `monthTransactions`, `transactions`, `categories`, `summary`, `hideBalances` | Opens `QuickTransactionSheet` with expense category preset | `groupTab` (`all` / `fixed` / `variable`) | `QuickTransactionSheet` |
| `app/emi.tsx` | `emis`, `categories`, `selectedMonthYear`, `user.id`, `hideBalances` | `upsertEMI`, `payEMIInstallment`, `deleteEMI`, `refreshAll` | `selectedFilter`, `createOpen`, `configTarget`, `deleteTarget`, form inputs | Standalone Stack |
| `app/categories.tsx` | `categories`, `transactions` (usage counts) | `saveCategories` (create single/multi/bulk, update, delete, restore defaults) | `search`, `filterTab`, `createOpen`, `createMode`, `draftRows`, `bulkText`, `editTarget`, `deleteTarget` | Standalone Stack |
| `app/(tabs)/profile.tsx` | `user` (`name`, `email`), `ThemeContext` | `signOut`, `toggleTheme` | None | `/income`, `/expenses`, `/emi`, `/savings`, `/(tabs)/reports`, `/categories`, `/settings` |
| `app/settings.tsx` | `user` (`name`, `initialOpeningBalancePaise`), `ThemeContext` | `updateProfile`, `exportBackupJson`, `importBackupJson`, `clearAllData`, `signOut` | `name`, `openingBalance`, `importOpen`, `importText`, `clearConfirmOpen` | Back stack |

---

## 5. Existing Frontend Data Models (`src/types/finance.ts` & Zod Schemas)

### 5.1 TypeScript Entities Currently Defined

1. **`UserProfile`** (`src/types/finance.ts:138-146`):
   - `id: string` (`'local-user'` locally, `auth.uid()` UUID in Supabase)
   - `name: string`
   - `email: string`
   - `currency: 'INR'` (fixed literal)
   - `timezone: 'Asia/Kolkata'` (fixed literal)
   - `initialOpeningBalancePaise: number` (integer paise; defaults to `0`)
   - `isDemoUser: boolean`
2. **`AuthSession`** (`src/types/finance.ts:148-154`):
   - `user: UserProfile`, `isAuthenticated: boolean`, `rememberMe: boolean`, `signedInAt: string`, `mode: 'demo' | 'supabase'`.
3. **`Category`** (`src/types/finance.ts:29-37`):
   - `id: CategoryId` (currently slugs like `'salary'`, `'food'`, or `'cat_<uuid>'`)
   - `name: string`
   - `type: 'income' | 'expense'`
   - `expenseGroup?: 'fixed' | 'variable'` (only meaningful when `type === 'expense'`)
   - `icon: string` (key in `CATEGORY_ICON_MAP` in `src/components/ui/CategoryIcon.tsx`)
   - `isDefault: boolean`
   - `sortOrder: number`
4. **`Transaction`** (`src/types/finance.ts:42-57`):
   - `id: string` (`'tx_<uuid>'`)
   - `userId: string`
   - `type: 'income' | 'expense'`
   - `amountPaise: number` (non-negative integer paise; Zod enforces `> 0` in form)
   - `categoryId: CategoryId`
   - `date: string` (`YYYY-MM-DD` in `Asia/Kolkata`)
   - `note?: string` (max `160` chars in `TransactionForm`)
   - `paymentMethod?: 'upi' | 'cash' | 'debit_card' | 'credit_card' | 'bank_transfer'`
   - `isInternalTransfer?: boolean`
   - `emiId?: string` (optional FK link to EMI plan)
   - `emiInstallmentKey?: string` (e.g., `'2026-12'` or `'inst-1'`)
   - `createdAt: string`, `updatedAt: string` (ISO-8601 UTC timestamps)
5. **`EMIItem` & `EMIPaymentRecord`** (`src/types/finance.ts:80-112`):
   - `id: string`, `userId: string`, `name: string`, `emiCategory?: string` (`'AC' | 'Laptop' | 'Phone' | 'Bike' | 'Appliance' | 'Other'`), `categoryId: CategoryId`, `monthlyInstallmentPaise: number`, `totalInstallments: number | null`, `totalLoanPaise: number | null`, `startDate: string` (`YYYY-MM-DD`), `dueDay: number` (`1..28`, default `5`), `status: 'active' | 'completed' | 'paused'`, `payments: EMIPaymentRecord[]`, `createdAt`, `updatedAt`.
   - `EMIPaymentRecord`: `{ id, emiId, installmentKey, installmentNumber, amountPaise, paidDate, transactionId, note? }`.
6. **Deferred Types Present in Frontend (Do Not Create DB Tables Now):**
   - `BudgetConfig`, `PlannedFixedPayment`, `SavingsGoal`, `SavingsTransfer`.

### 5.2 Validation Rules Currently Enforced in UI

- **Login (`app/login.tsx`):** `email` valid email; `password` min `4` chars (needs alignment to Supabase Auth's min `6`+ chars).
- **Transaction Form (`TransactionForm.tsx`):** `type` enum `'income' | 'expense'`; `amount` > `₹0` (sanitized up to 2 decimal places in `CurrencyInput`); `categoryId` non-empty; `paymentMethod` optional enum; `date` regex `/^\d{4}-\d{2}-\d{2}$/`; `note` max `160` chars.
- **EMI Form (`app/emi.tsx`):** non-empty name (defaults to `emiCategory`); `amountPaise > 0`; duplicate installment check via `canRecordEMIPayment` (`emiInstallmentKey` uniqueness + `status === 'active'`).
- **Category Form (`app/categories.tsx`):** non-empty unique case-insensitive `name`.

---

## 6. Recommended Supabase Database Architecture

The schema below normalizes the active FinTrack domain into **6 PostgreSQL tables** + **1 enum type**, eliminating embedded JSON payment arrays, preserving integer paise accuracy (`BIGINT`), and keeping Budget/Savings/Investments excluded until future phases.

### Evaluation of Candidate Tables

- **`profiles`** — **Keep (Required):** Stores app-level user profile fields (`display_name`, `initial_opening_balance_paise`, `currency`, `timezone`) 1:1 with `auth.users(id)`.
- **`user_settings`** — **Keep (Required):** Stores user preferences (`theme_mode`, `hide_balances`, `default_payment_method`) separate from financial ledger balances so preferences sync across devices without cluttering `profiles`.
- **`categories`** — **Keep (Required):** Per-user income/expense classifications with canonical `slug` support (so default semantic rules like `'salary'` and `'parent_support'` remain intact while supporting custom user categories and safe archiving).
- **`payment_methods`** — **Reject as Table; Use PostgreSQL `ENUM` (`payment_method_enum`) + `CHECK`:** FinTrack has 5 fixed channels (`upi`, `cash`, `debit_card`, `credit_card`, `bank_transfer`) with zero per-user metadata or CRUD UI. Making it a user-owned table adds unnecessary joins and maintenance overhead. A `payment_accounts` table can be introduced cleanly in a later release if multi-bank balances are added.
- **`emi_plans`** — **Keep (Required, replaces flat `emis`):** Stores each EMI commitment's configuration (`monthly_installment_paise`, `total_installments`, `total_loan_paise`, optional `interest_rate_bps`, `due_day`, `status`).
- **`emi_installments`** — **Keep (Required, replaces embedded `emis.payments` JSONB):** Normalizes installment records with strict `UNIQUE(emi_plan_id, installment_key)` and 1:1 foreign key `transaction_id` to `transactions(id)` for atomic idempotency.
- **`transactions`** — **Keep (Required):** Core ledger storing completed/pending income, expenses, EMI outflows, payment methods, and internal transfer flags.

---

### Table Specifications

#### 6.1 `public.profiles`
- **Purpose:** Authenticated user profile and opening balance baseline (`1:1` with `auth.users`).
- **Columns:**
  - `id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE`
  - `display_name TEXT NOT NULL DEFAULT 'FinTrack User' CHECK (char_length(trim(display_name)) BETWEEN 1 AND 80)`
  - `email TEXT NOT NULL`
  - `currency TEXT NOT NULL DEFAULT 'INR' CHECK (currency IN ('INR'))`
  - `timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata' CHECK (char_length(timezone) > 0)`
  - `initial_opening_balance_paise BIGINT NOT NULL DEFAULT 0`
  - `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`
  - `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`
- **Example Record:** `('8a1f...', 'Ahmed Raza', 'ahmed@example.com', 'INR', 'Asia/Kolkata', 2500000, ...)`

#### 6.2 `public.user_settings`
- **Purpose:** Cross-device app UI and privacy settings (`1:1` with `profiles`).
- **Columns:**
  - `user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE`
  - `theme_mode TEXT NOT NULL DEFAULT 'light' CHECK (theme_mode IN ('light', 'dark', 'system'))`
  - `hide_balances BOOLEAN NOT NULL DEFAULT false`
  - `default_payment_method public.payment_method_enum DEFAULT 'upi'`
  - `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`
  - `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`
- **Example Record:** `('8a1f...', 'light', false, 'upi', ...)`

#### 6.3 `public.categories`
- **Purpose:** User-owned income and expense categories seeded automatically on signup.
- **Columns:**
  - `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
  - `user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE`
  - `slug TEXT NOT NULL CHECK (char_length(trim(slug)) BETWEEN 1 AND 64)`
  - `name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 60)`
  - `type TEXT NOT NULL CHECK (type IN ('income', 'expense'))`
  - `expense_group TEXT CHECK ((type = 'expense' AND expense_group IN ('fixed', 'variable')) OR (type = 'income' AND expense_group IS NULL))`
  - `icon TEXT NOT NULL DEFAULT 'Tag'`
  - `is_default BOOLEAN NOT NULL DEFAULT false`
  - `is_archived BOOLEAN NOT NULL DEFAULT false`
  - `sort_order INTEGER NOT NULL DEFAULT 0 CHECK (sort_order >= 0)`
  - `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`
  - `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`
- **Constraints & Indexes:**
  - `UNIQUE (user_id, slug)`
  - `UNIQUE INDEX uq_categories_user_name_ci ON public.categories (user_id, lower(trim(name)))`
  - `INDEX idx_categories_user_type ON public.categories (user_id, type, is_archived, sort_order)`
- **Example Record:** `('c01...', '8a1f...', 'parent_support', 'Extra from Parents', 'income', NULL, 'HeartHandshake', true, false, 2, ...)`

#### 6.4 `public.emi_plans`
- **Purpose:** Recurring EMI loan/appliance schedules (`AC`, `Laptop`, `Phone`, `Bike`, `Appliance`, `Other`).
- **Columns:**
  - `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
  - `user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE`
  - `category_id UUID NOT NULL REFERENCES public.categories(id) ON DELETE RESTRICT`
  - `name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 100)`
  - `emi_category TEXT NOT NULL DEFAULT 'Other' CHECK (char_length(trim(emi_category)) BETWEEN 1 AND 40)`
  - `monthly_installment_paise BIGINT NOT NULL CHECK (monthly_installment_paise > 0)`
  - `total_installments INTEGER CHECK (total_installments IS NULL OR total_installments > 0)`
  - `total_loan_paise BIGINT CHECK (total_loan_paise IS NULL OR total_loan_paise > 0)`
  - `interest_rate_bps INTEGER CHECK (interest_rate_bps IS NULL OR (interest_rate_bps >= 0 AND interest_rate_bps <= 100000))` *(optional future-ready basis points, e.g. `1250 = 12.50%`)*
  - `start_date DATE NOT NULL`
  - `due_day SMALLINT NOT NULL DEFAULT 5 CHECK (due_day BETWEEN 1 AND 28)`
  - `status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'paused'))`
  - `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`
  - `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`
- **Indexes:**
  - `INDEX idx_emi_plans_user_status ON public.emi_plans (user_id, status)`
- **Example Record:** `('e01...', '8a1f...', 'c02...', 'AC', 'AC', 240000, 6, 1440000, NULL, '2026-12-02', 5, 'active', ...)`

#### 6.5 `public.transactions`
- **Purpose:** Authoritative financial ledger for income, expenses, EMI payments, and internal transfers.
- **Columns:**
  - `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
  - `user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE`
  - `category_id UUID NOT NULL REFERENCES public.categories(id) ON DELETE RESTRICT`
  - `emi_plan_id UUID REFERENCES public.emi_plans(id) ON DELETE SET NULL`
  - `emi_installment_key TEXT`
  - `type TEXT NOT NULL CHECK (type IN ('income', 'expense'))`
  - `amount_paise BIGINT NOT NULL CHECK (amount_paise > 0)`
  - `transaction_date DATE NOT NULL`
  - `note TEXT CHECK (note IS NULL OR char_length(note) <= 160)`
  - `payment_method public.payment_method_enum` *(nullable for legacy/untagged imports)*
  - `status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'pending'))`
  - `is_internal_transfer BOOLEAN NOT NULL DEFAULT false`
  - `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`
  - `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`
- **Constraints & Indexes:**
  - `CHECK ((emi_plan_id IS NULL AND emi_installment_key IS NULL) OR (emi_plan_id IS NOT NULL AND emi_installment_key IS NOT NULL AND type = 'expense' AND is_internal_transfer = false))`
  - `UNIQUE (emi_plan_id, emi_installment_key)` *(PostgreSQL allows multiple NULLs, strictly blocking duplicate `(emi_plan_id, installment_key)` pairs)*
  - `INDEX idx_transactions_user_date ON public.transactions (user_id, transaction_date DESC, created_at DESC)`
  - `INDEX idx_transactions_user_type_date ON public.transactions (user_id, type, status, transaction_date)`
  - `INDEX idx_transactions_user_cat_date ON public.transactions (user_id, category_id, transaction_date)`
  - `INDEX idx_transactions_user_method ON public.transactions (user_id, payment_method)`
- **Example Record:** `('t01...', '8a1f...', 'c01...', NULL, NULL, 'income', 1500000, '2026-12-02', 'December Salary', 'bank_transfer', 'completed', false, ...)`

#### 6.6 `public.emi_installments`
- **Purpose:** Normalized installment payment log tying each EMI installment to its single expense transaction.
- **Columns:**
  - `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
  - `user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE`
  - `emi_plan_id UUID NOT NULL REFERENCES public.emi_plans(id) ON DELETE CASCADE`
  - `transaction_id UUID UNIQUE REFERENCES public.transactions(id) ON DELETE CASCADE`
  - `installment_key TEXT NOT NULL CHECK (char_length(trim(installment_key)) BETWEEN 1 AND 32)`
  - `installment_number INTEGER NOT NULL CHECK (installment_number >= 1)`
  - `amount_paise BIGINT NOT NULL CHECK (amount_paise > 0)`
  - `paid_date DATE NOT NULL`
  - `note TEXT CHECK (note IS NULL OR char_length(note) <= 160)`
  - `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`
- **Constraints & Indexes:**
  - `UNIQUE (emi_plan_id, installment_key)`
  - `UNIQUE (emi_plan_id, installment_number)`
  - `INDEX idx_emi_installments_plan ON public.emi_installments (emi_plan_id, installment_number)`
- **Example Record:** `('i01...', '8a1f...', 'e01...', 't02...', '2026-12', 1, 240000, '2026-12-02', 'AC • 2026-12', ...)`

---

## 7. Complete Entity Relationship Diagram

```mermaid
erDiagram
    AUTH_USERS ||--|| PROFILES : "1:1 (id -> id, ON DELETE CASCADE)"
    PROFILES ||--|| USER_SETTINGS : "1:1 (id -> user_id, ON DELETE CASCADE)"
    PROFILES ||--o{ CATEGORIES : "1:N (owns, ON DELETE CASCADE)"
    PROFILES ||--o{ EMI_PLANS : "1:N (owns, ON DELETE CASCADE)"
    PROFILES ||--o{ TRANSACTIONS : "1:N (owns, ON DELETE CASCADE)"
    PROFILES ||--o{ EMI_INSTALLMENTS : "1:N (owns, ON DELETE CASCADE)"

    CATEGORIES ||--o{ TRANSACTIONS : "1:N (categorizes, ON DELETE RESTRICT)"
    CATEGORIES ||--o{ EMI_PLANS : "1:N (expense ledger category, ON DELETE RESTRICT)"

    EMI_PLANS ||--o{ EMI_INSTALLMENTS : "1:N (tracks paid installments, ON DELETE CASCADE)"
    EMI_PLANS ||--o{ TRANSACTIONS : "1:N optional (linked EMI expense, ON DELETE SET NULL)"
    TRANSACTIONS ||--o| EMI_INSTALLMENTS : "1:1 optional (paid via tx, ON DELETE CASCADE)"

    PROFILES {
        uuid id PK
        text display_name
        text email
        text currency
        text timezone
        bigint initial_opening_balance_paise
        timestamptz created_at
        timestamptz updated_at
    }

    USER_SETTINGS {
        uuid user_id PK,FK
        text theme_mode
        boolean hide_balances
        payment_method_enum default_payment_method
        timestamptz created_at
        timestamptz updated_at
    }

    CATEGORIES {
        uuid id PK
        uuid user_id FK
        text slug
        text name
        text type
        text expense_group
        text icon
        boolean is_default
        boolean is_archived
        int sort_order
    }

    EMI_PLANS {
        uuid id PK
        uuid user_id FK
        uuid category_id FK
        text name
        text emi_category
        bigint monthly_installment_paise
        int total_installments
        bigint total_loan_paise
        int interest_rate_bps
        date start_date
        smallint due_day
        text status
    }

    TRANSACTIONS {
        uuid id PK
        uuid user_id FK
        uuid category_id FK
        uuid emi_plan_id FK
        text emi_installment_key
        text type
        bigint amount_paise
        date transaction_date
        text note
        payment_method_enum payment_method
        text status
        boolean is_internal_transfer
    }

    EMI_INSTALLMENTS {
        uuid id PK
        uuid user_id FK
        uuid emi_plan_id FK
        uuid transaction_id FK
        text installment_key
        int installment_number
        bigint amount_paise
        date paid_date
        text note
    }
```

### Deletion & Future-Expansion Rules

- **`profiles` -> All child tables:** `ON DELETE CASCADE` cleanly purges all financial records on account deletion without orphaned rows.
- **`categories` -> `transactions` / `emi_plans`:** `ON DELETE RESTRICT` prevents accidentally destroying historical category totals (frontend offers archiving or category reassignment instead).
- **`transactions` -> `emi_installments`:** `ON DELETE CASCADE` ensures deleting an EMI expense transaction automatically removes the paired `emi_installments` record, and an `AFTER DELETE` trigger recalculates `emi_plans.status`.
- **Future Expansion:** Future `budgets`, `savings_goals`, `savings_transfers`, and `investments` tables can attach cleanly via `user_id REFERENCES public.profiles(id)` and `category_id REFERENCES public.categories(id)` with zero breaking changes to existing tables.

---

## 8. Authentication Architecture

Use **Supabase Auth (`auth.users`)** exclusively. Never create a custom `passwords` table or store password hashes manually.

### Auth Flows & Expo Mobile Integration

1. **User Registration (`Sign Up`)**:
   - Add a **Sign In / Create Account** toggle on `app/login.tsx` calling `supabase.auth.signUp({ email, password, options: { data: { display_name }, emailRedirectTo: 'fintrack://auth/callback' } })`.
   - Update password Zod validation from `min(4)` to **`min(8)`** (matching Supabase minimum >= 6 and production hygiene).
   - PostgreSQL `AFTER INSERT ON auth.users` trigger (`handle_new_user`) creates `public.profiles`, `public.user_settings`, and seeds the user's `DEFAULT_CATEGORIES` rows atomically.
2. **Email Verification**:
   - Enable **Confirm Email** in Supabase Auth settings. When `data.session === null` after `signUp`, display a verification prompt with a **Resend Verification Email** (`supabase.auth.resend({ type: 'signup', email })`) action.
3. **Email & Password Login**:
   - Call `supabase.auth.signInWithPassword({ email, password })`. Fetch `public.profiles` after sign-in to hydrate `display_name` and `initial_opening_balance_paise`.
   - Fix `rememberMe` behavior: when `rememberMe === false`, keep session in memory (disable `persistSession` or clear `ExpoSecureStoreAdapter` on app cold start/background expiry) or standardize on biometric/PIN lock over `SecureStore` if persistent mobile sessions are desired.
4. **Forgot Password & Password Reset**:
   - Replace the static `Password Recovery` alert in `app/login.tsx` with an email input calling `supabase.auth.resetPasswordForEmail(email, { redirectTo: 'fintrack://auth/reset-password' })`.
   - Configure Expo deep linking (`scheme: "fintrack"` is already set in `app.json`) + `expo-linking` listener in `app/_layout.tsx` to exchange tokens/codes via `supabase.auth.setSession` / `exchangeCodeForSession` and open a **Set New Password** sheet calling `supabase.auth.updateUser({ password: newPassword })`.
5. **Session Persistence & Reactive Auth Listener**:
   - Retain `ExpoSecureStoreAdapter` in `src/lib/supabase.ts` (`autoRefreshToken: true`, `persistSession: true`, `detectSessionInUrl: false`).
   - Add `supabase.auth.onAuthStateChange((event, session) => ...)` inside `AuthContext.tsx` so token refreshes, `PASSWORD_RECOVERY`, and `SIGNED_OUT` events immediately update UI state and clear `FinanceContext` memory on sign-out.
6. **Protected Navigation**:
   - Keep `app/index.tsx` and `app/_layout.tsx` auth guard; add explicit handling so `/auth/reset-password` route stays accessible during `PASSWORD_RECOVERY` before redirecting to `/(tabs)`.
7. **Account Deletion**:
   - Create a verified **Supabase Edge Function (`delete-account`)** using `SUPABASE_SERVICE_ROLE_KEY` exclusively server-side: validates the caller's JWT (`auth.getUser()`), calls `supabaseAdmin.auth.admin.deleteUser(user.id)` (which triggers `ON DELETE CASCADE` on `profiles` and all user financial tables), and client calls `signOut()`.

---

## 9. Row Level Security (RLS) Strategy

1. **Zero Service Role Key in Client:** Only `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` exist in Expo client bundles (`app.json` / `.env` excluded from Git). `service_role` lives solely in Supabase Edge Functions.
2. **RLS Enabled Everywhere:** Enable `ALTER TABLE ... ENABLE ROW LEVEL SECURITY;` and `FORCE ROW LEVEL SECURITY` on `profiles`, `user_settings`, `categories`, `emi_plans`, `transactions`, and `emi_installments`.
3. **Cross-Table Ownership Validation:** Simple `auth.uid() = user_id` checks on `WITH CHECK` are NOT enough on tables with foreign keys — an attacker calling the Supabase REST API directly could otherwise insert a `transactions` row pointing to *another user's* `category_id` or `emi_plan_id`! Therefore, `INSERT` and `UPDATE` policies on `transactions`, `emi_plans`, and `emi_installments` verify ownership of referenced parent rows (`EXISTS (SELECT 1 FROM categories c WHERE c.id = category_id AND c.user_id = (SELECT auth.uid()))`, etc.).

### Policy Matrix (Using `(SELECT auth.uid())` for Per-Statement Plan Caching)

| Table | `SELECT` | `INSERT` | `UPDATE` | `DELETE` |
|---|---|---|---|---|
| `profiles` | `id = (SELECT auth.uid())` | Trigger-only (or `id = (SELECT auth.uid())`) | `id = (SELECT auth.uid())` (`WITH CHECK`: same) | Blocked on client (Edge Function `delete-account` handles `auth.users` deletion) |
| `user_settings` | `user_id = (SELECT auth.uid())` | `user_id = (SELECT auth.uid())` | `user_id = (SELECT auth.uid())` | `user_id = (SELECT auth.uid())` |
| `categories` | `user_id = (SELECT auth.uid())` | `user_id = (SELECT auth.uid())` | `user_id = (SELECT auth.uid())` | `user_id = (SELECT auth.uid())` |
| `emi_plans` | `user_id = (SELECT auth.uid())` | `user_id = (SELECT auth.uid())` + owned `category_id` (`type='expense'`) | Same ownership `USING` & `WITH CHECK` | `user_id = (SELECT auth.uid())` |
| `transactions` | `user_id = (SELECT auth.uid())` | `user_id = (SELECT auth.uid())` + owned `category_id` matching `type` + optional owned `emi_plan_id` | Same ownership `USING` & `WITH CHECK` | `user_id = (SELECT auth.uid())` |
| `emi_installments` | `user_id = (SELECT auth.uid())` | `user_id = (SELECT auth.uid())` + owned `emi_plan_id` + optional owned `transaction_id` | `user_id = (SELECT auth.uid())` + same FK checks | `user_id = (SELECT auth.uid())` |

---

## 10. Financial Business Logic & Calculation Architecture

### Canonical Formula Alignment (Dashboard, Activity & Reports)

| Metric | Exact Formula & Guards | Source of Truth |
|---|---|---|
| **Completed Non-Transfer Filter** | `status = 'completed' AND is_internal_transfer = false` | Both SQL & Frontend (`isInternalTransferTransaction`) |
| **Total Income** | $\sum \text{amount\_paise}$ where `type = 'income'`, `status = 'completed'`, `is_internal_transfer = false` | SQL RPC / View & `calculations.ts` |
| **Total Expenses** | $\sum \text{amount\_paise}$ where `type = 'expense'`, `status = 'completed'`, `is_internal_transfer = false` *(already includes paid EMI transactions — never add `emi_installments` on top!)* | SQL RPC / View & `calculations.ts` |
| **Net Cash Flow** | $\text{Total Income} - \text{Total Expenses}$ | Derived |
| **Opening / Available Balance** | `profiles.initial_opening_balance_paise + SUM(prior net cash flow before period start) + period Net Cash Flow` | SQL RPC (`get_monthly_summary`) & `calculateOpeningBalancePaise` |
| **Daily Average Expense** | `ROUND(Total Expenses / GREATEST(1, elapsed_days))` (returns `0` if period is entirely in the future or expenses = `0`) | `calculateReportSummaryMetrics` & SQL RPC |
| **Category / Income Share %** | `CASE WHEN grand_total > 0 THEN ROUND((cat_total::numeric / grand_total) * 100, 1) ELSE 0 END` | `calculateBreakdownByType` & SQL RPC |
| **EMI Paid Amount (Period)** | `SUM(amount_paise)` across deduplicated `(emi_plan_id, emi_installment_key)` completed expense transactions in period | `emi_installments` / `UNIQUE` constraint |
| **EMI Burden %** | `CASE WHEN total_income > 0 THEN ROUND((emi_paid::numeric / total_income) * 100, 1) ELSE 0 END` | `calculateEMIReportAnalysis` & SQL RPC |
| **Upcoming EMI Amount** | Sum of `monthly_installment_paise` for active `emi_plans` without an installment recorded for current IST month (`YYYY-MM`) | `calculateEMIReportAnalysis` / SQL |
| **Outstanding EMI Balance** | `SUM(GREATEST(0, total_loan_paise - paid_total))` over active `emi_plans` where `total_loan_paise IS NOT NULL` | `calculateEMIReportAnalysis` / SQL |
| **Expense Change % vs Prev** | `CASE WHEN prev > 0 THEN ROUND(((cur - prev)::numeric / ABS(prev)) * 100, 1) ELSE NULL END` | `calculateReportSummaryMetrics` & SQL RPC |
| **Payment Method Breakdown** | Grouped by `COALESCE(payment_method::text, 'unspecified')` on non-transfer completed transactions | `calculatePaymentMethodBreakdown` & SQL RPC |

### Timezone & Division-of-Labor Strategy

- **Timezone Consistency:** Store `transaction_date` as PostgreSQL `DATE` (already formatted `YYYY-MM-DD` in `Asia/Kolkata` on mobile). Server date calculations (`CURRENT_DATE` / `NOW()`) MUST always convert via `(NOW() AT TIME ZONE 'Asia/Kolkata')::date` so midnight IST rollovers never shift into the wrong UTC day.
- **Where Calculations Should Run:**
  - **PostgreSQL RPCs / Views:** Historical opening balances across thousands of transactions (`get_dashboard_summary`), full date-range & multi-filter **Reports** (`get_financial_report`), Yearly 12-month rollups, and EMI summary metrics. This avoids downloading every transaction from all years to render Dashboard/Reports!
  - **Frontend Utilities (`calculations.ts`, `reports.ts`):** Immediate UI optimism, input formatting (`formatINR`), interactive local drilldowns on already-fetched period pages, and offline fallback.

---

## 11. EMI Management Architecture

### Existing Behavior (`app/emi.tsx`, `EMICard.tsx`, `financeService.ts`)

1. Users pick an EMI category preset (`AC`, `Laptop`, `Phone`, `Bike`, `Appliance`, `Other`), name, amount, and month (`YYYY-MM`).
2. Saving creates/updates the `EMIItem` and immediately records an installment payment (`payEMIInstallment`), creating **1 expense transaction** (`emiId`, `emiInstallmentKey`) and appending to `emi.payments`.
3. `totalInstallments` (`null`), `totalLoanPaise` (`null`), and `dueDay` (`5`) are preserved in `EMIItem` so tenure/loan progress displays cleanly in Reports when set, without cluttering the minimal EMI form.

### Production Supabase Architecture (`emi_plans` + `emi_installments`)

- **Atomic Creation + First Payment & Repeat Installments (`record_emi_payment` RPC):**
  1. Single PostgreSQL transaction (`BEGIN ... COMMIT` implicit inside PL/pgSQL function).
  2. Authenticates via `auth.uid()` and locks the `emi_plans` row `FOR UPDATE`.
  3. Rejects if `status != 'active'`, or if `total_installments IS NOT NULL` and `existing_count >= total_installments`.
  4. Relies on `UNIQUE(emi_plan_id, installment_key)` on both `emi_installments` and `transactions` so concurrent double-taps from two devices are structurally impossible.
  5. Inserts **1 row into `transactions`** (`type = 'expense'`, `status = 'completed'`, `emi_plan_id`, `emi_installment_key`, optional `payment_method`) and **1 row into `emi_installments`** referencing `transaction_id`, then flips `emi_plans.status = 'completed'` if `next_count >= total_installments`.
- **Safe Reversal on Delete:** Deleting the transaction cascades to `emi_installments` (`ON DELETE CASCADE`), and an `AFTER DELETE` trigger automatically reverts `emi_plans.status` from `'completed'` back to `'active'` if remaining paid installments drop below `total_installments`.
- **Future Interest Support:** `emi_plans.interest_rate_bps` (nullable `INTEGER`) is included cleanly in the schema for optional APR reporting later without breaking existing no-interest schedules.

---

## 12. Backend Integration Architecture (`src/` Refactoring Plan)

### Target Module Layout

```text
src/
├── lib/
│   └── supabase.ts              # Keep ExpoSecureStoreAdapter + createClient; export typed SupabaseClient<Database>
├── types/
│   ├── database.types.ts        # Generated via `supabase gen types typescript`
│   └── finance.ts               # Domain interfaces mapped cleanly to DB UUIDs & snake_case rows
├── services/
│   ├── authService.ts           # signUp, signIn, signOut, resendVerification, resetPassword, updatePassword, deleteAccount
│   ├── profileService.ts        # getProfile, updateProfile, getUserSettings, updateUserSettings, clearUserData
│   ├── categoryService.ts       # list, create, createBulk, update, archive/delete, restoreDefaults
│   ├── transactionService.ts    # paginated list, create, update, remove, filter queries
│   ├── emiService.ts            # listPlansWithInstallments, createAndPayEmi, recordInstallment, updatePlan, deletePlan
│   ├── reportService.ts         # RPC calls: getFinancialReport, getDashboardSummary, exportTransactionsDataset
│   ├── financeService.ts        # CSV utilities + shared invariants
│   └── reportExportService.ts   # PDF / Excel / CSV formatters fed by filtered transactions
└── hooks/ (or TanStack Query)  # Recommended: @tanstack/react-query for cache, focus refetch, pull-to-refresh & invalidation
```

### Data Fetching, Caching & Error Handling

1. **Query Key Invalidation Map (TanStack Query or structured Context):**
   - Mutating `transactions` invalidates: `['transactions']`, `['dashboard-summary']`, `['reports']`, and (if `emi_plan_id` present) `['emi-plans']`.
   - Mutating `emi_plans` / `record_emi_payment` invalidates: `['emi-plans']`, `['transactions']`, `['dashboard-summary']`, `['reports']`.
   - Mutating `categories` invalidates: `['categories']`, `['reports']`, `['transactions']`.
2. **Error & Network Handling:** Map Postgres error codes cleanly (`23505` -> friendly duplicate message like `"This EMI installment is already paid"` or `"Category name already exists"`; `23503` -> `"Category in use — archive it instead"`; offline network errors -> non-destructive `Toast` retry prompt).
3. **Mock/Local Replacement Boundary:** Keep `AsyncStorage` ONLY for one-time legacy JSON backup migration (`importFinanceBackup` in Settings -> calls Supabase batch import RPC) and non-sensitive local splash caching.

---

## 13. Reports Backend Architecture

To replace scanning the entire client-side transaction array as data grows across years, expose **two dedicated PostgreSQL RPCs** (`SECURITY INVOKER` or `SECURITY DEFINER` strictly scoped to `auth.uid()`):

1. **`get_dashboard_summary(p_year INT, p_month INT)`**:
   - Computes carried-forward `opening_balance_paise` up to month start + current month `total_income_paise`, `salary_paise`, `parent_support_paise`, `fixed_expenses_paise`, `variable_expenses_paise`, `total_expenses_paise`, `net_cash_flow_paise`, and `available_balance_paise` in IST.
2. **`get_financial_report(p_start DATE, p_end DATE, p_prev_start DATE, p_prev_end DATE, p_type TEXT, p_category_id UUID, p_payment_method TEXT, p_granularity TEXT)`**:
   - Returns one JSONB payload containing:
     - `summary`: current & previous period Income, Expenses, Net Cash Flow, `% deltas`, `total_emi_paid_paise`, `emi_burden_pct`, `average_daily_expense_paise`, `highest_expense`, `total_transactions`.
     - `grouped_series`: aligned `daily` / `weekly` / `monthly` income & expense buckets.
     - `expense_breakdown`: joined with `categories` (`id`, `name`, `icon`, `expense_group`, `total_paise`, `percentage`, `count`).
     - `income_breakdown`: joined with `categories` (`Salary`, `Extra from Parents`, `Relatives`, `Friends`, `Freelance`, `Bonus`, etc.).
     - `payment_method_breakdown`: grouped by `COALESCE(payment_method::text, 'unspecified')`.
     - `emi_analysis`: period paid EMI, upcoming unpaid cycle total, pending installments, outstanding loan balance, EMI-to-income ratio, upcoming schedules.
   - Because all queries run with `WHERE t.user_id = auth.uid()` and `t.is_internal_transfer = false AND t.status = 'completed'`, every user stays strictly isolated and exports (`PDF / Excel / CSV`) query paginated/filtered `transactions` matching exact report parameters.

---

## 14. Recommended SQL Migration Drafts *(Draft Only — Not Executed)*

> Save as `supabase/migrations/20261202000001_initial_schema.sql` after review and approval.

```sql
-- ============================================================================
-- FinTrack Core PostgreSQL Schema, RLS Policies, Triggers & Atomic RPCs
-- Scope: Auth Profiles, Settings, Categories, Transactions, EMI Management, Reports
-- Excluded (Future Releases): Budget, Savings, Financial Goals, Investments
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Enums
DO $$ BEGIN
  CREATE TYPE public.payment_method_enum AS ENUM (
    'upi',
    'cash',
    'debit_card',
    'credit_card',
    'bank_transfer'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 2. Shared updated_at trigger helper
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- 3. Tables
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL DEFAULT 'FinTrack User'
    CHECK (char_length(trim(display_name)) BETWEEN 1 AND 80),
  email TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'INR' CHECK (currency IN ('INR')),
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata' CHECK (char_length(timezone) > 0),
  initial_opening_balance_paise BIGINT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.user_settings (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  theme_mode TEXT NOT NULL DEFAULT 'light'
    CHECK (theme_mode IN ('light', 'dark', 'system')),
  hide_balances BOOLEAN NOT NULL DEFAULT false,
  default_payment_method public.payment_method_enum DEFAULT 'upi',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  slug TEXT NOT NULL CHECK (char_length(trim(slug)) BETWEEN 1 AND 64),
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 60),
  type TEXT NOT NULL CHECK (type IN ('income', 'expense')),
  expense_group TEXT CHECK (
    (type = 'expense' AND expense_group IN ('fixed', 'variable'))
    OR (type = 'income' AND expense_group IS NULL)
  ),
  icon TEXT NOT NULL DEFAULT 'Tag',
  is_default BOOLEAN NOT NULL DEFAULT false,
  is_archived BOOLEAN NOT NULL DEFAULT false,
  sort_order INTEGER NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_categories_user_slug UNIQUE (user_id, slug)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_categories_user_name_ci
  ON public.categories (user_id, lower(trim(name)));
CREATE INDEX IF NOT EXISTS idx_categories_user_type
  ON public.categories (user_id, type, is_archived, sort_order);

CREATE TABLE IF NOT EXISTS public.emi_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  category_id UUID NOT NULL REFERENCES public.categories(id) ON DELETE RESTRICT,
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 100),
  emi_category TEXT NOT NULL DEFAULT 'Other'
    CHECK (char_length(trim(emi_category)) BETWEEN 1 AND 40),
  monthly_installment_paise BIGINT NOT NULL CHECK (monthly_installment_paise > 0),
  total_installments INTEGER CHECK (total_installments IS NULL OR total_installments > 0),
  total_loan_paise BIGINT CHECK (total_loan_paise IS NULL OR total_loan_paise > 0),
  interest_rate_bps INTEGER CHECK (
    interest_rate_bps IS NULL OR (interest_rate_bps >= 0 AND interest_rate_bps <= 100000)
  ),
  start_date DATE NOT NULL,
  due_day SMALLINT NOT NULL DEFAULT 5 CHECK (due_day BETWEEN 1 AND 28),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'paused')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_emi_plans_user_status
  ON public.emi_plans (user_id, status);

CREATE TABLE IF NOT EXISTS public.transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  category_id UUID NOT NULL REFERENCES public.categories(id) ON DELETE RESTRICT,
  emi_plan_id UUID REFERENCES public.emi_plans(id) ON DELETE SET NULL,
  emi_installment_key TEXT,
  type TEXT NOT NULL CHECK (type IN ('income', 'expense')),
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  transaction_date DATE NOT NULL,
  note TEXT CHECK (note IS NULL OR char_length(note) <= 160),
  payment_method public.payment_method_enum,
  status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'pending')),
  is_internal_transfer BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_transactions_emi_pair CHECK (
    (emi_plan_id IS NULL AND emi_installment_key IS NULL)
    OR (
      emi_plan_id IS NOT NULL
      AND emi_installment_key IS NOT NULL
      AND char_length(trim(emi_installment_key)) BETWEEN 1 AND 32
      AND type = 'expense'
      AND is_internal_transfer = false
    )
  ),
  CONSTRAINT uq_transactions_emi_installment UNIQUE (emi_plan_id, emi_installment_key)
);

CREATE INDEX IF NOT EXISTS idx_transactions_user_date
  ON public.transactions (user_id, transaction_date DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_user_type_status_date
  ON public.transactions (user_id, type, status, transaction_date);
CREATE INDEX IF NOT EXISTS idx_transactions_user_category
  ON public.transactions (user_id, category_id, transaction_date);
CREATE INDEX IF NOT EXISTS idx_transactions_user_method
  ON public.transactions (user_id, payment_method);

CREATE TABLE IF NOT EXISTS public.emi_installments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  emi_plan_id UUID NOT NULL REFERENCES public.emi_plans(id) ON DELETE CASCADE,
  transaction_id UUID UNIQUE REFERENCES public.transactions(id) ON DELETE CASCADE,
  installment_key TEXT NOT NULL CHECK (char_length(trim(installment_key)) BETWEEN 1 AND 32),
  installment_number INTEGER NOT NULL CHECK (installment_number >= 1),
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  paid_date DATE NOT NULL,
  note TEXT CHECK (note IS NULL OR char_length(note) <= 160),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_emi_installments_key UNIQUE (emi_plan_id, installment_key),
  CONSTRAINT uq_emi_installments_number UNIQUE (emi_plan_id, installment_number)
);

CREATE INDEX IF NOT EXISTS idx_emi_installments_plan
  ON public.emi_installments (emi_plan_id, installment_number);

-- 4. Updated_at triggers
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_user_settings_updated_at
  BEFORE UPDATE ON public.user_settings FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_categories_updated_at
  BEFORE UPDATE ON public.categories FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_emi_plans_updated_at
  BEFORE UPDATE ON public.emi_plans FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_transactions_updated_at
  BEFORE UPDATE ON public.transactions FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 5. Signup Seeding Trigger (Profile + Settings + Default Categories)
CREATE OR REPLACE FUNCTION public.seed_default_categories_for_user(p_user_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.categories (user_id, slug, name, type, expense_group, icon, is_default, sort_order)
  VALUES
    (p_user_id, 'salary', 'Salary', 'income', NULL, 'Briefcase', true, 1),
    (p_user_id, 'parent_support', 'Extra from Parents', 'income', NULL, 'HeartHandshake', true, 2),
    (p_user_id, 'relatives', 'Relatives', 'income', NULL, 'Users', true, 3),
    (p_user_id, 'friends', 'Friends', 'income', NULL, 'UserCheck', true, 4),
    (p_user_id, 'freelance', 'Freelance Income', 'income', NULL, 'Laptop', true, 5),
    (p_user_id, 'bonus', 'Bonus / Gift', 'income', NULL, 'Gift', true, 6),
    (p_user_id, 'other_income', 'Other Income', 'income', NULL, 'PlusCircle', true, 7),
    (p_user_id, 'parents', 'Parents', 'expense', 'fixed', 'Users', true, 2),
    (p_user_id, 'dad', 'Dad', 'expense', 'fixed', 'UserCheck', true, 3),
    (p_user_id, 'brother_madrasa', 'Brother''s Madrasa', 'expense', 'fixed', 'BookOpen', true, 4),
    (p_user_id, 'petrol', 'Petrol', 'expense', 'variable', 'Fuel', true, 5),
    (p_user_id, 'food', 'Food', 'expense', 'variable', 'Utensils', true, 6),
    (p_user_id, 'games', 'Games', 'expense', 'variable', 'Gamepad2', true, 7),
    (p_user_id, 'mobile_recharge', 'Mobile Recharge', 'expense', 'variable', 'Smartphone', true, 8),
    (p_user_id, 'shopping', 'Shopping', 'expense', 'variable', 'ShoppingBag', true, 9),
    (p_user_id, 'medical', 'Medical', 'expense', 'variable', 'Stethoscope', true, 10),
    (p_user_id, 'other_expenses', 'Other Expenses', 'expense', 'variable', 'Receipt', true, 11)
  ON CONFLICT (user_id, slug) DO NOTHING;
END;
$$;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_name TEXT;
BEGIN
  v_name := COALESCE(
    NULLIF(trim(NEW.raw_user_meta_data ->> 'display_name'), ''),
    NULLIF(trim(NEW.raw_user_meta_data ->> 'name'), ''),
    NULLIF(split_part(COALESCE(NEW.email, ''), '@', 1), ''),
    'FinTrack User'
  );

  INSERT INTO public.profiles (id, display_name, email)
  VALUES (NEW.id, left(v_name, 80), COALESCE(NEW.email, ''));

  INSERT INTO public.user_settings (user_id)
  VALUES (NEW.id);

  PERFORM public.seed_default_categories_for_user(NEW.id);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 6. Reconcile EMI plan status when an EMI installment is deleted (e.g. tx cascade delete)
CREATE OR REPLACE FUNCTION public.reconcile_emi_plan_on_installment_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_remaining INTEGER;
  v_total INTEGER;
BEGIN
  SELECT total_installments INTO v_total
  FROM public.emi_plans
  WHERE id = OLD.emi_plan_id;

  SELECT COUNT(*) INTO v_remaining
  FROM public.emi_installments
  WHERE emi_plan_id = OLD.emi_plan_id;

  IF v_total IS NOT NULL AND v_remaining < v_total THEN
    UPDATE public.emi_plans
    SET status = 'active'
    WHERE id = OLD.emi_plan_id AND status = 'completed';
  END IF;
  RETURN OLD;
END;
$$;

CREATE TRIGGER trg_emi_installments_after_delete
  AFTER DELETE ON public.emi_installments
  FOR EACH ROW EXECUTE FUNCTION public.reconcile_emi_plan_on_installment_delete();

-- 7. Row Level Security (RLS)
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles FORCE ROW LEVEL SECURITY;
ALTER TABLE public.user_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_settings FORCE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories FORCE ROW LEVEL SECURITY;
ALTER TABLE public.emi_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.emi_plans FORCE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions FORCE ROW LEVEL SECURITY;
ALTER TABLE public.emi_installments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.emi_installments FORCE ROW LEVEL SECURITY;

-- Profiles
CREATE POLICY profiles_select_own ON public.profiles
  FOR SELECT USING (id = (SELECT auth.uid()));
CREATE POLICY profiles_update_own ON public.profiles
  FOR UPDATE USING (id = (SELECT auth.uid()))
  WITH CHECK (id = (SELECT auth.uid()));

-- User Settings
CREATE POLICY user_settings_select_own ON public.user_settings
  FOR SELECT USING (user_id = (SELECT auth.uid()));
CREATE POLICY user_settings_insert_own ON public.user_settings
  FOR INSERT WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY user_settings_update_own ON public.user_settings
  FOR UPDATE USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY user_settings_delete_own ON public.user_settings
  FOR DELETE USING (user_id = (SELECT auth.uid()));

-- Categories
CREATE POLICY categories_select_own ON public.categories
  FOR SELECT USING (user_id = (SELECT auth.uid()));
CREATE POLICY categories_insert_own ON public.categories
  FOR INSERT WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY categories_update_own ON public.categories
  FOR UPDATE USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY categories_delete_own ON public.categories
  FOR DELETE USING (user_id = (SELECT auth.uid()));

-- EMI Plans (with category ownership check)
CREATE POLICY emi_plans_select_own ON public.emi_plans
  FOR SELECT USING (user_id = (SELECT auth.uid()));
CREATE POLICY emi_plans_insert_own ON public.emi_plans
  FOR INSERT WITH CHECK (
    user_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.categories c
      WHERE c.id = category_id AND c.user_id = (SELECT auth.uid()) AND c.type = 'expense'
    )
  );
CREATE POLICY emi_plans_update_own ON public.emi_plans
  FOR UPDATE USING (user_id = (SELECT auth.uid()))
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.categories c
      WHERE c.id = category_id AND c.user_id = (SELECT auth.uid()) AND c.type = 'expense'
    )
  );
CREATE POLICY emi_plans_delete_own ON public.emi_plans
  FOR DELETE USING (user_id = (SELECT auth.uid()));

-- Transactions (with category & optional EMI plan ownership checks)
CREATE POLICY transactions_select_own ON public.transactions
  FOR SELECT USING (user_id = (SELECT auth.uid()));
CREATE POLICY transactions_insert_own ON public.transactions
  FOR INSERT WITH CHECK (
    user_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.categories c
      WHERE c.id = category_id AND c.user_id = (SELECT auth.uid()) AND c.type = type
    )
    AND (
      emi_plan_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.emi_plans ep
        WHERE ep.id = emi_plan_id AND ep.user_id = (SELECT auth.uid())
      )
    )
  );
CREATE POLICY transactions_update_own ON public.transactions
  FOR UPDATE USING (user_id = (SELECT auth.uid()))
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.categories c
      WHERE c.id = category_id AND c.user_id = (SELECT auth.uid()) AND c.type = type
    )
    AND (
      emi_plan_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.emi_plans ep
        WHERE ep.id = emi_plan_id AND ep.user_id = (SELECT auth.uid())
      )
    )
  );
CREATE POLICY transactions_delete_own ON public.transactions
  FOR DELETE USING (user_id = (SELECT auth.uid()));

-- EMI Installments
CREATE POLICY emi_installments_select_own ON public.emi_installments
  FOR SELECT USING (user_id = (SELECT auth.uid()));
CREATE POLICY emi_installments_insert_own ON public.emi_installments
  FOR INSERT WITH CHECK (
    user_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.emi_plans ep
      WHERE ep.id = emi_plan_id AND ep.user_id = (SELECT auth.uid())
    )
  );
CREATE POLICY emi_installments_update_own ON public.emi_installments
  FOR UPDATE USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY emi_installments_delete_own ON public.emi_installments
  FOR DELETE USING (user_id = (SELECT auth.uid()));

-- 8. Atomic EMI Payment RPC
CREATE OR REPLACE FUNCTION public.record_emi_payment(
  p_emi_plan_id UUID,
  p_installment_key TEXT,
  p_paid_date DATE,
  p_amount_paise BIGINT DEFAULT NULL,
  p_note TEXT DEFAULT NULL,
  p_payment_method public.payment_method_enum DEFAULT 'upi'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_plan public.emi_plans%ROWTYPE;
  v_paid_count INTEGER;
  v_next_num INTEGER;
  v_amount BIGINT;
  v_note TEXT;
  v_tx public.transactions%ROWTYPE;
  v_inst public.emi_installments%ROWTYPE;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_plan
  FROM public.emi_plans
  WHERE id = p_emi_plan_id AND user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'EMI plan not found';
  END IF;

  IF v_plan.status <> 'active' THEN
    RAISE EXCEPTION 'Cannot pay an EMI with status %', v_plan.status;
  END IF;

  SELECT COUNT(*) INTO v_paid_count
  FROM public.emi_installments
  WHERE emi_plan_id = v_plan.id;

  IF v_plan.total_installments IS NOT NULL AND v_paid_count >= v_plan.total_installments THEN
    RAISE EXCEPTION 'All configured installments have already been paid';
  END IF;

  v_next_num := v_paid_count + 1;
  v_amount := COALESCE(p_amount_paise, v_plan.monthly_installment_paise);
  IF v_amount <= 0 THEN
    RAISE EXCEPTION 'Installment amount must be positive';
  END IF;

  v_note := COALESCE(
    NULLIF(trim(p_note), ''),
    v_plan.name || ' (' || v_plan.emi_category || ') • ' || p_installment_key
  );

  INSERT INTO public.transactions (
    user_id, category_id, emi_plan_id, emi_installment_key,
    type, amount_paise, transaction_date, note, payment_method, status, is_internal_transfer
  ) VALUES (
    v_user_id, v_plan.category_id, v_plan.id, p_installment_key,
    'expense', v_amount, p_paid_date, left(v_note, 160), p_payment_method, 'completed', false
  )
  RETURNING * INTO v_tx;

  INSERT INTO public.emi_installments (
    user_id, emi_plan_id, transaction_id, installment_key, installment_number,
    amount_paise, paid_date, note
  ) VALUES (
    v_user_id, v_plan.id, v_tx.id, p_installment_key, v_next_num,
    v_amount, p_paid_date, NULLIF(trim(p_note), '')
  )
  RETURNING * INTO v_inst;

  IF v_plan.total_installments IS NOT NULL AND v_next_num >= v_plan.total_installments THEN
    UPDATE public.emi_plans SET status = 'completed' WHERE id = v_plan.id;
  END IF;

  RETURN jsonb_build_object(
    'transaction', to_jsonb(v_tx),
    'installment', to_jsonb(v_inst)
  );
END;
$$;
```

---

## 15. Frontend-to-Database Mapping

| Frontend Model / Field | Target DB Table.Column | Transformation / Migration Note |
|---|---|---|
| `UserProfile.id` | `profiles.id` | Replace `'local-user'` with `auth.users.id` UUID |
| `UserProfile.name` | `profiles.display_name` | Rename `name` -> `display_name` |
| `UserProfile.email` | `profiles.email` | Synced from `auth.users` |
| `UserProfile.initialOpeningBalancePaise` | `profiles.initial_opening_balance_paise` | Integer paise (`BIGINT`) |
| `ThemeContext.theme` / `FinanceContext.hideBalances` | `user_settings.theme_mode` / `hide_balances` | Currently local AsyncStorage -> migrate to `user_settings` |
| `Category.id` (`'food'`, `'salary'`, `'cat_...'`) | `categories.slug` + `categories.id` (UUID) | Split legacy string ID into `slug` (business key) + `id` (`UUID` PK) |
| `Category.expenseGroup` | `categories.expense_group` | Enforce `NULL` when `type = 'income'` |
| `Transaction.id` (`'tx_...'`) | `transactions.id` (`UUID`) | Generate RFC-4122 UUIDs (remove `'tx_'` prefix) |
| `Transaction.date` | `transactions.transaction_date` (`DATE`) | Preserves IST `YYYY-MM-DD` |
| `Transaction.paymentMethod` | `transactions.payment_method` | Map via `payment_method_enum` (nullable) |
| `Transaction.isInternalTransfer` | `transactions.is_internal_transfer` | Boolean `DEFAULT false` |
| `Transaction.emiId` / `emiInstallmentKey` | `transactions.emi_plan_id` / `emi_installment_key` | Rename `emi_id` -> `emi_plan_id` (`UUID` FK) |
| *(Missing on `Transaction`)* | `transactions.status` | `'completed' \| 'pending'`, default `'completed'` |
| `EMIItem` | `emi_plans` | Replace `payments JSONB` with `emi_installments` rows; add `emi_category` column |
| `EMIPaymentRecord` | `emi_installments` | Normalized table linked 1:1 to `transactions.id` |

---

## 16. Testing & Verification Plan

1. **Authentication & Session Tests:** Verify Sign Up triggers `profiles` + `user_settings` + 17 default `categories`; verify Email Confirmation enforcement; test `resetPasswordForEmail` + deep-link password update; verify `ExpoSecureStoreAdapter` chunking above 2048 bytes on iOS & Android; test `delete-account` Edge Function cascade cleanup.
2. **RLS & Cross-User Security Tests (PostgreSQL `pgTAP` or Supabase JS multi-user harness):** Sign in as User A & User B; verify User B receives `0` rows on `SELECT` and fails `INSERT/UPDATE/DELETE` on User A's tables, and fails inserting a `transaction` referencing User A's `category_id` or `emi_plan_id`.
3. **Atomic EMI & Duplicate Prevention Tests:** Run parallel `record_emi_payment` calls with the same `(emi_plan_id, installment_key)` -> verify exactly 1 transaction + 1 installment succeeds and the second raises unique constraint error (`23505`). Delete the transaction -> verify `emi_installments` cascades away and `emi_plans.status` reverts if incomplete.
4. **Financial Accuracy & Reports Parity Tests:** Verify `get_dashboard_summary` and `get_financial_report` RPCs return identical paise totals to Vitest assertions (`calculations.test.ts` + `reports.test.ts`), including internal transfer exclusion, division-by-zero safety, and IST boundary dates (`23:59 IST`).
5. **Client Compatibility & Failure Handling:** Test Android & iOS builds offline (timeout/retry UX without losing drafts) and JSON backup import migration from `AsyncStorage` (`fintrack_local_data_v2`) into Supabase.

---

## 17. Backend Implementation Roadmap

| Phase | Scope | Key Tasks | Exit Criteria |
|---|---|---|---|
| **Phase 1: Supabase Provisioning** | Project, Env, Schema | Provision Supabase project, configure `EXPO_PUBLIC_SUPABASE_*`, review & apply SQL migration + RLS + seed trigger. | Schema, indexes, triggers & RLS verified in SQL Editor. |
| **Phase 2: Authentication** | Auth UI & Deep Links | Enable Sign Up, Email Confirmation, Reset Password deep links (`fintrack://`), `onAuthStateChange`, Edge Function `delete-account`. | Full auth lifecycle tested on iOS & Android. |
| **Phase 3: Normalized Data Layer** | Types, Services & Caching | Generate `database.types.ts`, replace prototype `supabaseRepository.ts` with modular services + UUID PKs, sync `user_settings`, add React Query/invalidation. | CRUD across Income, Expenses, Activity, Categories & Profile persists to Supabase. |
| **Phase 4: EMI & Reports Backend** | RPCs & Server Aggregations | Wire `record_emi_payment` RPC, `get_dashboard_summary`, and `get_financial_report` RPCs; map legacy AsyncStorage JSON import to Postgres batch RPC. | Dashboard, EMI & Reports match server math with zero duplicate EMIs. |
| **Phase 5: Security & Release QA** | Verification | Multi-user RLS penetration tests, offline error UX verification, `vitest`, `tsc`, EAS preview builds. | Production readiness sign-off. |

---

## 18. Existing Bugs & Technical Risks Observed in Codebase

1. **Broken Category Persistence in `SupabaseBudgetRepository.saveCategories` (`src/repositories/supabaseRepository.ts:294-316`):** Uses `DELETE FROM categories WHERE user_id = ...` followed by `INSERT`. With normalized `ON DELETE RESTRICT` foreign keys from `transactions`, this will fail whenever any category is referenced by a transaction. Must migrate to granular `insert` / `update` / `delete-or-archive`.
2. **Data Loss / Stale State in `SupabaseTransactionRepository` & `SupabaseEMIRepository` (`src/repositories/supabaseRepository.ts:138-227, 319-364`):**
   - `transactions.create()` and `update()` drop `paymentMethod` and `isInternalTransfer`.
   - `transactions.remove()` does not remove the corresponding entry from `emis.payments`, leaving EMI cards showing deleted payments.
   - `emis.list()` and `upsert()` drop `emiCategory`.
3. **Non-Atomic Two-Step EMI Creation (`app/emi.tsx:238-245`):** Sequentially calls `upsertEMI()` then `payEMIInstallment()`, risking an orphan EMI with zero payments if the second request fails offline.
4. **Prefixed IDs Incompatible with PostgreSQL `UUID` (`src/lib/utils.ts:8-16`):** `generateId('tx')` outputs `'tx_<uuid>'`, which fails PostgreSQL `UUID` column validation.
5. **Auth Gaps (`src/contexts/AuthContext.tsx`, `app/login.tsx`, `src/repositories/supabaseRepository.ts`):**
   - No `supabase.auth.onAuthStateChange` subscription in `AuthContext.tsx`.
   - `app/login.tsx` validates `password` at `min(4)` instead of Supabase's minimum `6+`.
   - `SupabaseAuthRepository.signIn()` forces `rememberMe: true` regardless of checkbox state.
   - `clearAllData()` in `supabaseRepository.ts` does not reset `categories` back to defaults or clear `profiles.initial_opening_balance_paise`.
6. **Legacy Deferred Code Coupled in `FinanceContext.tsx`:** Dashboard and Context still execute `budgetConfig` and `savingsGoals`/`savingsTransfers` fetches on every load despite Budget being hidden (`href: null`). Profile still shows a link to `/savings`.

---

## 19. Missing Requirements & Decisions Requiring Your Approval

| # | Decision Topic | Options / Recommendation | Impact |
|---|---|---|---|
| **1** | **Account Registration Mode** | Keep invite-only / admin-created single user *(note current login footer: "Public registration disabled")*, **OR** enable self-service Sign Up in `app/login.tsx`? | Controls `app/login.tsx` UI and Supabase `Disable Signup` setting. |
| **2** | **Local-to-Cloud Data Migration** | Automatically offer a one-time prompt after first Supabase sign-in to upload existing `AsyncStorage` (`fintrack_local_data_v2`) transactions/EMIs/categories, or rely solely on **Settings → Import JSON**? | Prevents users losing offline device entries when switching to Supabase. |
| **3** | **Deferred Screens (`Budget` & `Savings`)** | Keep `app/savings.tsx` & `budget.tsx` local-only/hidden until Phase 2, or hide the `/savings` link from `app/(tabs)/profile.tsx` now while keeping Budget hidden? | Avoids confusion if users tap Savings while Supabase tables don't exist yet. |
| **4** | **Pending Transactions UI** | We added `status ('completed' \| 'pending')` to the planned `transactions` SQL table — do you want a UI toggle for Scheduled/Pending transactions now, or keep all manual entries `'completed'` until later? | Determines whether Activity/Quick Entry needs a status field. |
| **5** | **EMI Optional Fields in UI** | Normalized `emi_plans` supports `total_installments`, `total_loan_paise`, `due_day`, and optional `interest_rate_bps` — keep them optional/hidden in the minimal Add EMI sheet or expose an "Optional Loan Info" drawer? | Determines whether Reports shows `Outstanding Loan` & `Pending Installments` from user input. |
| **6** | **Password Policy & Biometrics** | Enforce >= 8 character passwords + email verification, and add FaceID/TouchID unlock (`expo-local-authentication`) over SecureStore session? | Impacts `app/login.tsx` and native permissions. |
| **7** | **TanStack Query Adoption** | Adopt `@tanstack/react-query` for Supabase caching/retry/invalidation, or extend the existing `FinanceContext` + repository pattern directly? | Determines Phase 3 state-layer scope. |

---

*End of Analysis. Awaiting your review and approval of the decisions in Section 19 before implementing Phase 1 migrations or modifying application code.*
