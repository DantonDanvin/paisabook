import { useState } from "react";
import { Modal, Pressable, Text, View } from "react-native";

import { MonthGrid } from "@/components/month-grid";
import { MonthPicker } from "@/components/month-picker";
import { Icon } from "@/components/icon";
import { IconButton } from "@/components/ui";
import { dayKey, monthLabel } from "@/lib/format";
import { C, themed } from "@/lib/theme";

// Calendar popup. Tapping a day picks it and closes the popup straight away.
export function DateModal({
  value,
  onChange,
  onClose,
}: {
  value: Date;
  onChange: (d: Date) => void;
  onClose: () => void;
}) {
  const [view, setView] = useState({
    y: value.getFullYear(),
    m: value.getMonth(),
  });
  // Tapping the month name swaps the days for a list of months, to jump far in one go.
  const [months, setMonths] = useState(false);
  const shift = (by: number) => {
    const d = new Date(view.y, view.m + by, 1);
    setView({ y: d.getFullYear(), m: d.getMonth() });
  };

  return (
    <Modal transparent animationType="none" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.card} onPress={() => {}}>
          {months ? (
            <MonthPicker
              year={view.y}
              month={view.m}
              onPick={(y, m) => {
                setView({ y, m });
                setMonths(false);
              }}
            />
          ) : (
            <>
              <View style={styles.nav}>
                <IconButton
                  name="back"
                  label="Previous month"
                  onPress={() => shift(-1)}
                />
                <Pressable
                  onPress={() => setMonths(true)}
                  hitSlop={8}
                  style={styles.jump}
                  accessibilityLabel="Choose month"
                >
                  <Text style={styles.month}>{monthLabel(view.y, view.m)}</Text>
                  <Icon name="down" size={16} color={C.text} />
                </Pressable>
                <IconButton
                  name="next"
                  label="Next month"
                  onPress={() => shift(1)}
                />
              </View>
              <MonthGrid
                year={view.y}
                month={view.m}
                selected={dayKey(value)}
                onSelect={(day) => {
                  // Keep the time of day, change only the date.
                  const d = new Date(value);
                  d.setFullYear(
                    day.getFullYear(),
                    day.getMonth(),
                    day.getDate(),
                  );
                  onChange(d);
                  onClose();
                }}
              />
            </>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = themed(() => ({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    justifyContent: "center",
    padding: 16,
  },
  card: {
    backgroundColor: C.bg,
    borderRadius: 16,
    padding: 16,
    width: "100%",
    maxWidth: 440,
    alignSelf: "center",
  },
  nav: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  month: { fontSize: 17, color: C.text, fontWeight: "600" },
  jump: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 40 },
}));
