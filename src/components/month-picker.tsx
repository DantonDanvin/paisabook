import { useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';

import { Button, IconButton } from '@/components/ui';
import { C, themed } from '@/lib/theme';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// A year with its twelve months: step to the year with the arrows, then tap the month.
export function MonthPicker({
  year,
  month,
  onPick,
}: {
  year: number;
  month: number;
  onPick: (year: number, month: number) => void;
}) {
  const [shown, setShown] = useState(year);
  return (
    <View>
      <View style={styles.nav}>
        <IconButton name="back" label="Previous year" onPress={() => setShown(shown - 1)} />
        <Text style={styles.year}>{shown}</Text>
        <IconButton name="next" label="Next year" onPress={() => setShown(shown + 1)} />
      </View>
      <View style={styles.grid}>
        {MONTHS.map((name, m) => {
          const on = shown === year && m === month;
          return (
            <Pressable key={name} style={styles.cell} onPress={() => onPick(shown, m)}>
              <View style={[styles.month, on && styles.monthOn]}>
                <Text style={[styles.monthText, on && styles.monthTextOn]}>{name}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

// The same picker as a popup. Tapping a month picks it and closes the popup.
export function MonthModal({
  year,
  month,
  onPick,
  onClose,
  onAll,
}: {
  year: number;
  month: number;
  onPick: (year: number, month: number) => void;
  onClose: () => void;
  // When given, the popup also offers "All time".
  onAll?: () => void;
}) {
  const pick = (y: number, m: number) => {
    onPick(y, m);
    onClose();
  };
  return (
    <Modal transparent animationType="none" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.card} onPress={() => {}}>
          <MonthPicker year={year} month={month} onPick={pick} />
          {onAll && (
            <Button
              title="All time"
              onPress={() => {
                onAll();
                onClose();
              }}
            />
          )}
          <Button
            title="This month"
            outline
            onPress={() => {
              const now = new Date();
              pick(now.getFullYear(), now.getMonth());
            }}
          />
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = themed(() => ({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 16 },
  card: {
    backgroundColor: C.bg,
    borderRadius: 16,
    padding: 16,
    gap: 12,
    width: '100%',
    maxWidth: 380,
    alignSelf: 'center',
  },
  nav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  year: { fontSize: 22, fontWeight: '700', color: C.text },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: '25%', padding: 4 },
  month: { height: 48, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: C.band },
  monthOn: { backgroundColor: C.accent },
  monthText: { fontSize: 16, color: C.text },
  monthTextOn: { color: C.white, fontWeight: '700' },
}));
