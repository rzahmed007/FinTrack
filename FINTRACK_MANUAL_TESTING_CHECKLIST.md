# FinTrack — Manual End-to-End Testing Checklist

Run these checks against your live Supabase Cloud project before approving the final Android APK build.

## 1. Environment & Authentication
- [ ] `.env` contains real `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` (no `service_role` key).
- [ ] App opens to Login screen when signed out; public signup is not shown.
- [ ] Invalid email/password displays an explicit error toast.
- [ ] Valid login succeeds, loads Dashboard, and persists across closing & reopening the app (`Remember me` checked).
- [ ] Unchecking `Remember me` clears session on next cold start.
- [ ] `Forgot password?` sends reset email and `fintrack://auth/reset-password` opens the **Set New Password** sheet.

## 2. Dashboard, Income & Expenses
- [ ] Dashboard shows real `Available Balance`, `Net Cash Flow`, `Income (mo)`, `Expense (mo)`, `From Parents`, and `Recent Transactions`.
- [ ] Adding an Income (`Salary`, `Extra from Parents`, `Freelance`) updates `public.transactions` and refreshes Dashboard totals.
- [ ] Adding an Expense with `UPI`, `Cash`, `Debit Card`, `Credit Card`, or `Bank Transfer` updates Supabase immediately.
- [ ] Adding a `Pending` expense shows the `Pending` badge in Activity without inflating Dashboard/Report totals.
- [ ] Editing or deleting a transaction updates Supabase and refreshes Dashboard + Reports.

## 3. Categories & Activity
- [ ] Creating a custom category succeeds and assigns a real UUID in `public.categories`.
- [ ] Editing a category name/icon updates Supabase.
- [ ] Deleting an unused category removes it; deleting a category with historical transactions archives it safely without breaking history.
- [ ] `Restore Defaults` calls `restore_default_categories` cleanly.
- [ ] Activity search, date range, category, type, payment method filters, and `Load More` pagination work smoothly.

## 4. EMI Management
- [ ] Creating a new EMI records both `emi_plans` and the first `emi_installments` + expense transaction atomically.
- [ ] Attempting to pay the same EMI month twice is rejected cleanly (`23505`).
- [ ] Editing an EMI-linked transaction updates both `transactions` and `emi_installments`.
- [ ] Deleting/archiving an EMI schedule hides it from active EMIs while preserving past expense transactions.

## 5. Reports, Settings & Backup
- [ ] Reports screen (`This Week`, `This Month`, `Last Month`, `This Year`, `Custom Range`) matches Dashboard totals with zero EMI double-counting.
- [ ] PDF, Excel (`.xls`), and CSV exports generate and share cleanly.
- [ ] Updating Display Name and Initial Opening Balance in Settings persists in `public.profiles`.
- [ ] Theme toggle & Hide Balances persist across restarts (`public.user_settings`).
- [ ] If device local records exist, **Migrate Device Data** imports them once into Supabase Cloud without overwriting cloud records.

## 6. APK Release Gate
- [ ] All checks above passed → Approve `eas build -p android --profile preview`.
