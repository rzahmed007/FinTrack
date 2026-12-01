# FinTrack — Supabase Backend Setup & Migration Guide

Follow these steps in order after reviewing and approving `FINTRACK_BACKEND_FINAL_PLAN.md`.

---

## 1. Create & Configure Your Supabase Project

1. Sign in to [Supabase Dashboard](https://supabase.com/dashboard) and create a new project (choose **Mumbai `ap-south-1`** for lowest latency in India).
2. Save your database password securely.
3. Navigate to **Project Settings → API** and record ONLY the public client values:
   - **Project URL** -> `EXPO_PUBLIC_SUPABASE_URL`
   - **anon / public key** -> `EXPO_PUBLIC_SUPABASE_ANON_KEY`
   - **NEVER** put `service_role` or database passwords inside `.env` used by Expo or any mobile source file.

---

## 2. Configure Authentication (Admin-Provisioned Single/Private Accounts)

1. Go to **Authentication → Providers → Email**:
   - **Enable Email provider:** `ON`
   - **Confirm email:** `ON` (recommended)
   - **Minimum password length** (under **Authentication → Policies / Email**): set to **`8`** characters.
2. Disable Public Registration:
   - Go to **Authentication → Sign In / Up (User Signups)**: turn **Allow new users to sign up** to **`OFF`**.
   - Create accounts explicitly via **Authentication → Users → Add user → Create new user** (check **Auto Confirm User** when provisioning directly).
3. Configure Mobile Deep Linking for Password Reset:
   - Go to **Authentication → URL Configuration**:
     - **Site URL:** `fintrack://auth/callback`
     - **Additional Redirect URLs:** add:
       - `fintrack://auth/callback`
       - `fintrack://auth/reset-password`

---

## 3. Apply SQL Migrations in Exact Order

Run each SQL file **strictly in order** via **Supabase Dashboard → SQL Editor** (or via `supabase link` + `supabase db push`):

| Step | File Path | Purpose |
|---|---|---|
| **1** | `supabase/migrations/20261202000001_initial_schema.sql` | Creates `payment_method_enum`, 6 normalized tables (`profiles`, `user_settings`, `categories`, `emi_plans`, `transactions`, `emi_installments`), composite ownership/type FKs, permanent `next_installment_number` counter, `CHECK` constraints, and indexes. |
| **2** | `supabase/migrations/20261202000002_security_policies.sql` | Enforces column-level least-privilege grants, revokes unsafe writes (locks `emi_installments` to `SELECT` only and `emi_plans` creation to RPCs), enables & forces RLS on all 6 tables, and creates anti-spoofing `RESTRICTIVE` EMI guards. |
| **3** | `supabase/migrations/20261202000003_database_functions.sql` | Installs `updated_at` & integrity guard triggers, `handle_new_user` trigger + existing-user backfill, internal default category seeder, atomic EMI RPCs, payload-hash verified legacy migration RPC, and data reset RPC. |
| **4** | `supabase/migrations/20261202000004_reporting_functions.sql` | Creates `v_completed_ledger` security-invoker view plus `get_dashboard_summary` and `get_financial_report` RPCs. |

---

## 4. Run Verification Tests (Disposable Local DB / Non-Destructive Rollback)

Run against a disposable local Supabase database (`supabase start && supabase db reset`) OR inside SQL Editor (all assertions in `database_security_tests.sql` and `financial_integrity_tests.sql` wrap inside `BEGIN; SET CONSTRAINTS ALL IMMEDIATE; ... ROLLBACK;`):

1. Run `supabase/tests/database_security_tests.sql`
   - Confirms `ALL SECURITY, CATALOG, RLS ZERO-ROW & ANTI-SPOOFING TESTS PASSED.`
2. Run `supabase/tests/financial_integrity_tests.sql`
   - Confirms `ALL FINANCIAL INTEGRITY, REPORTING & LEGACY MIGRATION TESTS PASSED.`
3. Run `supabase/tests/concurrency_tests.sql` (Section 1 via `dblink` or Section 2 via parallel `psql` subshells against local `supabase start` DB)
   - Confirms parallel duplicate key race rejects cleanly (`23505`) while parallel distinct months serialize with monotonic installment numbers.

---

## 5. Configure Local Environment Variables (Frontend Integration Phase)

Create `.env.local` in your project root (already ignored by `.gitignore` — verify before committing):

```bash
EXPO_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
```

Then restart Metro with cache cleared:

```bash
npx expo start -c
```

---

## 6. Post-Setup Checklist

- [ ] `Allow new users to sign up` disabled in Supabase Auth
- [ ] Admin test account created in **Authentication → Users**
- [ ] Verify backfill created rows in `public.profiles`, `public.user_settings`, and 17 rows in `public.categories` for the created user
- [ ] Redirect URLs (`fintrack://auth/reset-password`) added in Auth settings
- [ ] Migrations `20261202000001` through `20261202000004` executed cleanly with zero errors
- [ ] All 3 `supabase/tests/*.sql` suites (`database_security_tests.sql`, `financial_integrity_tests.sql`, `concurrency_tests.sql`) pass on a disposable local Supabase database
- [ ] Frontend repository refactoring approved before connecting `EXPO_PUBLIC_SUPABASE_*`
