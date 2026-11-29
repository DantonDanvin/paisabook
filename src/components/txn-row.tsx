import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { dateLabel, money, timeLabel } from '@/lib/format';
import { C, themed } from '@/lib/theme';
import type { Category, Txn } from '@/lib/types';

// One transaction in a list.
export function TxnRow({
  txn,
  category,
  currency,
  running,
  accountName,
  onPress,
}: {
  txn: Txn;
  category?: Category;
  currency: string;
  running?: number;
  accountName?: string;
  onPress: () => void;
}) {
  const income = txn.type === 'income';
  const when = new Date(txn.occurs_at);
  const details = [`${dateLabel(when)}, ${timeLabel(when)}`, accountName].filter(Boolean);
  // "Business (Sujal)": the category, with the remark in brackets when there is one.
  const name = category?.name ?? (income ? 'Income' : 'Expense');

  return (
    <Pressable onPress={onPress} style={styles.row}>
      <View style={[styles.badge, { backgroundColor: category?.color ?? (income ? C.income : C.expense) }]}>
        <Icon name={income ? 'income' : 'expense'} size={20} color={C.white} />
      </View>
      <View style={styles.middle}>
        <Text style={styles.title} numberOfLines={1}>
          {txn.memo ? `${name} (${txn.memo})` : name}
        </Text>
        <Text style={styles.sub} numberOfLines={1}>
          {details.join(' · ')}
        </Text>
      </View>
      <View style={styles.right}>
        <Text style={[styles.amount, { color: income ? C.income : C.expense }]}>
          {money(income ? txn.amount : -txn.amount, currency)}
        </Text>
        {running != null && <Text style={styles.sub}>{money(running, currency)}</Text>}
      </View>
    </Pressable>
  );
}

const styles = themed(() => ({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: C.line,
  },
  badge: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  middle: { flex: 1, gap: 2 },
  right: { alignItems: 'flex-end', gap: 2 },
  title: { fontSize: 17, color: C.text },
  sub: { fontSize: 13, color: C.muted },
  amount: { fontSize: 17, fontWeight: '600' },
}));
