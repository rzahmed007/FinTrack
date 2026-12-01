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
| **1** | `supabase/migrations/001_initial_schema.sql` | Creates `payment_method_enum`, 6 normalized tables (`profiles`, `user_settings`, `categories`, `emi_plans`, `transactions`, `emi_installments`), composite ownership/type FKs, `CHECK` constraints, and indexes. |
| **2** | `supabase/migrations/002_security_policies.sql` | Revokes unsafe table privileges (locks `emi_installments` to `SELECT` only for `authenticated`), enables & forces RLS on all 6 tables, creates unambiguous RLS policies and `RESTRICTIVE` EMI transaction guards. |
| **3** | `supabase/migrations/003_database_functions.sql` | Installs `updated_at` & integrity guard triggers, `handle_new_user` trigger + existing-user backfill, internal default category seeder, atomic EMI RPCs, legacy migration RPC, and data reset RPC. |
| **4** | `supabase/migrations/004_reporting_functions.sql` | Creates `v_completed_ledger` security-invoker view plus `get_dashboard_summary` and `get_financial_report` RPCs. |

---

## 4. Run Verification Tests (Non-Destructive Rollback)

Paste and run each test file inside **Supabase Dashboard → SQL Editor** (both files wrap all assertions in `BEGIN; ... ROLLBACK;` so zero test data remains):

1. Run `supabase/tests/database_security_tests.sql`
   - Confirms `ALL 10 SECURITY & RLS TESTS PASSED SUCCESSFULLY.` (cross-user isolation, category type mismatch rejection, direct `emi_installments` write denial, EMI-tx bypass denial, internal seeding protection).
2. Run `supabase/tests/financial_integrity_tests.sql`
   - Confirms `ALL 9 FINANCIAL INTEGRITY & MIGRATION TESTS PASSED SUCCESSFULLY.` (atomic EMI creation, duplicate prevention, monotonic numbering after deletion, transaction-installment sync, paise calculations, archive preservation, retry-safe legacy import).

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
- [ ] Migrations `001` through `004` executed cleanly with zero errors
- [ ] Both `supabase/tests/*.sql` suites pass with `NOTICE` confirmation
- [ ] Frontend repository refactoring approved before connecting `EXPO_PUBLIC_SUPABASE_*`
