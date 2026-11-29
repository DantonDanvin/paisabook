import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { MonthModal } from '@/components/month-picker';
import { TxnRow } from '@/components/txn-row';
import { AddButtons, Empty, Header, IconButton, Screen } from '@/components/ui';
import { exportPdf } from '@/lib/export';
import { dateLabel, dayKey, money, monthLabel, sum, timeLabel } from '@/lib/format';
import { statementHtml } from '@/lib/report';
import { signed, useProfileData } from '@/lib/store';
import { C, themed } from '@/lib/theme';

export default function AccountDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile, accounts, txns, categories, currency } = useProfileData();
  // null = all time, otherwise the one month being shown.
  const [month, setMonth] = useState<{ y: number; m: number } | null>(null);
  const [picking, setPicking] = useState(false);
  const [note, setNote] = useState('');
  const account = accounts.find((a) => a.id === id);

  if (!account) {
    return (
      <Screen>
        <Header back title="Account" />
        <Empty text="This account no longer exists." />
      </Screen>
    );
  }

  // `txns` is newest first; walk it oldest first to build the balance after each entry.
  const all = txns.filter((t) => t.account_id === id);
  const running = new Map<string, number>();
  let cents = Math.round(account.start_balance * 100);
  for (let i = all.length - 1; i >= 0; i--) {
    cents += Math.round(signed(all[i]) * 100);
    running.set(all[i].id, cents / 100);
  }

  const from = month ? new Date(month.y, month.m, 1).getTime() : -Infinity;
  const to = month ? new Date(month.y, month.m + 1, 1).getTime() : Infinity;
  const at = (occurs: string) => new Date(occurs).getTime();
  const rows = all.filter((t) => at(t.occurs_at) >= from && at(t.occurs_at) < to);
  const income = sum(rows.filter((t) => t.type === 'income').map((t) => t.amount));
  const expense = sum(rows.filter((t) => t.type === 'expense').map((t) => t.amount));
  // Balance just before the period starts, and at its end.
  const opening = sum([account.start_balance, ...all.filter((t) => at(t.occurs_at) < from).map(signed)]);
  const closing = sum([opening, income, -expense]);
  const period = month ? monthLabel(month.y, month.m) : 'All time';

  const shift = (by: number) => {
    if (!month) return;
    const d = new Date(month.y, month.m + by, 1);
    setMonth({ y: d.getFullYear(), m: d.getMonth() });
  };

  const statement = async () => {
    setNote('');
    try {
      const html = statementHtml({
        account: account.name,
        profile: profile?.name ?? '',
        period,
        currency,
        opening,
        closing,
        income,
        expense,
        lines: [...rows].reverse().map((t) => {
          const when = new Date(t.occurs_at);
          return {
            date: dateLabel(when),
            time: timeLabel(when),
            category: categories.find((c) => c.id === t.category_id)?.name ?? '',
            remark: t.memo,
            income: t.type === 'income' ? t.amount : 0,
            expense: t.type === 'expense' ? t.amount : 0,
            balance: running.get(t.id) ?? 0,
          };
        }),
      });
      const name = account.name.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'account';
      await exportPdf(`statement-${name}-${month ? `${month.y}-${String(month.m + 1).padStart(2, '0')}` : dayKey(new Date())}.pdf`, html);
    } catch (e) {
      setNote(`Statement failed: ${(e as Error).message}`);
    }
  };

  const today = new Date();

  return (
    <Screen>
      <Header
        back
        tint={account.color}
        title={account.name}
        right={<IconButton name="export" color={C.white} label="Statement PDF" onPress={() => void statement()} />}
      />
      <View style={[styles.stats, { backgroundColor: account.color }]}>
        <Stat label="Income" value={money(income, currency)} />
        <Stat label="Expense" value={money(expense, currency)} />
        <Stat label="Balance" value={money(closing, currency)} />
      </View>

      <View style={styles.filter}>
        {month && <IconButton name="back" label="Previous month" onPress={() => shift(-1)} />}
        <Pressable style={styles.period} onPress={() => setPicking(true)} accessibilityLabel="Choose month">
          <Icon name="calendar" size={18} color={C.muted} />
          <Text style={styles.periodText}>{period}</Text>
          <Icon name="down" size={18} color={C.text} />
        </Pressable>
        {month && <IconButton name="next" label="Next month" onPress={() => shift(1)} />}
        {month && (
          <Pressable style={styles.all} onPress={() => setMonth(null)}>
            <Text style={styles.allText}>All time</Text>
          </Pressable>
        )}
      </View>
      {note !== '' && <Text style={styles.note}>{note}</Text>}

      <FlatList
        data={rows}
        keyExtractor={(t) => t.id}
        contentContainerStyle={styles.list}
        ListEmptyComponent={month ? <Empty text={`No transactions in ${period}.`} /> : undefined}
        renderItem={({ item: t }) => (
          <TxnRow
            txn={t}
            category={categories.find((c) => c.id === t.category_id)}
            currency={currency}
            running={running.get(t.id)}
            onPress={() => router.push({ pathname: '/txn', params: { id: t.id } })}
          />
        )}
        ListFooterComponent={
          <View style={styles.start}>
            <Text style={styles.startText}>{month ? 'Opening balance' : 'Start balance'}</Text>
            <Text style={styles.startText}>{money(opening, currency)}</Text>
          </View>
        }
      />
      <AddButtons accountId={account.id} />
      {picking && (
        <MonthModal
          year={month?.y ?? today.getFullYear()}
          month={month?.m ?? today.getMonth()}
          onPick={(y, m) => setMonth({ y, m })}
          onAll={() => setMonth(null)}
          onClose={() => setPicking(false)}
        />
      )}
    </Screen>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
    </View>
  );
}

const styles = themed(() => ({
  stats: { flexDirection: 'row', paddingBottom: 16, paddingHorizontal: 8 },
  stat: { flex: 1, alignItems: 'center', gap: 6, paddingHorizontal: 4 },
  statLabel: { color: C.white, fontSize: 14, opacity: 0.9 },
  statValue: { color: C.white, fontSize: 18, fontWeight: '700' },
  filter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: C.band,
    paddingHorizontal: 8,
    minHeight: 48,
  },
  period: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 8, minHeight: 44 },
  periodText: { fontSize: 16, fontWeight: '600', color: C.text },
  all: {
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: 16,
    paddingHorizontal: 12,
    height: 32,
    justifyContent: 'center',
    marginRight: 4,
    backgroundColor: C.bg,
  },
  allText: { fontSize: 14, color: C.accent, fontWeight: '600' },
  note: { paddingHorizontal: 20, paddingVertical: 8, color: C.expense, fontSize: 13 },
  list: { paddingBottom: 90 },
  start: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 16 },
  startText: { fontSize: 16, color: C.muted },
}));
