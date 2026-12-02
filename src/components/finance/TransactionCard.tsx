import { useRef } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import Animated, {
  type SharedValue,
  useAnimatedStyle,
} from 'react-native-reanimated';
import Swipeable, {
  type SwipeableMethods,
} from 'react-native-gesture-handler/ReanimatedSwipeable';
import { ArrowDownLeft, ArrowUpRight, Pencil, Trash2 } from 'lucide-react-native';
import { Badge } from '@/components/ui/Badge';
import { CategoryIcon } from '@/components/ui/CategoryIcon';
import { useTheme } from '@/contexts/ThemeContext';
import { hapticLight } from '@/lib/haptics';
import { FONTS } from '@/lib/theme';
import type { Category, Transaction } from '@/types/finance';
import { formatINR } from '@/utils/currency';
import { formatDateDisplay } from '@/utils/date';
import { PAYMENT_METHOD_LABELS } from '@/utils/reports';

export interface TransactionCardProps {
  transaction: Transaction;
  category?: Category;
  hideBalances?: boolean;
  showDate?: boolean;
  onEdit?: (tx: Transaction) => void;
  onDelete?: (tx: Transaction) => void;
}

export function TransactionCard({
  transaction,
  category,
  hideBalances = false,
  showDate = false,
  onEdit,
  onDelete,
}: TransactionCardProps) {
  const { colors } = useTheme();
  const swipeRef = useRef<SwipeableMethods>(null);

  const isIncome = transaction.type === 'income';
  const catSlug = category?.slug ?? transaction.categoryId;
  const isParentSupport = catSlug === 'parent_support';
  const isPending = transaction.status === 'pending';
  const isFixedExpense =
    !isIncome && (Boolean(transaction.emiId) || category?.expenseGroup === 'fixed');
  const displayCategoryName =
    category?.name ??
    (transaction.emiId
      ? 'EMI Payment'
      : catSlug === 'ac_emi'
        ? 'AC EMI'
        : transaction.categoryId);

  const cardContent = (
    <TouchableOpacity
      activeOpacity={onEdit ? 0.78 : 1}
      disabled={!onEdit}
      onPress={() => {
        if (onEdit) {
          void hapticLight();
          onEdit(transaction);
        }
      }}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        borderRadius: 20,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.card,
        paddingHorizontal: 16,
        paddingVertical: 14,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 }}>
        <View
          style={{
            height: 40,
            width: 40,
            borderRadius: 9999,
            borderWidth: 1,
            borderColor: isIncome ? colors.primary : colors.border,
            backgroundColor: isIncome ? colors.primary : colors.surface,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <CategoryIcon
            icon={category?.icon}
            size={16}
            color={isIncome ? colors.primaryForeground : colors.text}
          />
        </View>

        <View style={{ flex: 1, gap: 3 }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
            <Text
              numberOfLines={1}
              style={{
                fontFamily: FONTS.bold,
                fontSize: 14,
                color: colors.text,
              }}
            >
              {displayCategoryName}
            </Text>
            {isParentSupport && <Badge variant="outline">Parent Support</Badge>}
            {isFixedExpense && <Badge variant="default">Fixed</Badge>}
            {transaction.emiId && <Badge variant="striped">EMI</Badge>}
            {isPending && <Badge variant="outline">Pending</Badge>}
          </View>

          <Text
            numberOfLines={1}
            style={{
              fontFamily: FONTS.regular,
              fontSize: 12,
              color: colors.textSecondary,
              fontVariant: ['tabular-nums'],
            }}
          >
            {showDate ? `${formatDateDisplay(transaction.date, 'short')} • ` : ''}
            {transaction.paymentMethod
              ? `${PAYMENT_METHOD_LABELS[transaction.paymentMethod]} • `
              : ''}
            {transaction.note || (isIncome ? 'Income entry' : 'Expense entry')}
          </Text>
        </View>
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        {isIncome ? (
          <ArrowDownLeft size={14} color={colors.text} />
        ) : (
          <ArrowUpRight size={14} color={colors.textSecondary} />
        )}
        <Text
          style={{
            fontFamily: FONTS.extrabold,
            fontSize: 15,
            color: colors.text,
            fontVariant: ['tabular-nums'],
          }}
        >
          {formatINR(
            isIncome ? transaction.amountPaise : -transaction.amountPaise,
            { showSign: true, hideValue: hideBalances },
          )}
        </Text>
      </View>
    </TouchableOpacity>
  );

  if (!onEdit && !onDelete) {
    return cardContent;
  }

  return (
    <Swipeable
      ref={swipeRef}
      overshootRight={false}
      containerStyle={{
        borderRadius: 20,
        backgroundColor: colors.card,
      }}
      childrenContainerStyle={{
        borderRadius: 20,
        backgroundColor: colors.card,
      }}
      renderRightActions={(progress) => (
        <SwipeActions
          progress={progress}
          colors={colors}
          onEdit={
            onEdit
              ? () => {
                  swipeRef.current?.close();
                  void hapticLight();
                  onEdit(transaction);
                }
              : undefined
          }
          onDelete={
            onDelete
              ? () => {
                  swipeRef.current?.close();
                  void hapticLight();
                  onDelete(transaction);
                }
              : undefined
          }
        />
      )}
    >
      {cardContent}
    </Swipeable>
  );
}

function SwipeActions({
  progress,
  colors,
  onEdit,
  onDelete,
}: {
  progress: SharedValue<number>;
  colors: ReturnType<typeof useTheme>['colors'];
  onEdit?: () => void;
  onDelete?: () => void;
}) {
  const animatedStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, Math.max(0, progress.value * 1.4)),
  }));

  return (
    <Animated.View
      style={[
        {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          paddingLeft: 8,
          paddingVertical: 2,
        },
        animatedStyle,
      ]}
    >
      {onEdit && (
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={onEdit}
          accessibilityLabel="Edit transaction"
          style={{
            height: '100%',
            minWidth: 52,
            borderRadius: 18,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.surface,
            alignItems: 'center',
            justifyContent: 'center',
            paddingHorizontal: 12,
          }}
        >
          <Pencil size={16} color={colors.text} />
        </TouchableOpacity>
      )}
      {onDelete && (
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={onDelete}
          accessibilityLabel="Delete transaction"
          style={{
            height: '100%',
            minWidth: 52,
            borderRadius: 18,
            backgroundColor: colors.primary,
            alignItems: 'center',
            justifyContent: 'center',
            paddingHorizontal: 12,
          }}
        >
          <Trash2 size={16} color={colors.primaryForeground} />
        </TouchableOpacity>
      )}
    </Animated.View>
  );
}
