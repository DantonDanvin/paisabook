import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { DragHandle } from '@/components/drag-handle';
import { Icon } from '@/components/icon';
import { Button, Empty, Header, IconButton, Screen } from '@/components/ui';
import { money } from '@/lib/format';
import { reorderAccounts, useProfileData } from '@/lib/store';
import { C, themed } from '@/lib/theme';

const ROW_HEIGHT = 68;

// Everything about the accounts list in one place: add an account, change its name, color
// or starting balance, and drag accounts into the order you want.
export default function AccountsManage() {
  const { accounts, currency } = useProfileData();
  // The account being dragged: where it started and how far the finger has moved.
  const [drag, setDrag] = useState<{ from: number; dy: number } | null>(null);

  const last = accounts.length - 1;
  // The position the dragged account would land in if released now.
  const landing = (from: number, dy: number) => Math.max(0, Math.min(last, from + Math.round(dy / ROW_HEIGHT)));
  const drop = (from: number, dy: number) => {
    const to = landing(from, dy);
    setDrag(null);
    if (to === from) return;
    const ids = accounts.map((a) => a.id);
    ids.splice(to, 0, ids.splice(from, 1)[0]);
    reorderAccounts(ids);
  };
  // How far a row is drawn from its normal place while a drag is in progress.
  const offset = (index: number) => {
    if (!drag) return 0;
    const to = landing(drag.from, drag.dy);
    if (index === drag.from) return Math.max(-drag.from, Math.min(last - drag.from, drag.dy / ROW_HEIGHT)) * ROW_HEIGHT;
    if (drag.from < to && index > drag.from && index <= to) return -ROW_HEIGHT;
    if (to < drag.from && index >= to && index < drag.from) return ROW_HEIGHT;
    return 0;
  };

  const add = () => router.push('/account-edit');

  return (
    <Screen>
      <Header back title="Manage accounts" right={<IconButton name="plus" label="New account" onPress={add} />} />
      <ScrollView contentContainerStyle={styles.body} scrollEnabled={!drag}>
        <View style={styles.add}>
          <Button title="+ Add new account" onPress={add} />
        </View>
        {accounts.length === 0 && <Empty text="No accounts yet." />}
        {accounts.map((a, index) => (
          <View
            key={a.id}
            style={[styles.row, { transform: [{ translateY: offset(index) }] }, drag?.from === index && styles.lifted]}>
            <DragHandle
              onStart={() => setDrag({ from: index, dy: 0 })}
              onMove={(dy) => setDrag({ from: index, dy })}
              onEnd={(dy) => drop(index, dy)}
            />
            <Pressable
              style={styles.open}
              onPress={() => router.push({ pathname: '/account-edit', params: { id: a.id } })}>
              <View style={[styles.badge, { backgroundColor: a.color }]}>
                <Icon name="card" size={18} color={C.white} />
              </View>
              <View style={styles.middle}>
                <Text style={styles.name} numberOfLines={1}>
                  {a.name}
                </Text>
                <Text style={styles.sub}>Starting balance {money(a.start_balance, currency)}</Text>
              </View>
              <Icon name="edit" size={20} color={C.muted} />
            </Pressable>
          </View>
        ))}
        {accounts.length > 1 && (
          <Text style={styles.hint}>Hold the ≡ on the left and slide up or down to change the order.</Text>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = themed(() => ({
  body: { paddingBottom: 32 },
  add: { padding: 16 },
  // Fixed height: dragging works out positions by counting rows.
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    height: ROW_HEIGHT,
    backgroundColor: C.bg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: C.line,
  },
  lifted: { zIndex: 1, elevation: 6, backgroundColor: C.band },
  open: { flex: 1, alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', gap: 12, paddingRight: 20 },
  badge: { width: 38, height: 38, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  middle: { flex: 1, gap: 2 },
  name: { fontSize: 18, color: C.text },
  sub: { fontSize: 13, color: C.muted },
  hint: { textAlign: 'center', color: C.muted, fontSize: 13, padding: 20 },
}));
