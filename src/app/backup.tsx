import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';

import { Button, Header, Screen } from '@/components/ui';
import { exportJson, pickTextFile } from '@/lib/export';
import { dateLabel, dayKey, timeLabel } from '@/lib/format';
import { type Backup, makeBackup, readBackup, restoreBackup, useStore } from '@/lib/store';
import { C, themed } from '@/lib/theme';

// Saves everything to a file and loads it back. Unlike the reports in Export Data, a backup
// file holds the data in full, so it can rebuild the app's contents.
export default function BackupScreen() {
  const s = useStore();
  const [picked, setPicked] = useState<Backup | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [failed, setFailed] = useState(false);

  const say = (text: string, bad = false) => {
    setNote(text);
    setFailed(bad);
  };

  const create = async () => {
    setBusy(true);
    say('');
    try {
      const backup = makeBackup();
      await exportJson(`paisabook-backup-${dayKey(new Date())}.json`, JSON.stringify(backup));
      say(`Backup made with ${backup.data.transactions.length} transactions. Keep the file somewhere safe.`);
    } catch (e) {
      say(`Backup failed: ${(e as Error).message}`, true);
    }
    setBusy(false);
  };

  const choose = async () => {
    setBusy(true);
    say('');
    setPicked(null);
    try {
      const text = await pickTextFile();
      if (text != null) {
        const backup = readBackup(text);
        if (backup) setPicked(backup);
        else say('That file is not a PaisaBook backup.', true);
      }
    } catch (e) {
      say(`Could not open the file: ${(e as Error).message}`, true);
    }
    setBusy(false);
  };

  const restore = () => {
    if (!picked) return;
    const count = restoreBackup(picked);
    setPicked(null);
    say(`Restored ${count} items. They are being sent to the server now.`);
  };

  const made = picked ? new Date(picked.created_at) : null;

  return (
    <Screen>
      <Header back title="Backup & Restore" />
      <ScrollView contentContainerStyle={styles.body}>
        <Text style={styles.heading}>Backup</Text>
        <Text style={styles.text}>
          Saves all profiles, accounts, categories and transactions of this login into one file. Do this
          regularly and keep the file outside the phone (Google Drive, email, computer).
        </Text>
        <Text style={styles.count}>
          Now: {s.data.accounts.length} accounts, {s.data.transactions.length} transactions.
        </Text>
        <Button title="Create backup file" onPress={create} disabled={busy} />

        <View style={styles.line} />

        <Text style={styles.heading}>Restore</Text>
        <Text style={styles.text}>
          Puts back everything from a backup file. Entries you made after the backup stay. Entries you
          changed or deleted since then go back to how they were in the backup.
        </Text>
        <Button title="Choose backup file" outline onPress={choose} disabled={busy} />

        {picked && made && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>
              Backup from {dateLabel(made)}, {timeLabel(made)}
            </Text>
            {picked.email != null && <Text style={styles.cardLine}>Login: {picked.email}</Text>}
            <Text style={styles.cardLine}>
              {picked.data.profiles.length} profiles · {picked.data.accounts.length} accounts ·{' '}
              {picked.data.categories.length} categories · {picked.data.transactions.length} transactions
            </Text>
            <Button title="Restore this backup" onPress={restore} />
            <Button title="Cancel" outline color={C.muted} onPress={() => setPicked(null)} />
          </View>
        )}

        {note !== '' && <Text style={[styles.note, failed && { color: C.expense }]}>{note}</Text>}
        {s.outbox.length > 0 && <Text style={styles.text}>{s.outbox.length} items still to send…</Text>}
      </ScrollView>
    </Screen>
  );
}

const styles = themed(() => ({
  body: { padding: 16, gap: 12, paddingBottom: 40 },
  heading: { fontSize: 18, fontWeight: '700', color: C.text },
  text: { fontSize: 14, color: C.muted, lineHeight: 20 },
  count: { fontSize: 14, color: C.text },
  line: { height: 1, backgroundColor: C.line, marginVertical: 8 },
  card: { backgroundColor: C.band, borderRadius: 12, padding: 14, gap: 10 },
  cardTitle: { fontSize: 16, fontWeight: '700', color: C.text },
  cardLine: { fontSize: 14, color: C.muted },
  note: { fontSize: 14, color: C.income, fontWeight: '600' },
}));
