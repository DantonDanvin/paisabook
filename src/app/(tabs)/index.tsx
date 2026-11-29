import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { AddButtons, Band, Empty, Header, IconButton, Screen } from '@/components/ui';
import { money, sum } from '@/lib/format';
import { signed, useProfileData } from '@/lib/store';
import { C, themed } from '@/lib/theme';

export default function Accounts() {
  const { profile, accounts, txns, currency } = useProfileData();

  const parts = new Map<string, number[]>();
  for (const a of accounts) parts.set(a.id, [a.start_balance]);
  for (const t of txns) parts.get(t.account_id)?.push(signed(t));
  const balance = (id: string) => sum(parts.get(id) ?? []);
  const total = sum(accounts.map((a) => balance(a.id)));

  return (
    <Screen tabs>
      <Header
        big
        title="Accounts"
        right={
          <>
            <Pressable style={styles.profile} onPress={() => router.push('/profiles')}>
              <Icon name="user" size={16} color={C.accent} />
              <Text style={styles.profileText} numberOfLines={1}>
                {profile?.name}
              </Text>
            </Pressable>
            <IconButton name="search" label="Search" onPress={() => router.push('/search')} />
            <IconButton name="edit" label="Manage accounts" onPress={() => router.push('/accounts-manage')} />
          </>
        }
      />
      <Band left="Balance" right={money(total, currency)} />
      <ScrollView contentContainerStyle={styles.list}>
        {accounts.length === 0 && <Empty text="No accounts yet. Tap the pencil at the top to add one." />}
        {accounts.map((a) => {
          const bal = balance(a.id);
          return (
            <Pressable
              key={a.id}
              style={styles.row}
              onPress={() => router.push({ pathname: '/account/[id]', params: { id: a.id } })}>
              <View style={[styles.badge, { backgroundColor: a.color }]}>
                <Icon name="card" size={20} color={C.white} />
              </View>
              <Text style={styles.name} numberOfLines={2}>
                {a.name}
              </Text>
              <Text style={[styles.amount, bal < 0 && { color: C.expense }]}>{money(bal, currency)}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
      <AddButtons />
    </Screen>
  );
}

const styles = themed(() => ({
  list: { paddingBottom: 90 },
  profile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: 16,
    paddingHorizontal: 10,
    height: 32,
    maxWidth: 130,
    flexShrink: 1,
  },
  profileText: { color: C.text, fontSize: 14, flexShrink: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 20,
    minHeight: 72,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: C.line,
  },
  badge: { width: 42, height: 42, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  name: { flex: 1, fontSize: 19, lineHeight: 24, color: C.text },
  amount: { fontSize: 21, fontWeight: '700', color: C.text },
}));
