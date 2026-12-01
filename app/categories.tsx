import { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import {
  Check,
  Layers,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react-native';
import { MobileHeader } from '@/components/layout/MobileHeader';
import { Badge } from '@/components/ui/Badge';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';
import {
  CATEGORY_ICON_NAMES,
  CategoryIcon,
} from '@/components/ui/CategoryIcon';
import { ConfirmationDialog } from '@/components/ui/ConfirmationDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { useFinance } from '@/contexts/FinanceContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useToast } from '@/contexts/ToastContext';
import { DEFAULT_CATEGORIES } from '@/data/defaults';
import { hapticSelection } from '@/lib/haptics';
import { FONTS } from '@/lib/theme';
import { generateId } from '@/lib/utils';
import type { Category, ExpenseGroup, TransactionType } from '@/types/finance';

interface DraftCategoryRow {
  tempId: string;
  name: string;
  type: TransactionType;
  expenseGroup: ExpenseGroup;
  icon: string;
}

function createEmptyRow(
  type: TransactionType = 'expense',
  expenseGroup: ExpenseGroup = 'variable',
): DraftCategoryRow {
  return {
    tempId: generateId('draft'),
    name: '',
    type,
    expenseGroup,
    icon: type === 'income' ? 'PlusCircle' : 'Tag',
  };
}

export default function CategoriesScreen() {
  const { categories, transactions, saveCategories } = useFinance();
  const { colors } = useTheme();
  const { showToast } = useToast();

  const [search, setSearch] = useState('');
  const [filterTab, setFilterTab] = useState<
    'all' | 'income' | 'fixed' | 'variable'
  >('all');

  const [createOpen, setCreateOpen] = useState(false);
  const [createMode, setCreateMode] = useState<'rows' | 'bulk'>('rows');
  const [draftRows, setDraftRows] = useState<DraftCategoryRow[]>([
    createEmptyRow(),
  ]);

  const [bulkText, setBulkText] = useState('');
  const [bulkType, setBulkType] = useState<TransactionType>('expense');
  const [bulkGroup, setBulkGroup] = useState<ExpenseGroup>('variable');
  const [bulkIcon, setBulkIcon] = useState('Tag');

  const [editTarget, setEditTarget] = useState<Category | null>(null);
  const [editName, setEditName] = useState('');
  const [editType, setEditType] = useState<TransactionType>('expense');
  const [editGroup, setEditGroup] = useState<ExpenseGroup>('variable');
  const [editIcon, setEditIcon] = useState('Tag');

  const [deleteTarget, setDeleteTarget] = useState<Category | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const txCountByCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const tx of transactions) {
      map.set(tx.categoryId, (map.get(tx.categoryId) ?? 0) + 1);
    }
    return map;
  }, [transactions]);

  const filteredCategories = useMemo(() => {
    const q = search.trim().toLowerCase();
    return categories.filter((c) => {
      if (filterTab === 'income' && c.type !== 'income') return false;
      if (
        filterTab === 'fixed' &&
        !(c.type === 'expense' && c.expenseGroup === 'fixed')
      ) {
        return false;
      }
      if (
        filterTab === 'variable' &&
        !(c.type === 'expense' && c.expenseGroup !== 'fixed')
      ) {
        return false;
      }
      if (q && !c.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [categories, filterTab, search]);

  const incomeCategories = filteredCategories.filter((c) => c.type === 'income');
  const fixedCategories = filteredCategories.filter(
    (c) => c.type === 'expense' && c.expenseGroup === 'fixed',
  );
  const variableCategories = filteredCategories.filter(
    (c) => c.type === 'expense' && c.expenseGroup !== 'fixed',
  );

  const openCreate = (mode: 'rows' | 'bulk' = 'rows') => {
    setCreateMode(mode);
    setDraftRows([createEmptyRow(), createEmptyRow()]);
    setBulkText('');
    setBulkType('expense');
    setBulkGroup('variable');
    setBulkIcon('Tag');
    setCreateOpen(true);
  };

  const addDraftRow = () => {
    const last = draftRows[draftRows.length - 1];
    setDraftRows((prev) => [
      ...prev,
      createEmptyRow(last?.type ?? 'expense', last?.expenseGroup ?? 'variable'),
    ]);
  };

  const updateDraftRow = (tempId: string, patch: Partial<DraftCategoryRow>) => {
    setDraftRows((prev) =>
      prev.map((r) => (r.tempId === tempId ? { ...r, ...patch } : r)),
    );
  };

  const removeDraftRow = (tempId: string) => {
    setDraftRows((prev) =>
      prev.length > 1 ? prev.filter((r) => r.tempId !== tempId) : prev,
    );
  };

  const parsedBulkNames = useMemo(
    () =>
      bulkText
        .split(/[\n,]+/)
        .map((s) => s.trim())
        .filter(Boolean),
    [bulkText],
  );

  const handleSaveCreate = async () => {
    const existingNames = new Set(
      categories.map((c) => c.name.trim().toLowerCase()),
    );
    const toAdd: Category[] = [];
    const seenInBatch = new Set<string>();

    if (createMode === 'rows') {
      const nonEmpty = draftRows.filter((r) => r.name.trim().length > 0);
      if (nonEmpty.length === 0) {
        showToast({
          variant: 'error',
          title: 'Enter at least one category name',
        });
        return;
      }

      for (const row of nonEmpty) {
        const cleanName = row.name.trim();
        const key = cleanName.toLowerCase();
        if (existingNames.has(key) || seenInBatch.has(key)) {
          showToast({
            variant: 'error',
            title: `Duplicate category "${cleanName}"`,
            description: 'Each category must have a unique name.',
          });
          return;
        }
        seenInBatch.add(key);
        toAdd.push({
          id: generateId('cat'),
          name: cleanName,
          type: row.type,
          expenseGroup: row.type === 'expense' ? row.expenseGroup : undefined,
          icon: row.icon,
          isDefault: false,
          sortOrder: categories.length + toAdd.length + 1,
        });
      }
    } else {
      if (parsedBulkNames.length === 0) {
        showToast({
          variant: 'error',
          title: 'Enter at least one category name',
        });
        return;
      }
      for (const rawName of parsedBulkNames) {
        const key = rawName.toLowerCase();
        if (existingNames.has(key) || seenInBatch.has(key)) {
          continue;
        }
        seenInBatch.add(key);
        toAdd.push({
          id: generateId('cat'),
          name: rawName,
          type: bulkType,
          expenseGroup: bulkType === 'expense' ? bulkGroup : undefined,
          icon: bulkIcon,
          isDefault: false,
          sortOrder: categories.length + toAdd.length + 1,
        });
      }
      if (toAdd.length === 0) {
        showToast({
          variant: 'error',
          title: 'All entered categories already exist',
        });
        return;
      }
    }

    setIsSaving(true);
    try {
      await saveCategories([...categories, ...toAdd]);
      setCreateOpen(false);
    } finally {
      setIsSaving(false);
    }
  };

  const openEdit = (cat: Category) => {
    setEditTarget(cat);
    setEditName(cat.name);
    setEditType(cat.type);
    setEditGroup(cat.expenseGroup ?? 'variable');
    setEditIcon(cat.icon || 'Tag');
  };

  const handleSaveEdit = async () => {
    if (!editTarget) return;
    const cleanName = editName.trim();
    if (!cleanName) {
      showToast({ variant: 'error', title: 'Category name is required' });
      return;
    }
    const duplicate = categories.some(
      (c) =>
        c.id !== editTarget.id &&
        c.name.trim().toLowerCase() === cleanName.toLowerCase(),
    );
    if (duplicate) {
      showToast({
        variant: 'error',
        title: `Category "${cleanName}" already exists`,
      });
      return;
    }

    setIsSaving(true);
    try {
      const updated = categories.map((c) =>
        c.id === editTarget.id
          ? {
              ...c,
              name: cleanName,
              type: editType,
              expenseGroup: editType === 'expense' ? editGroup : undefined,
              icon: editIcon,
            }
          : c,
      );
      await saveCategories(updated);
      setEditTarget(null);
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsSaving(true);
    try {
      await saveCategories(categories.filter((c) => c.id !== deleteTarget.id));
      setDeleteTarget(null);
    } finally {
      setIsSaving(false);
    }
  };

  const handleRestoreDefaults = async () => {
    const existingIds = new Set(categories.map((c) => c.id));
    const missing = DEFAULT_CATEGORIES.filter((d) => !existingIds.has(d.id));
    if (missing.length === 0) {
      showToast({
        variant: 'info',
        title: 'All default categories are already present',
      });
      return;
    }
    await saveCategories([...categories, ...missing]);
  };

  const renderGroup = (title: string, items: Category[]) => {
    if (items.length === 0) return null;
    return (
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
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <Text style={{ fontFamily: FONTS.bold, fontSize: 15, color: colors.text }}>
            {title}
          </Text>
          <Badge variant="default">{items.length}</Badge>
        </View>

        <View style={{ gap: 8 }}>
          {items.map((cat) => {
            const count = txCountByCategory.get(cat.id) ?? 0;
            return (
              <View
                key={cat.id}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  borderRadius: 18,
                  borderWidth: 1,
                  borderColor: colors.border,
                  backgroundColor: colors.surface,
                  paddingHorizontal: 14,
                  paddingVertical: 11,
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                  <View
                    style={{
                      height: 36,
                      width: 36,
                      borderRadius: 9999,
                      borderWidth: 1,
                      borderColor: colors.border,
                      backgroundColor: colors.card,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <CategoryIcon icon={cat.icon} size={16} color={colors.text} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text
                      numberOfLines={1}
                      style={{
                        fontFamily: FONTS.bold,
                        fontSize: 14,
                        color: colors.text,
                      }}
                    >
                      {cat.name}
                    </Text>
                    <Text
                      style={{
                        fontFamily: FONTS.regular,
                        fontSize: 11,
                        color: colors.textSecondary,
                      }}
                    >
                      {cat.isDefault ? 'Default' : 'Custom'}
                      {count > 0 ? ` • ${count} tx` : ''}
                    </Text>
                  </View>
                </View>

                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Pressable
                    onPress={() => openEdit(cat)}
                    hitSlop={6}
                    style={{
                      height: 36,
                      width: 36,
                      borderRadius: 9999,
                      borderWidth: 1,
                      borderColor: colors.border,
                      backgroundColor: colors.card,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Pencil size={14} color={colors.text} />
                  </Pressable>
                  <Pressable
                    onPress={() => setDeleteTarget(cat)}
                    hitSlop={6}
                    style={{
                      height: 36,
                      width: 36,
                      borderRadius: 9999,
                      borderWidth: 1,
                      borderColor: colors.border,
                      backgroundColor: colors.card,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Trash2 size={14} color={colors.text} />
                  </Pressable>
                </View>
              </View>
            );
          })}
        </View>
      </View>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <MobileHeader
        title="Categories"
        subtitle={`${categories.length} total`}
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
          gap: 14,
        }}
      >
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button
            size="sm"
            onPress={() => openCreate('rows')}
            leftIcon={<Plus size={14} color={colors.primaryForeground} />}
            style={{ flex: 1 }}
          >
            Add Categories
          </Button>
          <Button
            size="sm"
            variant="outline"
            onPress={() => openCreate('bulk')}
            leftIcon={<Layers size={14} color={colors.text} />}
          >
            Bulk
          </Button>
          <Button
            size="sm"
            variant="outline"
            onPress={() => void handleRestoreDefaults()}
            leftIcon={<RotateCcw size={14} color={colors.text} />}
          >
            Defaults
          </Button>
        </View>

        <Input
          placeholder="Search categories..."
          value={search}
          onChangeText={setSearch}
          leftAdornment={<Search size={16} color={colors.textSecondary} />}
        />

        <View
          style={{
            flexDirection: 'row',
            borderRadius: 9999,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.surface,
            padding: 4,
            gap: 4,
          }}
        >
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'income', label: 'Income' },
              { id: 'fixed', label: 'Fixed' },
              { id: 'variable', label: 'Personal' },
            ] as const
          ).map((tab) => {
            const active = filterTab === tab.id;
            return (
              <Pressable
                key={tab.id}
                onPress={() => {
                  void hapticSelection();
                  setFilterTab(tab.id);
                }}
                style={{
                  flex: 1,
                  minHeight: 36,
                  borderRadius: 9999,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: active ? colors.primary : 'transparent',
                }}
              >
                <Text
                  style={{
                    fontFamily: FONTS.semibold,
                    fontSize: 12,
                    color: active
                      ? colors.primaryForeground
                      : colors.textSecondary,
                  }}
                >
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {filteredCategories.length === 0 ? (
          <EmptyState
            title="No categories found"
            description="Try clearing the search filter or add new categories."
            action={
              <Button onPress={() => openCreate('rows')}>Add Categories</Button>
            }
          />
        ) : (
          <View style={{ gap: 14 }}>
            {renderGroup('Income Categories', incomeCategories)}
            {renderGroup('Fixed Expense Categories', fixedCategories)}
            {renderGroup('Personal / Variable Categories', variableCategories)}
          </View>
        )}
      </ScrollView>

      {/* Create BottomSheet */}
      <BottomSheet
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Add Categories"
        description="Add multiple categories via rows or comma/line list."
      >
        <View style={{ gap: 14 }}>
          <View
            style={{
              flexDirection: 'row',
              borderRadius: 9999,
              borderWidth: 1,
              borderColor: colors.border,
              backgroundColor: colors.surface,
              padding: 4,
              gap: 4,
            }}
          >
            <Pressable
              onPress={() => setCreateMode('rows')}
              style={{
                flex: 1,
                minHeight: 38,
                borderRadius: 9999,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor:
                  createMode === 'rows' ? colors.primary : 'transparent',
              }}
            >
              <Text
                style={{
                  fontFamily: FONTS.semibold,
                  fontSize: 12,
                  color:
                    createMode === 'rows'
                      ? colors.primaryForeground
                      : colors.textSecondary,
                }}
              >
                Multi-Row Builder
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setCreateMode('bulk')}
              style={{
                flex: 1,
                minHeight: 38,
                borderRadius: 9999,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor:
                  createMode === 'bulk' ? colors.primary : 'transparent',
              }}
            >
              <Text
                style={{
                  fontFamily: FONTS.semibold,
                  fontSize: 12,
                  color:
                    createMode === 'bulk'
                      ? colors.primaryForeground
                      : colors.textSecondary,
                }}
              >
                Quick Bulk List
              </Text>
            </Pressable>
          </View>

          {createMode === 'rows' ? (
            <View style={{ gap: 12 }}>
              {draftRows.map((row, idx) => (
                <View
                  key={row.tempId}
                  style={{
                    borderRadius: 18,
                    borderWidth: 1,
                    borderColor: colors.border,
                    backgroundColor: colors.surface,
                    padding: 14,
                    gap: 10,
                  }}
                >
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                    }}
                  >
                    <Text
                      style={{
                        fontFamily: FONTS.bold,
                        fontSize: 11,
                        textTransform: 'uppercase',
                        color: colors.textSecondary,
                      }}
                    >
                      Category #{idx + 1}
                    </Text>
                    {draftRows.length > 1 && (
                      <Pressable
                        onPress={() => removeDraftRow(row.tempId)}
                        hitSlop={8}
                      >
                        <X size={16} color={colors.textSecondary} />
                      </Pressable>
                    )}
                  </View>

                  <Input
                    label="Name"
                    placeholder="e.g. WiFi, Gym, Coffee"
                    value={row.name}
                    onChangeText={(val) =>
                      updateDraftRow(row.tempId, { name: val })
                    }
                  />
                  <Select
                    label="Type"
                    inlineDropdown
                    value={row.type}
                    onChange={(val) =>
                      updateDraftRow(row.tempId, {
                        type: val as TransactionType,
                      })
                    }
                    options={[
                      { value: 'expense', label: 'Expense' },
                      { value: 'income', label: 'Income' },
                    ]}
                  />
                  {row.type === 'expense' && (
                    <Select
                      label="Group"
                      inlineDropdown
                      value={row.expenseGroup}
                      onChange={(val) =>
                        updateDraftRow(row.tempId, {
                          expenseGroup: val as ExpenseGroup,
                        })
                      }
                      options={[
                        { value: 'variable', label: 'Personal / Variable' },
                        { value: 'fixed', label: 'Fixed Commitment' },
                      ]}
                    />
                  )}
                  <Select
                    label="Icon"
                    inlineDropdown
                    value={row.icon}
                    onChange={(val) =>
                      updateDraftRow(row.tempId, { icon: val })
                    }
                    options={CATEGORY_ICON_NAMES.map((ic) => ({
                      value: ic,
                      label: ic,
                    }))}
                  />
                </View>
              ))}
              <Button
                variant="outline"
                size="sm"
                onPress={addDraftRow}
                leftIcon={<Plus size={14} color={colors.text} />}
                fullWidth
              >
                Add Another Row
              </Button>
            </View>
          ) : (
            <View style={{ gap: 12 }}>
              <Input
                label="Category Names (comma or line separated)"
                multiline
                placeholder={'WiFi Bill, Gym, Coffee\nLaundry\nBooks'}
                value={bulkText}
                onChangeText={setBulkText}
                hint={`${parsedBulkNames.length} category name(s) detected`}
              />
              <Select
                label="Type"
                inlineDropdown
                value={bulkType}
                onChange={(val) => setBulkType(val as TransactionType)}
                options={[
                  { value: 'expense', label: 'Expense' },
                  { value: 'income', label: 'Income' },
                ]}
              />
              {bulkType === 'expense' && (
                <Select
                  label="Group"
                  inlineDropdown
                  value={bulkGroup}
                  onChange={(val) => setBulkGroup(val as ExpenseGroup)}
                  options={[
                    { value: 'variable', label: 'Personal / Variable' },
                    { value: 'fixed', label: 'Fixed Commitment' },
                  ]}
                />
              )}
              <Select
                label="Icon"
                inlineDropdown
                value={bulkIcon}
                onChange={setBulkIcon}
                options={CATEGORY_ICON_NAMES.map((ic) => ({
                  value: ic,
                  label: ic,
                }))}
              />
            </View>
          )}

          <Button
            onPress={() => void handleSaveCreate()}
            isLoading={isSaving}
            leftIcon={<Check size={16} color={colors.primaryForeground} />}
            fullWidth
          >
            Save Categories
          </Button>
          <Button
            variant="outline"
            onPress={() => setCreateOpen(false)}
            fullWidth
          >
            Cancel
          </Button>
        </View>
      </BottomSheet>

      {/* Edit BottomSheet */}
      <BottomSheet
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={`Edit ${editTarget?.name ?? 'Category'}`}
      >
        <View style={{ gap: 14 }}>
          <Input
            label="Category Name"
            value={editName}
            onChangeText={setEditName}
          />
          <Select
            label="Type"
            inlineDropdown
            value={editType}
            onChange={(val) => setEditType(val as TransactionType)}
            options={[
              { value: 'expense', label: 'Expense' },
              { value: 'income', label: 'Income' },
            ]}
          />
          {editType === 'expense' && (
            <Select
              label="Expense Group"
              inlineDropdown
              value={editGroup}
              onChange={(val) => setEditGroup(val as ExpenseGroup)}
              options={[
                { value: 'variable', label: 'Personal / Variable' },
                { value: 'fixed', label: 'Fixed Commitment' },
              ]}
            />
          )}

          <View style={{ gap: 8 }}>
            <Text
              style={{
                fontFamily: FONTS.semibold,
                fontSize: 11,
                letterSpacing: 0.8,
                textTransform: 'uppercase',
                color: colors.textSecondary,
              }}
            >
              Icon
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {CATEGORY_ICON_NAMES.map((ic) => {
                const selected = editIcon === ic;
                return (
                  <Pressable
                    key={ic}
                    onPress={() => setEditIcon(ic)}
                    style={{
                      height: 42,
                      width: 42,
                      borderRadius: 12,
                      borderWidth: 1,
                      borderColor: selected ? colors.primary : colors.border,
                      backgroundColor: selected ? colors.primary : colors.card,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <CategoryIcon
                      icon={ic}
                      size={17}
                      color={selected ? colors.primaryForeground : colors.text}
                    />
                  </Pressable>
                );
              })}
            </View>
          </View>

          <Button
            onPress={() => void handleSaveEdit()}
            isLoading={isSaving}
            leftIcon={<Check size={16} color={colors.primaryForeground} />}
            fullWidth
          >
            Save Changes
          </Button>
          <Button
            variant="outline"
            onPress={() => setEditTarget(null)}
            fullWidth
          >
            Cancel
          </Button>
        </View>
      </BottomSheet>

      <ConfirmationDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        isLoading={isSaving}
        title={`Delete "${deleteTarget?.name ?? ''}"?`}
        description={
          deleteTarget && (txCountByCategory.get(deleteTarget.id) ?? 0) > 0
            ? `${txCountByCategory.get(deleteTarget.id)} transaction(s) currently use this category. Historical amounts stay intact, but future entries will require another category.`
            : 'This category will be removed from your pickers.'
        }
        confirmLabel="Delete Category"
      />
    </View>
  );
}
