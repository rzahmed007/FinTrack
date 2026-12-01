# FinTrack — Final Backend Validation Report

**Date:** 2026-12-02  
**Status:** Ready for Disposable Local DB Test → **Pending Live PostgreSQL Run Approval for Production**  
**Scope:** Validation and correction of Supabase SQL migrations (`20261202000001`–`20261202000004`), SQL test suites, multi-session concurrency harness, `FINTRACK_BACKEND_FINAL_PLAN.md`, and `SUPABASE_SETUP_GUIDE.md`. Zero frontend files (`app/`, `src/`), `package.json`, or `.env` files were modified, and no commands were executed against production Supabase.

---

## 1. Summary of Validation Corrections Implemented

| # | Area | Correction Applied | Target Files |
|---|---|---|---|
| 1 | **Zero-Row RLS Update/Delete Tests** | Replaced exception-only expectations on cross-user RLS `UPDATE`/`DELETE` attempts with explicit checks asserting `GET DIAGNOSTICS v_affected = ROW_COUNT` equals `0` and verifying protected user rows remain completely unchanged. | `supabase/tests/database_security_tests.sql` |
| 2 | **Specific SQLSTATE & Domain-Error Assertions** | Eliminated broad `WHEN OTHERS` handlers across both PL/pgSQL test suites (`WHEN OTHERS`: none found). Negative tests use valid fixtures and assert specific SQLSTATE codes (`42501`, `23503`, `23505`, `P0001`). | `supabase/tests/database_security_tests.sql`, `supabase/tests/financial_integrity_tests.sql` |
| 3 | **Immediate Constraint Verification & Asserts** | Enabled `plpgsql.check_asserts` in test blocks and executed `SET CONSTRAINTS ALL IMMEDIATE;` prior to success `RAISE NOTICE` output and transaction `ROLLBACK;` so deferred constraints (`fk_emi_installments_tx_consistency`) are forced before pass reporting. | `supabase/tests/database_security_tests.sql`, `supabase/tests/financial_integrity_tests.sql` |
| 4 | **Permanent Monotonic EMI Installment Numbering** | Added protected monotonic counter `emi_plans.next_installment_number`, blocked client modification via column-level grants and `guard_emi_plan_mutations`, and verified reversing the first (`#1`), middle (`#2`), and latest (`#3`) installments preserves monotonic numbering (`-> #4`). | `20261202000001_initial_schema.sql`, `20261202000002_security_policies.sql`, `20261202000003_database_functions.sql`, `supabase/tests/financial_integrity_tests.sql` |
| 5 | **Accurate Outstanding Principal vs Scheduled Remaining** | Updated `get_dashboard_summary` and `get_financial_report` so `outstanding_principal_paise` returns `NULL` whenever any active EMI plan is interest-bearing (`interest_rate_bps > 0`) or lacks rate/loan principal metadata, computes `GREATEST(0, total_loan_paise - paid_total_paise)` strictly when `total_loan_paise IS NOT NULL AND interest_rate_bps = 0`, and exposes `remaining_scheduled_paise` separately. | `20261202000004_reporting_functions.sql`, `supabase/tests/financial_integrity_tests.sql` |
| 6 | **Direct Authenticated Mutation Locks** | Revoked `INSERT` on `profiles` and `emi_plans` from `authenticated`, restricted `UPDATE` on `profiles` and `emi_plans` to safe columns only (`display_name`, `initial_opening_balance_paise` on `profiles`, excluding migration metadata like `last_legacy_import_hash`), and revoked `INSERT`/`UPDATE`/`DELETE` on `emi_installments`. | `20261202000002_security_policies.sql`, `supabase/tests/database_security_tests.sql` |
| 7 | **Anti-Spoofing Guard for `app.emi_rpc_context`** | Hardened `RESTRICTIVE` RLS EMI guards (`current_user NOT IN ('authenticated', 'anon') AND current_setting('app.emi_rpc_context', true) = 'true'`) alongside `SECURITY INVOKER` trigger `guard_transaction_emi_mutations` and GUC restoration (`v_prev_ctx`), and added an explicit anti-spoofing test verifying `SET LOCAL app.emi_rpc_context = 'true'` under `authenticated` still fails with `42501`. | `20261202000002_security_policies.sql`, `20261202000003_database_functions.sql`, `supabase/tests/database_security_tests.sql` |
| 8 | **Expanded Legacy Migration Tests** | Tested default + custom categories, existing EMI plans + installment history, linked EMI transactions, pending transactions + internal transfers, invalid payload rollback, identical `idempotency_key` replay, mismatched payload with same `idempotency_key` rejection, duplicate import prevention (`last_legacy_import_hash`), and existing cloud data protection. | `20261202000003_database_functions.sql`, `supabase/tests/financial_integrity_tests.sql` |
| 9 | **Expanded Financial Reporting Tests** | Tested prior-month opening balance carry-forward, available balance, pending & internal transfer exclusions, EMI double-count prevention, empty periods, zero-income EMI burden ratio, custom date ranges, `UPI` payment method filtering, and `remaining_scheduled_paise`. | `20261202000004_reporting_functions.sql`, `supabase/tests/financial_integrity_tests.sql` |
| 10 | **Multi-Session Concurrency Harness** | Created `supabase/tests/concurrency_tests.sql` covering both parallel identical `installment_key` submission (one succeeds, competing session rejects cleanly with `23505`) and parallel distinct-month submission (`FOR UPDATE` serializes `next_installment_number` monotonically without duplicates). | `supabase/tests/concurrency_tests.sql` |
| 11 | **Supabase CLI Ordered Migration Filenames** | Replaced `001_...`–`004_...` with 14-digit timestamped Supabase CLI migration filenames `20261202000001_initial_schema.sql` through `20261202000004_reporting_functions.sql`, and aligned `FINTRACK_BACKEND_FINAL_PLAN.md` and `SUPABASE_SETUP_GUIDE.md`. | `supabase/migrations/*.sql`, `FINTRACK_BACKEND_FINAL_PLAN.md`, `SUPABASE_SETUP_GUIDE.md` |

---

## 2. Verification Results Observed

### Live PostgreSQL Execution — NOT RUN Locally
- **Environment check:** `psql`, `postgres`, `initdb`, `pg_ctl`, `docker`, and `supabase` CLI binaries are **not installed** on this machine (only `/opt/homebrew/bin/brew` is present).
- **Impact:** Live PostgreSQL execution of the 4 migrations, trigger/RLS assertions, `pg_catalog` checks, and multi-session concurrency races **could not run locally** and must be executed against a disposable local Supabase instance before approving production migration.

### Static SQL & Security Audit Checks (Passed)
- Migration filenames verified in timestamped order:
  - `supabase/migrations/20261202000001_initial_schema.sql`
  - `supabase/migrations/20261202000002_security_policies.sql`
  - `supabase/migrations/20261202000003_database_functions.sql`
  - `supabase/migrations/20261202000004_reporting_functions.sql`
- Confirmed zero `WHEN OTHERS` handlers in `supabase/tests/database_security_tests.sql` and `supabase/tests/financial_integrity_tests.sql`.
- Confirmed `SET CONSTRAINTS ALL IMMEDIATE` present in both transactional SQL test suites.
- Confirmed every `SECURITY DEFINER` function in `supabase/migrations/*.sql` defines an explicit `SET search_path` and checks `auth.uid()`.

### Existing Frontend Suite (Untouched & Passing)
- `vitest run`: **2 test files passed, 13 tests passed** (`calculations.test.ts`: 10, `reports.test.ts`: 3).
- `tsc --noEmit`: **0 errors**.
- `eslint .`: **0 errors** (2 pre-existing `react-hooks` `watch()` warnings in `app/login.tsx:66` and `src/components/forms/TransactionForm.tsx:109`).

---

## 3. Commands to Execute on Disposable Local Supabase DB

Install Docker + Supabase CLI (or PostgreSQL client tools), then execute against a clean local stack:

```bash
supabase start
supabase db reset
psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/database_security_tests.sql
psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/financial_integrity_tests.sql
```

For multi-session concurrency verification, run **Section 1** (`dblink`) or **Section 2** (parallel `psql` subshell harness) inside `supabase/tests/concurrency_tests.sql` against the local disposable database URL above, followed by cleanup.

---

## 4. Remaining Technical Risks & Pre-Production Gates

1. **Mandatory Live DB Test Gate:** Although statically audited, PL/pgSQL syntax, constraint deferral behavior, `pg_proc`/`pg_class` assertions, `dblink`/parallel session locking, and `v_completed_ledger` query execution remain unverified against a live PostgreSQL engine until run via `supabase start && supabase db reset`.
2. **Account Self-Deletion Edge Function:** Database migrations intentionally leave out direct `auth.users` deletion from client SQL. If in-app account deletion is required later, deploy a verified `delete-account` Edge Function using `service_role` strictly for `auth.admin.deleteUser(callerUid)`.
3. **Frontend Refactoring Scope Separate:** Frontend files (`src/`, `app/`) still use local storage (`fintrack_local_data_v2`) and have not yet been wired to Supabase RPCs or `get_dashboard_summary` / `get_financial_report`.
