# FinTrack — Final Backend Architecture & Migration Plan

**Status:** Finalized Specification Ready for Approval (No migrations executed, no frontend code modified)  
**Target Platform:** FinTrack Mobile (React Native `0.88.1` / Expo SDK `~58.1.0` — iOS & Android)  
**Backend Stack:** Supabase (PostgreSQL 15+, Supabase Auth, Row Level Security, PL/pgSQL RPCs, Security-Invoker Views)

---

## 1. Approved Product & Architectural Decisions

| Area | Approved Decision | Architecture Implementation |
|---|---|---|
| **Application Scope** | Personal Income, Expense, and EMI management + Reporting | 6 PostgreSQL tables (`profiles`, `user_settings`, `categories`, `emi_plans`, `transactions`, `emi_installments`) + `payment_method_enum`. Zero Budget, Savings, Goal, or Investment tables. |
| **Account Provisioning** | Admin-created accounts initially; public registration disabled | Disable public signups in Supabase Auth (`Allow new users to sign up = OFF`); admin provisions users via Supabase Dashboard/Admin API; login-only UI in `app/login.tsx` + Forgot/Reset Password deep links. |
| **Local Data Migration** | Preserve existing `fintrack_local_data_v2` via one-time confirmed flow | Client detects non-empty `fintrack_local_data_v2` after first sign-in, asks confirmation, sends JSON payload to `import_legacy_financial_data` RPC with deterministic `idempotency_key`, verifies counts & paise totals, and retains local backup until verified. |
| **Deferred Modules** | Hide Budget & Savings without deleting frontend files | `app/(tabs)/budget.tsx` remains hidden (`href: null`); `app/savings.tsx` remains intact in repo while removing/commenting its Profile menu entry in `app/(tabs)/profile.tsx` during backend integration. |
| **Transaction Status** | Manual transactions completed by default | `transactions.status` defaults to `'completed'` (`CHECK (status IN ('completed', 'pending'))`). Reporting queries filter `status = 'completed' AND is_internal_transfer = false`. |
| **EMI Details** | Support optional EMI loan metadata | `emi_plans` supports nullable `total_installments`, `total_loan_paise`, and `interest_rate_bps` (plus required `monthly_installment_paise`, `start_date`, `due_day`, `emi_category`). |
| **Auth & Passwords** | Secure session storage + strong passwords | Chunked `ExpoSecureStoreAdapter`, `onAuthStateChange` listener, client password schema updated to strong passwords (`>= 8` chars), and `resetPasswordForEmail` + `updateUser` recovery flow. |
| **State Management** | Retain React Context + `IDataRepositorySet` initially | Refactor `src/repositories/supabaseRepository.ts` + `FinanceContext.tsx` to call the finalized RPCs and normalized tables without adding TanStack Query right now. |

---

## 2. Summary of the 20 SQL Corrections Applied

All 20 structural, security, and financial integrity issues identified in the initial draft have been fixed across `001`–`004`:

| # | Correction Applied | Where Fixed | Technical Fix |
|---|---|---|---|
| **1** | **Ambiguous Column References in RLS Policies** | `002_security_policies.sql` | Fixed `c.type = type` (which resolved to `c.type = c.type` inside `EXISTS`) by qualifying every column explicitly (`c.type = transactions.type`, `c.type = emi_plans.category_type`, `c.id = transactions.category_id`). |
| **2** | **Cross-User FK Ownership at DB Constraint Level** | `001_initial_schema.sql` | Added `UNIQUE (id, user_id, type)` on `categories` and `UNIQUE (id, user_id)` on `emi_plans` / `transactions`, enforcing composite FKs (`fk_transactions_category_owner_type`, `fk_transactions_emi_plan_owner`, `fk_emi_plans_category_owner_type`, `fk_emi_installments_plan_owner`). |
| **3** | **Prevent Category Type Changes Invalidating History** | `001` + `003` (`guard_category_mutations`) | Enforced via `ON UPDATE RESTRICT` composite FKs **and** an explicit `BEFORE UPDATE` trigger raising a domain error if `type` changes while referenced by `transactions` or `emi_plans`. |
| **4** | **Fix EMI Deletion FK vs. CHECK Conflict** | `001_initial_schema.sql` | Replaced conflicting `ON DELETE SET NULL` + `chk_transactions_emi_pair` + `user_id NOT NULL` with `ON DELETE RESTRICT` on `emi_plan_id` references and `'archived'` EMI plan status. |
| **5** | **Preserve Historical Expense Transactions on Plan Retirement** | `001` + `003` (`archive_emi_plan`) | Added `'archived'` to `emi_plans.status`; `archive_emi_plan()` sets `status = 'archived'` instead of deleting rows, preserving all historical `transactions` and `emi_installments`. |
| **6** | **Block Direct EMI Installment & EMI-Tx Mutations Bypassing RPCs** | `20261202000002` + `20261202000003` (`guard_transaction_emi_mutations`, `guard_emi_plan_mutations`) | Revoked `INSERT/UPDATE/DELETE` on `emi_installments` and `INSERT` on `emi_plans` from `authenticated`; added column-level `UPDATE` grants; added `RESTRICTIVE` RLS + `SECURITY INVOKER` triggers checking **both** `current_user NOT IN ('authenticated','anon')` **and** `app.emi_rpc_context = 'true'`. |
| **7** | **Atomic EMI Creation + First Payment** | `20261202000003` (`create_emi_and_record_first_payment`) | Creates `emi_plans`, `transactions`, and `emi_installments` in a single atomic PL/pgSQL transaction — zero orphan EMIs if network drops. |
| **8** | **Atomic EMI Payment Editing & Reversal** | `20261202000003` (`update_emi_payment`, `reverse_emi_payment`) | `update_emi_payment` updates both `transactions` and `emi_installments` together; `reverse_emi_payment` locks the plan `FOR UPDATE`, deletes both records atomically, and restores `'active'` status if incomplete. |
| **9** | **Fix Installment Numbering After Deletion** | `20261202000001` + `20261202000003` | Implemented a permanent monotonic protected counter `emi_plans.next_installment_number` incremented inside `record_emi_payment` under `FOR UPDATE`, ensuring reversing first, middle, or latest installments never reuses or collides installment numbers. |
| **10** | **Enforce Valid Installment Keys & Block Duplicates** | `20261202000001` + `20261202000003` | Strict regex `CHECK (key ~ '^([0-9]{4}-(0[1-9]|1[0-2])|inst-[1-9][0-9]*)$')` plus `UNIQUE (emi_plan_id, installment_key)` on both `transactions` and `emi_installments`. |
| **11** | **Make Payment Recording & Legacy Migration Retry-Safe** | `20261202000001` + `20261202000003` | Added `idempotency_key` + `idempotency_hash` (SHA-256 payload digest) on `emi_plans` and `transactions`, plus `profiles.last_legacy_import_key` / `last_legacy_import_hash` — identical key+payload replays safely while mismatched payloads reject with `23505`. |
| **12** | **Require Valid Transaction Reference on Paid Installments** | `20261202000001_initial_schema.sql` | `emi_installments.transaction_id` is `UUID NOT NULL UNIQUE` with `ON DELETE RESTRICT` so no installment can exist without a linked transaction. |
| **13** | **Guarantee Installment & Transaction Exact Sync** | `20261202000001_initial_schema.sql` | Added `UNIQUE (id, user_id, emi_plan_id, emi_installment_key, amount_paise, transaction_date)` on `transactions` and a `DEFERRABLE INITIALLY DEFERRED` composite FK (`fk_emi_installments_tx_consistency`) from `emi_installments` validating `user_id`, `emi_plan_id`, `installment_key`, `amount_paise`, and `paid_date` match at commit. |
| **14** | **Secure All `SECURITY DEFINER` Functions** | `20261202000003` + `20261202000004` | Every function sets `SET search_path = public, pg_temp` (or `public, auth, pg_temp`), checks `auth.uid() IS NOT NULL`, locks rows `FOR UPDATE`, restores `app.emi_rpc_context` on return/exception, and revokes execution from `PUBLIC` and `anon`. |
| **15** | **Prevent Unauthorized Seeding / Admin Function Calls** | `20261202000003_database_functions.sql` | `seed_default_categories_internal(UUID)` and `handle_new_user()` are revoked from `PUBLIC, anon, authenticated`. Only self-scoped `initialize_user_profile()` and `restore_default_categories()` (using `auth.uid()` directly) are granted to `authenticated`. |
| **16** | **Fix Nullable CHECK Constraint Loopholes** | `20261202000001_initial_schema.sql` | Disallowed whitespace-only notes (`char_length(trim(note)) > 0`), enforced strict `expense_group` vs `type` (`income` MUST have `NULL`, `expense` MUST have `'fixed'|'variable'`), enforced strict `chk_transactions_emi_pair`, and non-null `amount_paise > 0`. |
| **17** | **Backfill Pre-Existing Supabase Auth Users** | `20261202000003_database_functions.sql` | Migration includes an idempotent `DO $$ ... END $$` backfill seeding `profiles`, `user_settings`, and default `categories` for existing `auth.users` rows, plus `initialize_user_profile()` as runtime safety net. |
| **18** | **Safe Category Archiving** | `20261202000001` + `20261202000003` (`guard_category_mutations`) | Added `is_archived BOOLEAN DEFAULT false`; categories referenced by historical rows cannot be hard-deleted (`ON DELETE RESTRICT` + trigger) and should be archived instead. |
| **19** | **Distinguish Outstanding Principal vs. Remaining Scheduled Payments** | `20261202000004` (`get_financial_report`) | Computes `outstanding_principal_paise` ONLY when `total_loan_paise IS NOT NULL AND interest_rate_bps = 0` (returns `NULL` for interest-bearing or unknown-interest loans without principal amortization tracking), and returns `remaining_scheduled_paise` separately. |
| **20** | **Integer Paise Arithmetic Everywhere** | `20261202000001`, `003`, `004` | Every monetary column is `BIGINT` paise (`1 INR = 100 paise`); server aggregations use `SUM(...)::BIGINT` and `ROUND(num::NUMERIC / denom)::BIGINT`. |

---

## 3. Normalized Database Scope & ER Diagram

```mermaid
erDiagram
    AUTH_USERS ||--|| PROFILES : "1:1 (ON DELETE CASCADE)"
    PROFILES ||--|| USER_SETTINGS : "1:1 (ON DELETE CASCADE)"
    PROFILES ||--o{ CATEGORIES : "1:N (ON DELETE CASCADE)"
    PROFILES ||--o{ EMI_PLANS : "1:N (ON DELETE CASCADE)"
    PROFILES ||--o{ TRANSACTIONS : "1:N (ON DELETE CASCADE)"
    PROFILES ||--o{ EMI_INSTALLMENTS : "1:N (ON DELETE CASCADE)"

    CATEGORIES ||--o{ TRANSACTIONS : "composite FK (id, user_id, type)"
    CATEGORIES ||--o{ EMI_PLANS : "composite FK (id, user_id, category_type='expense')"
    EMI_PLANS ||--o{ TRANSACTIONS : "composite FK (id, user_id) RESTRICT"
    EMI_PLANS ||--o{ EMI_INSTALLMENTS : "composite FK (id, user_id) RESTRICT"
    TRANSACTIONS ||--|| EMI_INSTALLMENTS : "1:1 deferred consistency FK"
```

---

## 4. Exact SQL Execution Order

Execute files sequentially inside Supabase SQL Editor (or `supabase db push` / `supabase db reset` in timestamped order):

1. `supabase/migrations/20261202000001_initial_schema.sql` — Extensions, `payment_method_enum`, 6 normalized tables, composite FKs (`fk_transactions_category_owner_type`, `fk_emi_plans_category_owner_type`, `fk_transactions_emi_plan_owner`, `fk_emi_installments_tx_consistency`), unique indexes, `CHECK` constraints, `next_installment_number`, and `idempotency_hash`.
2. `supabase/migrations/20261202000002_security_policies.sql` — `REVOKE`/`GRANT` role locks (zero `anon`/`PUBLIC` privileges, blocking client `emi_installments` writes, column-level `UPDATE` on `profiles` and `emi_plans`), `ENABLE/FORCE ROW LEVEL SECURITY`, qualified permissive policies, and anti-spoofed `RESTRICTIVE` EMI guards.
3. `supabase/migrations/20261202000003_database_functions.sql` — Triggers (`updated_at`, category guard, `emi_plans` guard, `SECURITY INVOKER` EMI transaction guard, `on_auth_user_created`), existing-user backfill, and all 9 transactional `SECURITY DEFINER` RPCs.
4. `supabase/migrations/20261202000004_reporting_functions.sql` — `v_completed_ledger` view (`security_invoker = true`), `get_dashboard_summary`, and `get_financial_report` (separating `outstanding_principal_paise` vs `remaining_scheduled_paise`).
5. **Verification Only (Rolled Back / Disposable Local DB):**
   - `supabase/tests/database_security_tests.sql`
   - `supabase/tests/financial_integrity_tests.sql`
   - `supabase/tests/concurrency_tests.sql`

---

## 5. Local Data (`fintrack_local_data_v2`) One-Time Migration Architecture

### Current Local Payload Structure (`src/repositories/asyncStorageRepository.ts`)

`AsyncStorage` key `fintrack_local_data_v2` contains:
- `user`: `{ id: 'local-user', name, email, currency: 'INR', timezone: 'Asia/Kolkata', initialOpeningBalancePaise }`
- `categories`: `Category[]` (`id` is slug like `'salary'`/`'food'` or `'cat_<uuid>'`)
- `emis`: `EMIItem[]` (`id` is `'emi_<uuid>'`, `payments` is embedded `EMIPaymentRecord[]`)
- `transactions`: `Transaction[]` (`id` is `'tx_<uuid>'`, optional `paymentMethod`, `isInternalTransfer`, `emiId`, `emiInstallmentKey`)
- `budgetsByMonth`, `savingsGoals`, `savingsTransfers`: **Ignored during SQL import** (remain preserved locally in archive/backup JSON).

### Safe Client-to-Supabase Migration Flow

1. **Detection:** On first authenticated Supabase session load, check if `fintrack_local_data_v2` exists in `AsyncStorage` with `transactions.length > 0 || emis.length > 0 || initialOpeningBalancePaise !== 0` and has not yet been marked migrated (`fintrack_cloud_migrated_<supabaseUserId>`).
2. **User Confirmation:** Present a clear BottomSheet summarizing local counts (`X transactions`, `Y EMI schedules`, `Opening Balance ₹...`) with **"Migrate to Cloud"** or **"Skip for Now"**.
3. **Client Normalization & Pre-Totals:** Before calling the RPC, compute expected local verification totals:
   - `expectedIncomePaise` = sum of completed non-transfer income transactions
   - `expectedExpensesPaise` = sum of completed non-transfer expense transactions
   - Stable `idempotencyKey = 'legacy_v2_' + user.id` (prevents duplicate imports if the user taps retry after a network blip).
4. **Server Import (`import_legacy_financial_data`):**
   - Maps legacy category slugs/custom IDs -> PostgreSQL `categories.id` UUIDs (preserving custom categories & un-archiving defaults).
   - Inserts `emi_plans`, then `transactions`, then reconciles `emi_installments` 1:1 with imported EMI transactions (`ON CONFLICT DO NOTHING` prevents duplicates).
5. **Post-Import Verification & Backup Retention:**
   - Compare RPC response `{ imported_income_paise, imported_expenses_paise, transactions_imported }` against local pre-totals.
   - Copy raw JSON to `fintrack_local_data_v2_backup` (`AsyncStorage`) and set `fintrack_cloud_migrated_<userId> = 'verified'` **only after** verification passes. Never delete the local backup automatically without user consent or verified sync.

---

## 6. Frontend Repository Refactoring Scope *(After Approval)*

Retain `AuthContext`, `FinanceContext`, and `IDataRepositorySet` (`src/repositories/interfaces.ts`):

1. **`src/repositories/supabaseRepository.ts`:**
   - Replace `SupabaseTransactionRepository` to use `transaction_date`, `payment_method`, `is_internal_transfer`, `status`, `emi_plan_id`, `emi_installment_key`, and forward EMI edits/deletes to `update_emi_payment` / `reverse_emi_payment` RPCs.
   - Replace `SupabaseBudgetRepository` category wipe-and-reinsert with granular `categories` operations (`insert`, `update`, `archive`, `restore_default_categories` RPC) — remove/skip budget/savings calls while deferred.
   - Replace `SupabaseEMIRepository` to query `emi_plans` joined with `emi_installments`, call `create_emi_and_record_first_payment`, `record_emi_payment`, and `archive_emi_plan` RPCs.
   - Sync `user_settings` (`theme_mode`, `hide_balances`) with `ThemeContext` / `FinanceContext`.
2. **`src/contexts/AuthContext.tsx` & `app/login.tsx`:**
   - Subscribe to `supabase.auth.onAuthStateChange`.
   - Enforce password `>= 8` characters; keep `app/login.tsx` sign-in only (no public registration); replace static Forgot Password text with `resetPasswordForEmail` + `fintrack://auth/reset-password` handling via `updateUser`.
   - Update `rememberMe` behavior cleanly (do not ignore `rememberMe: false`).
3. **UI Visibility Cleanup:**
   - Hide the `/savings` link in `app/(tabs)/profile.tsx` (`MODULE_LINKS`) while keeping `app/savings.tsx` and `app/(tabs)/budget.tsx` intact in the repository.

---

## 7. Remaining Risks & Mitigations

| Risk | Mitigation |
|---|---|
| **Pre-existing non-UUID local IDs vs. PostgreSQL UUIDs** | Handled in `import_legacy_financial_data` via in-RPC slug/id mapping tables; new cloud writes let PostgreSQL `DEFAULT gen_random_uuid()` generate PKs. |
| **Account Deletion (`auth.users`)** | Client cannot delete `auth.users` directly using `anon` key. If user-initiated account deletion is required, deploy a tiny verified Edge Function (`delete-account`) using `service_role` server-side or handle via admin support. |
| **Offline Writes in Supabase Mode** | Retaining React Context without offline queue means failed mutations show a clear Toast error without updating state silently; if offline entry while commuting is critical later, an AsyncStorage outbox queue can wrap `IDataRepositorySet`. |
| **Legacy Browser Import Format (`Settings -> Import JSON`)** | Route `importFinanceBackup` in Supabase mode directly to `import_legacy_financial_data` RPC with a unique hash key derived from the JSON payload so manual backup restores remain safe and idempotent. |

---

*Awaiting your final approval to apply migrations in Supabase and implement the refactored TypeScript repository layer.*
