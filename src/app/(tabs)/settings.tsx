import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';

import { ConfirmButton, Header, Row, Screen } from '@/components/ui';
import { CURRENCIES, timeLabel } from '@/lib/format';
import { getState, setTheme, signOut, sync, useProfileData, useStore } from '@/lib/store';
import { C, themed } from '@/lib/theme';

export default function Settings() {
  const s = useStore();
  const data = useProfileData();
  const [syncNote, setSyncNote] = useState('');
  const currency = CURRENCIES.find((c) => c.code === data.currency);

  const pending = s.outbox.length;
  const syncStatus = s.syncing
    ? 'Syncing…'
    : pending > 0
      ? `${pending} change${pending === 1 ? '' : 's'} waiting`
      : s.lastSync
        ? `Synced ${timeLabel(new Date(s.lastSync))}`
        : 'Not synced yet';

  // Says clearly what the tap did, since "Synced 1:51 AM" looks the same before and after.
  const syncNow = async () => {
    setSyncNote('');
    // A manual sync downloads everything again, to be certain this phone matches the server.
    await sync({ full: true });
    const after = getState();
    if (after.syncError) setSyncNote('');
    else setSyncNote('Done. Everything is up to date with the server.');
  };

  return (
    <Screen tabs>
      <Header big title="Settings" />
      <ScrollView contentContainerStyle={styles.body}>
        <Row
          icon="user"
          title={data.profile?.name ?? 'Profile'}
          value="Switch profile"
          onPress={() => router.push('/profiles')}
        />
        <View style={styles.gap} />
        <Row icon="tag" iconColor="#7C3AED" title="Category" onPress={() => router.push('/categories')} />
        <Row icon="export" iconColor="#0891B2" title="Export Data" value="PDF / Excel" onPress={() => router.push('/export')} />
        <Row icon="backup" iconColor="#0F7B5F" title="Backup & Restore" onPress={() => router.push('/backup')} />
        <View style={styles.gap} />
        <Row
          icon="money"
          iconColor="#D97706"
          title="Currency"
          value={currency ? `${currency.symbol.trim()} - ${currency.name}` : data.currency}
          onPress={() => router.push('/currency')}
        />
        <Row
          icon="moon"
          iconColor="#6366F1"
          title="Dark mode"
          value={s.theme === 'dark' ? 'On' : 'Off'}
          chevron={false}
          onPress={() => setTheme(s.theme === 'dark' ? 'light' : 'dark')}
        />
        <View style={styles.gap} />
        <Row icon="sync" title="Sync now" value={syncStatus} chevron={false} onPress={() => void syncNow()} />
        {s.syncError != null && <Text style={styles.error}>{s.syncError}</Text>}
        {s.syncError == null && syncNote !== '' && <Text style={styles.note}>{syncNote}</Text>}
        {s.syncError == null && s.slowSync && (
          <Text style={styles.tip}>
            Sync works, but downloads everything each time. To make it lighter, run supabase/schema.sql again in
            Supabase (SQL Editor), then reopen the app.
          </Text>
        )}
        <View style={styles.gap} />
        <Row icon="user" iconColor={C.muted} title="Signed in as" value={s.email ?? ''} />
        <View style={styles.signOut}>
          <ConfirmButton title="Sign out" onConfirm={() => void signOut()} />
          {pending > 0 && (
            <Text style={styles.warn}>
              {pending} change{pending === 1 ? ' has' : 's have'} not reached the server yet. Sync before signing out.
            </Text>
          )}
        </View>
        <Text style={styles.footer}>PaisaBook 1.0.0</Text>
      </ScrollView>
    </Screen>
  );
}

const styles = themed(() => ({
  body: { paddingBottom: 32 },
  gap: { height: 12, backgroundColor: C.band },
  note: { paddingHorizontal: 20, paddingVertical: 8, color: C.income, fontSize: 13 },
  tip: { paddingHorizontal: 20, paddingVertical: 8, color: C.muted, fontSize: 13 },
  error: { paddingHorizontal: 20, paddingVertical: 8, color: C.expense, fontSize: 13, fontWeight: '600' },
  signOut: { padding: 20, gap: 8 },
  warn: { color: C.expense, fontSize: 13 },
  footer: { textAlign: 'center', color: C.faint, fontSize: 13 },
}));
