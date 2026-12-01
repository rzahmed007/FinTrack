import { Text, View } from 'react-native';
import { AlertTriangle } from 'lucide-react-native';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';
import { useTheme } from '@/contexts/ThemeContext';
import { FONTS } from '@/lib/theme';

export interface ConfirmationDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  isLoading?: boolean;
}

export function ConfirmationDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  isLoading = false,
}: ConfirmationDialogProps) {
  const { colors } = useTheme();

  return (
    <BottomSheet open={open} onClose={onClose}>
      <View style={{ gap: 20 }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 14 }}>
          <View
            style={{
              height: 42,
              width: 42,
              borderRadius: 9999,
              borderWidth: 1,
              borderColor: colors.border,
              backgroundColor: colors.surface,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <AlertTriangle size={20} color={colors.text} />
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <Text
              style={{
                fontFamily: FONTS.bold,
                fontSize: 17,
                color: colors.text,
              }}
            >
              {title}
            </Text>
            <Text
              style={{
                fontFamily: FONTS.regular,
                fontSize: 13,
                lineHeight: 20,
                color: colors.textSecondary,
              }}
            >
              {description}
            </Text>
          </View>
        </View>

        <View style={{ gap: 10 }}>
          <Button
            variant="primary"
            onPress={() => void onConfirm()}
            isLoading={isLoading}
            fullWidth
          >
            {confirmLabel}
          </Button>
          <Button
            variant="outline"
            onPress={onClose}
            disabled={isLoading}
            fullWidth
          >
            {cancelLabel}
          </Button>
        </View>
      </View>
    </BottomSheet>
  );
}
