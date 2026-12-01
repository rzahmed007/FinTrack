import { Text, View, useWindowDimensions } from 'react-native';
import { BarChart, LineChart, PieChart } from 'react-native-gifted-charts';
import { useTheme } from '@/contexts/ThemeContext';
import { FONTS } from '@/lib/theme';
import type { CategoryBreakdownItem, YearlyMonthRow } from '@/utils/calculations';
import { formatINR } from '@/utils/currency';

const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function SpendingTrendChart({
  data,
  hideBalances = false,
}: {
  data: { day: number; label: string; expensePaise: number; incomePaise: number }[];
  hideBalances?: boolean;
}) {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const chartWidth = Math.max(220, width - 116);

  const maxPaise = data.reduce((m, d) => Math.max(m, d.expensePaise), 0);
  const maxValue = maxPaise > 0 ? maxPaise / 100 : 1000;

  const lineData = data.map((d) => ({
    value: d.expensePaise / 100,
    label: d.day === 1 || d.day % 5 === 0 || d.day === data.length ? d.label : '',
    dataPointText: '',
  }));

  const spacing = Math.max(8, Math.floor(chartWidth / Math.max(1, data.length)));

  return (
    <View style={{ overflow: 'hidden', paddingTop: 6 }}>
      <LineChart
        areaChart
        curved
        data={lineData}
        width={chartWidth}
        height={180}
        maxValue={maxValue * 1.15}
        noOfSections={4}
        spacing={spacing}
        initialSpacing={8}
        endSpacing={8}
        thickness={2}
        color={colors.primary}
        startFillColor={colors.primary}
        endFillColor={colors.background}
        startOpacity={0.22}
        endOpacity={0.0}
        hideDataPoints
        rulesColor={colors.grid}
        rulesType="dashed"
        xAxisColor={colors.border}
        yAxisColor="transparent"
        yAxisTextStyle={{
          color: colors.textSecondary,
          fontSize: 10,
          fontFamily: FONTS.medium,
        }}
        xAxisLabelTextStyle={{
          color: colors.textSecondary,
          fontSize: 10,
          fontFamily: FONTS.medium,
        }}
        formatYLabel={(val) => {
          if (hideBalances) return '••';
          const num = parseFloat(val);
          if (!Number.isFinite(num)) return '₹0';
          return formatINR(Math.round(num * 100), { compact: true });
        }}
        pointerConfig={{
          pointerStripColor: colors.textSecondary,
          pointerStripWidth: 1,
          pointerColor: colors.primary,
          radius: 4,
          pointerLabelWidth: 110,
          pointerLabelHeight: 44,
          activatePointersOnLongPress: false,
          autoAdjustPointerLabelPosition: true,
          pointerLabelComponent: (items: { value?: number }[]) => {
            const v = items[0]?.value ?? 0;
            return (
              <View
                style={{
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: colors.border,
                  backgroundColor: colors.card,
                  paddingHorizontal: 10,
                  paddingVertical: 6,
                }}
              >
                <Text
                  style={{
                    fontFamily: FONTS.bold,
                    fontSize: 11,
                    color: colors.text,
                    fontVariant: ['tabular-nums'],
                  }}
                >
                  {formatINR(Math.round(v * 100), { hideValue: hideBalances })}
                </Text>
              </View>
            );
          },
        }}
      />
    </View>
  );
}

export function CategoryBreakdownChart({
  items,
  hideBalances = false,
}: {
  items: CategoryBreakdownItem[];
  hideBalances?: boolean;
}) {
  const { colors } = useTheme();
  const topItems = items.slice(0, 6);

  const pieData = topItems.map((item, idx) => ({
    value: Math.max(1, item.totalPaise),
    color: colors.chartPalette[idx % colors.chartPalette.length],
    text: `${Math.round(item.percentage)}%`,
  }));

  const totalPaise = topItems.reduce((sum, i) => sum + i.totalPaise, 0);

  return (
    <View style={{ gap: 16 }}>
      <View style={{ alignItems: 'center', justifyContent: 'center', paddingVertical: 4 }}>
        <PieChart
          donut
          data={pieData}
          radius={76}
          innerRadius={50}
          innerCircleColor={colors.card}
          centerLabelComponent={() => (
            <View style={{ alignItems: 'center', justifyContent: 'center' }}>
              <Text
                style={{
                  fontFamily: FONTS.semibold,
                  fontSize: 10,
                  textTransform: 'uppercase',
                  color: colors.textSecondary,
                }}
              >
                Total
              </Text>
              <Text
                style={{
                  fontFamily: FONTS.extrabold,
                  fontSize: 13,
                  color: colors.text,
                  fontVariant: ['tabular-nums'],
                }}
              >
                {formatINR(totalPaise, { compact: true, hideValue: hideBalances })}
              </Text>
            </View>
          )}
        />
      </View>

      <View style={{ gap: 8 }}>
        {topItems.map((item, idx) => (
          <View
            key={item.categoryId}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
              <View
                style={{
                  height: 10,
                  width: 10,
                  borderRadius: 9999,
                  backgroundColor:
                    colors.chartPalette[idx % colors.chartPalette.length],
                }}
              />
              <Text
                numberOfLines={1}
                style={{
                  fontFamily: FONTS.medium,
                  fontSize: 13,
                  color: colors.text,
                  flex: 1,
                }}
              >
                {item.categoryName}
              </Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Text
                style={{
                  fontFamily: FONTS.bold,
                  fontSize: 13,
                  color: colors.text,
                  fontVariant: ['tabular-nums'],
                }}
              >
                {formatINR(item.totalPaise, { hideValue: hideBalances })}
              </Text>
              <Text
                style={{
                  fontFamily: FONTS.medium,
                  fontSize: 12,
                  color: colors.textSecondary,
                  width: 42,
                  textAlign: 'right',
                  fontVariant: ['tabular-nums'],
                }}
              >
                {item.percentage}%
              </Text>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

export function IncomeVsExpenseBarChart({
  months,
  hideBalances = false,
}: {
  months: YearlyMonthRow[];
  hideBalances?: boolean;
}) {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const chartWidth = Math.max(220, width - 116);

  const barData = months.flatMap((m) => [
    {
      value: m.incomePaise / 100,
      label: MONTH_SHORT[m.month - 1],
      spacing: 3,
      labelWidth: 26,
      frontColor: colors.primary,
    },
    {
      value: m.expensesPaise / 100,
      frontColor: colors.textSecondary,
    },
  ]);

  const maxPaise = months.reduce(
    (max, m) => Math.max(max, m.incomePaise, m.expensesPaise),
    0,
  );
  const maxValue = maxPaise > 0 ? (maxPaise / 100) * 1.15 : 1000;

  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View
            style={{
              height: 10,
              width: 10,
              borderRadius: 3,
              backgroundColor: colors.primary,
            }}
          />
          <Text
            style={{
              fontFamily: FONTS.semibold,
              fontSize: 12,
              color: colors.text,
            }}
          >
            Income
          </Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View
            style={{
              height: 10,
              width: 10,
              borderRadius: 3,
              backgroundColor: colors.textSecondary,
            }}
          />
          <Text
            style={{
              fontFamily: FONTS.semibold,
              fontSize: 12,
              color: colors.textSecondary,
            }}
          >
            Expenses
          </Text>
        </View>
      </View>

      <View style={{ overflow: 'hidden' }}>
        <BarChart
          data={barData}
          width={chartWidth}
          height={190}
          barWidth={9}
          spacing={14}
          roundedTop
          noOfSections={4}
          maxValue={maxValue}
          rulesColor={colors.grid}
          rulesType="dashed"
          xAxisColor={colors.border}
          yAxisColor="transparent"
          yAxisTextStyle={{
            color: colors.textSecondary,
            fontSize: 10,
            fontFamily: FONTS.medium,
          }}
          xAxisLabelTextStyle={{
            color: colors.textSecondary,
            fontSize: 10,
            fontFamily: FONTS.medium,
          }}
          formatYLabel={(val) => {
            if (hideBalances) return '••';
            const num = parseFloat(val);
            if (!Number.isFinite(num)) return '₹0';
            return formatINR(Math.round(num * 100), { compact: true });
          }}
        />
      </View>
    </View>
  );
}
