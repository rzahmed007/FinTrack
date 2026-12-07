import { useMemo, useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Archive, ArchiveRestore, Edit2, Plus, Trash2 } from 'lucide-react-native';
import { MobileHeader } from '@/components/layout/MobileHeader';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';
import { CategoryIcon } from '@/components/ui/CategoryIcon';
import { ConfirmationDialog } from '@/components/ui/ConfirmationDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { useFinance } from '@/contexts/FinanceContext';
import { useTheme } from '@/contexts/ThemeContext';
import { hapticSelection } from '@/lib/haptics';
import { FONTS } from '@/lib/theme';
import type { Category, TransactionType } from '@/types/finance';

const ICON_OPTIONS = [
  'Briefcase',
  'Laptop',
  'Gift',
  'Utensils',
  'Fuel',
  'ShoppingBag',
  'CreditCard',
  'Home',
  'HeartHandshake',
  'BookOpen',
  'Gamepad2',
  'Smartphone',
  'Stethoscope',
  'Tag',
];

const COLOR_OPTIONS = [
  '#18181B',
  '#16A34A',
  '#2563EB',
  '#9333EA',
  '#DC2626',
  '#EA580C',
  '#CA8A04',
  '#0D9488',
];

export default function CategoriesScreen() {
  const {
    categories,
    transactions,
    saveCategories,
    isRefreshing,
    refreshAll,
  } = useFinance();
  const { colors } = useTheme();

  const [activeTab, setActiveTab] = useState<TransactionType>('expense');
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);

  const [name, setName] = useState('');
  const [type, setType] = useState<TransactionType>('expense');
  const [icon, setIcon] = useState('Tag');
  const [color, setColor] = useState('#18181B');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<Category | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const txCountByCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const tx of transactions) {
      map.set(tx.categoryId, (map.get(tx.categoryId) ?? 0) + 1);
    }
    return map;
  }, [transactions]);

  const tabCategories = useMemo(
    () =>
      categories
        .filter((c) => c.type === activeTab)
        .sort((a, b) => Number(Boolean(a.isArchived)) - Number(Boolean(b.isArchived)) || a.sortOrder - b.sortOrder),
    [categories, activeTab],
  );

  const openCreate = () => {
    setEditingCategory(null);
    setName('');
    setType(activeTab);
    setIcon(activeTab === 'income' ? 'Briefcase' : 'Tag');
    setColor('#18181B');
    setFormError(null);
    setSheetOpen(true);
  };

  const openEdit = (cat: Category) => {
    setEditingCategory(cat);
    setName(cat.name);
    setType(cat.type);
    setIcon(cat.icon || 'Tag');
    setColor(cat.color || '#18181B');
    setFormError(null);
    setSheetOpen(true);
  };

  const handleSave = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setFormError('Category name is required.');
      return;
    }

    const duplicate = categories.some(
      (c) =>
        c.id !== editingCategory?.id &&
        c.type === type &&
        c.name.trim().toLowerCase() === trimmed.toLowerCase(),
    );
    if (duplicate) {
      setFormError('A category with this name already exists.');
      return;
    }

    setIsSaving(true);
    setFormError(null);
    try {
      let next: Category[];
      if (editingCategory) {
        next = categories.map((c) =>
          c.id === editingCategory.id
            ? { ...c, name: trimmed, type, icon, color }
            : c,
        );
      } else {
        const newCat: Category = {
          id: `cat_${Date.now()}`,
          slug: trimmed.toLowerCase().replace(/[^a-z0-9]+/g, '_'),
          name: trimmed,
          type,
          expenseGroup: type === 'expense' ? 'variable' : undefined,
          icon,
          color,
          isDefault: false,
          isArchived: false,
          sortOrder: categories.length + 1,
        };
        next = [...categories, newCat];
      }
      await saveCategories(next);
      setSheetOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save category.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleArchive = async (cat: Category) => {
    const next = categories.map((c) =>
      c.id === cat.id ? { ...c, isArchived: !c.isArchived } : c,
    );
    await saveCategories(next);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      const next = categories.filter((c) => c.id !== deleteTarget.id);
      await saveCategories(next);
      setDeleteTarget(null);
    } finally {
      setIsDeleting(false);
    }
  };

  const editingHasTransactions = editingCategory
    ? (txCountByCategory.get(editingCategory.id) ?? 0) > 0
    : false;

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <MobileHeader title="Manage Categories" showBack />

      <View style={{ paddingHorizontal: 20, paddingBottom: 12, gap: 10 }}>
        <Button
          variant="primary"
          leftIcon={<Plus size={16} color={colors.primaryForeground} />}
          onPress={openCreate}
          fullWidth
        >
          Create Category
        </Button>
        <View
          style={{
            flexDirection: 'row',
            backgroundColor: colors.card,
            borderRadius: 9999,
            borderWidth: 1,
            borderColor: colors.border,
            padding: 4,
          }}
        >
          {(['expense', 'income'] as const).map((t) => {
            const active = activeTab === t;
            return (
              <TouchableOpacity
                key={t}
                onPress={() => {
                  void hapticSelection();
                  setActiveTab(t);
                }}
                style={{
                  flex: 1,
                  paddingVertical: 10,
                  borderRadius: 9999,
                  backgroundColor: active ? colors.primary : 'transparent',
                  alignItems: 'center',
                }}
              >
                <Text
                  style={{
                    fontFamily: FONTS.semibold,
                    fontSize: 13,
                    color: active ? colors.primaryForeground : colors.textSecondary,
                  }}
                >
                  {t === 'income' ? 'Income Categories' : 'Expense Categories'}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 36, gap: 10 }}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => void refreshAll()}
            tintColor={colors.text}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        {tabCategories.length === 0 ? (
          <EmptyState
            title="No categories yet. Create your first category."
            description="Tap the + button above to add a custom category."
          />
        ) : (
          tabCategories.map((cat) => {
            const txCount = txCountByCategory.get(cat.id) ?? 0;
            return (
              <View
                key={cat.id}
                style={{
                  backgroundColor: colors.card,
                  borderRadius: 16,
                  borderWidth: 1,
                  borderColor: colors.border,
                  padding: 14,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  opacity: cat.isArchived ? 0.55 : 1,
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 }}>
                  <View
                    style={{
                      height: 40,
                      width: 40,
                      borderRadius: 12,
                      backgroundColor: cat.color || colors.surface,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <CategoryIcon icon={cat.icon} size={18} color="#FFFFFF" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: FONTS.semibold, fontSize: 15, color: colors.text }}>
                      {cat.name}
                    </Text>
                    <Text style={{ fontFamily: FONTS.medium, fontSize: 12, color: colors.textSecondary }}>
                      {txCount} transaction{txCount === 1 ? '' : 's'}
                      {cat.isArchived ? ' • Archived' : ''}
                    </Text>
                  </View>
                </View>

                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <TouchableOpacity onPress={() => openEdit(cat)} hitSlop={8}>
                    <Edit2 size={17} color={colors.text} />
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => void handleToggleArchive(cat)} hitSlop={8}>
                    {cat.isArchived ? (
                      <ArchiveRestore size={17} color="#16A34A" />
                    ) : (
                      <Archive size={17} color={colors.textSecondary} />
                    )}
                  </TouchableOpacity>
                  {txCount === 0 ? (
                    <TouchableOpacity onPress={() => setDeleteTarget(cat)} hitSlop={8}>
                      <Trash2 size={17} color="#DC2626" />
                    </TouchableOpacity>
                  ) : null}
                </View>
              </View>
            );
          })
        )}
      </ScrollView>

      <BottomSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title={editingCategory ? 'Edit Category' : 'Create Category'}
      >
        <View style={{ gap: 14, paddingBottom: 16 }}>
          <Input
            label="Category Name"
            placeholder="e.g. Groceries, Freelance"
            value={name}
            onChangeText={setName}
          />

          {!editingHasTransactions ? (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {(['expense', 'income'] as const).map((t) => (
                <TouchableOpacity
                  key={t}
                  onPress={() => setType(t)}
                  style={{
                    flex: 1,
                    paddingVertical: 10,
                    borderRadius: 9999,
                    borderWidth: 1,
                    borderColor: type === t ? colors.primary : colors.border,
                    backgroundColor: type === t ? colors.primary : colors.card,
                    alignItems: 'center',
                  }}
                >
                  <Text
                    style={{
                      fontFamily: FONTS.semibold,
                      fontSize: 13,
                      color: type === t ? colors.primaryForeground : colors.text,
                    }}
                  >
                    {t === 'income' ? 'Income' : 'Expense'}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          ) : null}

          <View style={{ gap: 6 }}>
            <Text style={{ fontFamily: FONTS.semibold, fontSize: 12, color: colors.textSecondary }}>
              Icon
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {ICON_OPTIONS.map((ic) => (
                <TouchableOpacity
                  key={ic}
                  onPress={() => setIcon(ic)}
                  style={{
                    height: 40,
                    width: 40,
                    borderRadius: 12,
                    borderWidth: 1,
                    borderColor: icon === ic ? colors.primary : colors.border,
                    backgroundColor: icon === ic ? colors.primary : colors.card,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <CategoryIcon
                    icon={ic}
                    size={18}
                    color={icon === ic ? colors.primaryForeground : colors.text}
                  />
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>

          <View style={{ gap: 6 }}>
            <Text style={{ fontFamily: FONTS.semibold, fontSize: 12, color: colors.textSecondary }}>
              Color
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
              {COLOR_OPTIONS.map((c) => (
                <TouchableOpacity
                  key={c}
                  onPress={() => setColor(c)}
                  style={{
                    height: 32,
                    width: 32,
                    borderRadius: 9999,
                    backgroundColor: c,
                    borderWidth: color === c ? 3 : 0,
                    borderColor: colors.text,
                  }}
                />
              ))}
            </View>
          </View>

          {formError ? (
            <Text style={{ fontFamily: FONTS.semibold, fontSize: 13, color: '#DC2626' }}>
              {formError}
            </Text>
          ) : null}

          <Button isLoading={isSaving} onPress={() => void handleSave()} fullWidth>
            {editingCategory ? 'Save Changes' : 'Create Category'}
          </Button>
        </View>
      </BottomSheet>

      <ConfirmationDialog
        open={Boolean(deleteTarget)}
        title="Delete Category"
        description={`Permanently delete "${deleteTarget?.name ?? ''}"? This cannot be undone.`}
        confirmLabel="Delete"
        isLoading={isDeleting}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </View>
  );
}
