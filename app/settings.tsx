import { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Share,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import {
  Check,
  Database,
  Download,
  FileUp,
  Shield,
  Trash2,
  Upload,
} from 'lucide-react-native';
import { MobileHeader } from '@/components/layout/MobileHeader';
import { Badge } from '@/components/ui/Badge';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';
import { ConfirmationDialog } from '@/components/ui/ConfirmationDialog';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { Input } from '@/components/ui/Input';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { useAuth } from '@/contexts/AuthContext';
import {
  type LocalMigrationPreview,
  useFinance,
} from '@/contexts/FinanceContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useToast } from '@/contexts/ToastContext';
import { isSupabaseConfigured } from '@/lib/supabase';
import { FONTS } from '@/lib/theme';
import { formatRupeeInputValue, rupeesToPaise } from '@/utils/currency';

export default function SettingsScreen() {
  // const router = useRouter();
  const { user, updateProfile, signOut } = useAuth();
  const {
    clearAllData,
    exportBackupJson,
    importBackupJson,
    getLocalMigrationPreview,
    migrateLocalDataToCloud,
  } = useFinance();
  const { colors } = useTheme();
  const router = useRouter();
  const { showToast } = useToast();
  const isCloud = isSupabaseConfigured();

  const [name, setName] = useState(user?.name ?? '');
  const [openingBalance, setOpeningBalance] = useState(
    formatRupeeInputValue(user?.initialOpeningBalancePaise ?? 0),
  );
  const [savingProfile, setSavingProfile] = useState(false);
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [isClearing, setIsClearing] = useState(false);

  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [isImporting, setIsImporting] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [migrationPreview, setMigrationPreview] =
    useState<LocalMigrationPreview | null>(null);
  const [migrateConfirmOpen, setMigrateConfirmOpen] = useState(false);
  const [isMigrating, setIsMigrating] = useState(false);

  useEffect(() => {
    if (!isCloud) return;
    getLocalMigrationPreview()
      .then((preview) => setMigrationPreview(preview))
      .catch(() => {});
  }, [isCloud, getLocalMigrationPreview]);

  const handleSaveProfile = async () => {
    setSavingProfile(true);
    try {
      await updateProfile({
        name: name.trim() || 'FinTrack User',
        initialOpeningBalancePaise: rupeesToPaise(openingBalance),
      });
      showToast({
        variant: 'success',
        title: 'Settings saved',
        description: 'Profile and opening balance updated.',
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Save failed',
        description:
          err instanceof Error ? err.message : 'Unable to save settings.',
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleMigrateLocalToCloud = async () => {
    setIsMigrating(true);
    try {
      await migrateLocalDataToCloud(false);
      setMigrateConfirmOpen(false);
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Migration failed',
        description:
          err instanceof Error ? err.message : 'Unable to migrate local data.',
      });
    } finally {
      setIsMigrating(false);
    }
  };

  const handleClearData = async () => {
    setIsClearing(true);
    try {
      await clearAllData();
      setOpeningBalance('');
      setClearConfirmOpen(false);
    } finally {
      setIsClearing(false);
    }
  };

  const handleExportBackup = async () => {
    setIsExporting(true);
    try {
      const json = await exportBackupJson();
      const file = new File(Paths.cache, 'fintrack-backup-v2.json');
      file.create({ overwrite: true });
      await file.write(json);

      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(file.uri, {
          mimeType: 'application/json',
          dialogTitle: 'Export FinTrack Backup JSON',
        });
      } else {
        await Share.share({
          title: 'fintrack-backup-v2.json',
          message: json,
        });
      }
      showToast({
        variant: 'success',
        title: 'Backup JSON exported',
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Export failed',
        description: err instanceof Error ? err.message : 'Unable to export.',
      });
    } finally {
      setIsExporting(false);
    }
  };

  const handlePickBackupFile = async () => {
    try {
      const result = await File.pickFileAsync({
        mimeTypes: ['application/json', 'text/plain'],
        multipleFiles: false,
      });
      if (!result.canceled && result.result) {
        const content = await result.result.text();
        setImportText(content);
      }
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Could not open file picker',
        description:
          err instanceof Error ? err.message : 'Paste the JSON below instead.',
      });
    }
  };

  const handleImportSubmit = async () => {
    if (!importText.trim()) {
      showToast({
        variant: 'error',
        title: 'Paste backup JSON or pick a file first',
      });
      return;
    }
    setIsImporting(true);
    try {
      await importBackupJson(importText.trim());
      setImportText('');
      setImportOpen(false);
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Import failed',
        description:
          err instanceof Error ? err.message : 'Invalid FinTrack JSON.',
      });
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={{ flex: 1, backgroundColor: colors.background }}
    >
      <MobileHeader
        title="Settings"
        subtitle="Preferences & Backup"
        showBack
        showMonthSelector={false}
      />

      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 16,
          paddingBottom: 48,
          gap: 16,
        }}
      >
        {/* Account & Opening Balance */}
        <View
          style={{
            borderRadius: 24,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.card,
            padding: 18,
            gap: 14,
          }}
        >
          <View>
            <Text style={{ fontFamily: FONTS.bold, fontSize: 16, color: colors.text }}>
              Account & Opening Balance
            </Text>
            <Text style={{ fontFamily: FONTS.regular, fontSize: 12, color: colors.textSecondary }}>
              Timezone: Asia/Kolkata • Currency: INR (en-IN)
            </Text>
          </View>

          <Input
            label="Display Name"
            value={name}
            onChangeText={setName}
          />
          <CurrencyInput
            label="Initial Opening Balance"
            value={openingBalance}
            onChange={setOpeningBalance}
          />

          <Button
            onPress={() => void handleSaveProfile()}
            isLoading={savingProfile}
            leftIcon={<Check size={16} color={colors.primaryForeground} />}
            fullWidth
          >
            Save Preferences
          </Button>
          {/* <Button
            variant="outline"
            size="sm"
            onPress={() => router.push('/(tabs)/budget')}
            fullWidth
          >
            Edit Monthly Salary & Fixed Plan
          </Button> */}
        </View>

        {/* Categories */}
        <View
          style={{
            borderRadius: 24,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.card,
            padding: 18,
            gap: 12,
          }}
        >
          <View style={{ gap: 2 }}>
            <Text style={{ fontFamily: FONTS.bold, fontSize: 16, color: colors.text }}>
              Categories
            </Text>
            <Text style={{ fontFamily: FONTS.medium, fontSize: 13, color: colors.textSecondary }}>
              Add, edit, or organize your income and expense categories.
            </Text>
          </View>
          <Button
            variant="secondary"
            onPress={() => router.push('/categories')}
            fullWidth
          >
            Manage Categories
          </Button>
        </View>

        {/* Monochrome Theme */}
        <View
          style={{
            borderRadius: 24,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.card,
            padding: 18,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: FONTS.bold, fontSize: 15, color: colors.text }}>
              Monochrome Theme
            </Text>
            <Text style={{ fontFamily: FONTS.regular, fontSize: 12, color: colors.textSecondary }}>
              Crisp Light (#FFFFFF) or Deep Dark (#0A0A0A)
            </Text>
          </View>
          <ThemeToggle showLabel />
        </View>

        {/* Storage & Backup Migration */}
        <View
          style={{
            borderRadius: 24,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.card,
            padding: 18,
            gap: 14,
          }}
        >
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'flex-start',
              justifyContent: 'space-between',
              gap: 10,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10, flex: 1 }}>
              <View
                style={{
                  height: 38,
                  width: 38,
                  borderRadius: 9999,
                  borderWidth: 1,
                  borderColor: colors.border,
                  backgroundColor: colors.surface,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Database size={16} color={colors.text} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: FONTS.bold, fontSize: 15, color: colors.text }}>
                  Storage & Data Migration
                </Text>
                <Text style={{ fontFamily: FONTS.regular, fontSize: 12, color: colors.textSecondary, lineHeight: 18 }}>
                  {isSupabaseConfigured()
                    ? 'Connected to Supabase with SecureStore session persistence.'
                    : 'Local records in AsyncStorage, sessions in SecureStore. Export or import JSON from browser LocalStorage.'}
                </Text>
              </View>
            </View>
            <Badge variant="outline">
              {isSupabaseConfigured() ? 'Supabase' : 'Local'}
            </Badge>
          </View>

          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button
              variant="outline"
              size="sm"
              isLoading={isExporting}
              onPress={() => void handleExportBackup()}
              leftIcon={<Download size={14} color={colors.text} />}
              style={{ flex: 1 }}
            >
              Export JSON
            </Button>
            <Button
              variant="outline"
              size="sm"
              onPress={() => setImportOpen(true)}
              leftIcon={<Upload size={14} color={colors.text} />}
              style={{ flex: 1 }}
            >
              Import JSON
            </Button>
          </View>

          <View
            style={{
              borderTopWidth: 1,
              borderTopColor: colors.border,
              paddingTop: 14,
              gap: 10,
            }}
          >
            {isCloud && migrationPreview?.hasData && (
              <Button
                variant="primary"
                onPress={() => setMigrateConfirmOpen(true)}
                leftIcon={<Upload size={15} color={colors.primaryForeground} />}
                fullWidth
              >
                {`Migrate Device Data (${migrationPreview.transactionsCount} tx, ${migrationPreview.emisCount} EMIs)`}
              </Button>
            )}
            <Button
              variant="outline"
              onPress={() => setClearConfirmOpen(true)}
              leftIcon={<Trash2 size={15} color={colors.text} />}
              fullWidth
            >
              {isCloud ? 'Reset Cloud Financial Data' : 'Clear All Local Data'}
            </Button>
            <Button
              variant="danger"
              onPress={() => void signOut()}
              leftIcon={<Shield size={15} color={colors.text} />}
              fullWidth
            >
              Sign Out
            </Button>
          </View>
        </View>
      </ScrollView>

      {/* Import Backup / Browser LocalStorage JSON Sheet */}
      <BottomSheet
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Import FinTrack Backup"
        description="Pick a JSON file or paste exported JSON from browser localStorage (fintrack_local_data_v2)."
      >
        <View style={{ gap: 14 }}>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button
              variant="outline"
              size="sm"
              onPress={() => void handlePickBackupFile()}
              leftIcon={<FileUp size={14} color={colors.text} />}
              style={{ flex: 1 }}
            >
              Pick JSON File
            </Button>
            <Button
              variant="outline"
              size="sm"
              onPress={async () => {
                const text = await Clipboard.getStringAsync();
                if (text) setImportText(text);
              }}
              style={{ flex: 1 }}
            >
              Paste Clipboard
            </Button>
          </View>

          <Input
            label="Backup JSON"
            multiline
            placeholder='{"transactions":[...],"categories":[...]}'
            value={importText}
            onChangeText={setImportText}
          />

          <Button
            onPress={() => void handleImportSubmit()}
            isLoading={isImporting}
            fullWidth
          >
            Restore Data Safely
          </Button>
          <Button
            variant="outline"
            onPress={() => setImportOpen(false)}
            fullWidth
          >
            Cancel
          </Button>
        </View>
      </BottomSheet>

      <ConfirmationDialog
        open={migrateConfirmOpen}
        onClose={() => setMigrateConfirmOpen(false)}
        onConfirm={handleMigrateLocalToCloud}
        isLoading={isMigrating}
        title="Migrate Device Data to Supabase Cloud?"
        description={`Imports ${migrationPreview?.transactionsCount ?? 0} transactions and ${migrationPreview?.emisCount ?? 0} EMIs from this device into your cloud account without deleting your local backup or overwriting existing cloud records.`}
        confirmLabel="Migrate Safely"
      />

      <ConfirmationDialog
        open={clearConfirmOpen}
        onClose={() => setClearConfirmOpen(false)}
        onConfirm={handleClearData}
        isLoading={isClearing}
        title={isCloud ? 'Reset Cloud Financial Data?' : 'Clear All Local Data?'}
        description={
          isCloud
            ? 'This will permanently delete all transactions and EMI schedules from your Supabase Cloud account and reseed the 17 default categories.'
            : 'This will permanently clear all transactions, budget settings, EMI schedules, and savings goals from your device so you can start fresh.'
        }
        confirmLabel="Clear Everything"
      />
    </KeyboardAvoidingView>
  );
}
