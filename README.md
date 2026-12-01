# FinTrack Mobile

**Track. Manage. Save.** — A private, single-user personal finance management mobile application built with **React Native**, **Expo**, **TypeScript**, **Expo Router**, and **NativeWind**.

FinTrack preserves a strict black-and-white monochrome visual identity with **Manrope** typography, integer-paise monetary precision, **INR (`en-IN`)** formatting, and **`Asia/Kolkata`** date boundaries across Android and iOS.

---

## Architecture & Stack

- **Framework**: React Native + Expo (SDK 58, mobile-only iOS & Android)
- **Navigation**: Expo Router (Fixed bottom tabs + Native stack routes)
- **Styling & Motion**: NativeWind, Tailwind CSS, React Native Reanimated, React Native Gesture Handler
- **Typography & Icons**: Manrope (`@expo-google-fonts/manrope`), `lucide-react-native`
- **Forms & Validation**: React Hook Form + Zod
- **Charts**: `react-native-gifted-charts` + `react-native-svg` (monochrome palette)
- **Storage & Auth**:
  - Offline / Local Mode: `@react-native-async-storage/async-storage` (ledger data) + `expo-secure-store` (auth session)
  - Optional Backend: `@supabase/supabase-js` with chunked `ExpoSecureStoreAdapter`
- **Native Capabilities**: `expo-haptics`, `expo-file-system`, `expo-sharing`, `expo-clipboard`, `@react-native-community/datetimepicker`

---

## Modules Included

- **Login** (`app/login.tsx`): Email/password authentication with Remember Me and SecureStore session persistence.
- **Dashboard** (`app/(tabs)/index.tsx`): Available balance hero card, hide/reveal amounts, overspending alert banner, KPI cards, daily spending trend chart, category breakdown donut chart, fixed commitments tracker, and recent transactions.
- **Activity / Transactions** (`app/(tabs)/activity.tsx`): Unified ledger grouped by date with search, month/all scope, type/category/date-range filters, swipe-to-edit/delete actions, and confirmation dialogs.
- **Quick Entry** (`src/components/forms/QuickTransactionSheet.tsx`): Elevated circular `+` center tab button opening a bottom-sheet transaction form with numeric keypad, quick category pills, and Today shortcut.
- **Monthly Budget** (`app/(tabs)/budget.tsx`): Planned salary minus fixed commitments = planned personal budget, daily safe spending allowance, category-wise utilization bars, and budget plan editor sheet.
- **Profile & All Modules** (`app/(tabs)/profile.tsx`): Identity summary, theme switcher, sign out, and one-tap directory to all modules.
- **Income** (`app/income.tsx`): Salary vs Extra from Parents (visually separated) vs Freelance & other income.
- **Expenses** (`app/expenses.tsx`): Today/Week/Month totals, All/Fixed/Personal segmented switcher, and Quick Daily Entry shortcuts.
- **EMI Management** (`app/emi.tsx`): Active EMIs, duplicate-safe installment payment recording, configurable tenure/loan amount, and payment history.
- **Savings** (`app/savings.tsx`): Goal reserves with progress bars, deposit/withdrawal bottom sheet (isolated from expense reports), and transfer log.
- **Reports** (`app/reports.tsx`): Daily, weekly, monthly, yearly, and custom date-range analytics with monochrome bar/donut/area charts and native CSV export.
- **Categories** (`app/categories.tsx`): Search, filter, single/multi-row builder, quick bulk paste, icon picker, and restore defaults.
- **Settings & Migration** (`app/settings.tsx`): Display name, initial opening balance, light/dark theme switching, JSON export/import backup, and data reset.

---

## Migrating Data from the Legacy Web App

Before uninstalling or leaving the web version, you can migrate existing browser records safely:

1. In your desktop browser DevTools Console on the legacy FinTrack web app, run:
   ```js
   copy(localStorage.getItem('fintrack_local_data_v2'))
   ```
2. Open **FinTrack Mobile → Profile → Settings & Backup → Import JSON**.
3. Paste the JSON (or pick a saved `.json` file) and tap **Restore Data Safely**.

*(The legacy web implementation remains recoverable in Git history prior to the mobile migration commit.)*

---

## Local Development

```bash
# Install dependencies
npm install

# Run financial calculation tests
npm test

# Run TypeScript check
npm run typecheck

# Run Expo Doctor
npm run doctor

# Start Metro bundler
npx expo start
```

Press `i` to open in iOS Simulator (macOS + Xcode) or `a` to open in Android Emulator, or scan the QR code in Expo Go.

---

## Optional Supabase Configuration

To connect your existing Supabase project, set public environment variables (never expose service-role keys):

```bash
EXPO_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
```

When configured, FinTrack automatically switches from AsyncStorage local mode to Supabase repositories while persisting JWT sessions in `expo-secure-store`.

---

## EAS Build & Android APK Instructions

This project includes [`eas.json`](eas.json) with `development`, `preview` (Android `.apk`), and `production` (Android `.aab` / iOS `.ipa`) profiles.

### 1. Authenticate & Configure EAS

```bash
npm install -g eas-cli
eas login
eas build:configure
```

### 2. Build an Installable Android APK (`preview` profile)

```bash
eas build --platform android --profile preview
```

Once finished, EAS provides a download link and QR code for the signed `.apk` that you can install directly on any Android device.

### 3. Build for iOS / Production Stores

```bash
# iOS simulator or ad-hoc preview
eas build --platform ios --profile preview

# Production builds (App Store / Google Play)
eas build --platform android --profile production
eas build --platform ios --profile production
```
