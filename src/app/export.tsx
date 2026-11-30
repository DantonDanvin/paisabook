import { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";

import { DateModal } from "@/components/date-modal";
import { Icon } from "@/components/icon";
import { MonthModal } from "@/components/month-picker";
import { Button, Chip, Header, Screen } from "@/components/ui";
import { exportCsv, exportPdf } from "@/lib/export";
import { dateLabel, dayKey, money, monthLabel } from "@/lib/format";
import {
  type Period,
  REPORT_KINDS,
  type ReportKind,
  buildReport,
  buildStatement,
  reportCsv,
  reportHtml,
  statementCsv,
  statementHtml,
} from "@/lib/report";
import { useProfileData } from "@/lib/store";
import { C, themed } from "@/lib/theme";

type Preset = "month" | "last" | "pick" | "year" | "all" | "custom";

const PRESETS: { key: Preset; label: string }[] = [
  { key: "month", label: "This month" },
  { key: "last", label: "Last month" },
  { key: "pick", label: "Choose month" },
  { key: "year", label: "This year" },
  { key: "all", label: "All time" },
  { key: "custom", label: "Custom dates" },
];

const startOfDay = (d: Date) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate());

export default function Export() {
  const data = useProfileData();
  const [kind, setKind] = useState<ReportKind>("date");
  // null = all accounts together; otherwise a statement of that one account.
  const [accountId, setAccountId] = useState<string | null>(null);
  // The month picked with "Choose month".
  const [picked, setPicked] = useState(() => ({
    y: new Date().getFullYear(),
    m: new Date().getMonth(),
  }));
  const [pickingMonth, setPickingMonth] = useState(false);
  const [preset, setPreset] = useState<Preset>("month");
  const [from, setFrom] = useState(
    () => new Date(new Date().getFullYear(), new Date().getMonth(), 1),
  );
  const [to, setTo] = useState(() => new Date());
  const [picking, setPicking] = useState<"from" | "to" | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");

  const today = new Date();
  const y = today.getFullYear();
  const mo = today.getMonth();
  const period: Period =
    preset === "month"
      ? {
          label: monthLabel(y, mo),
          from: new Date(y, mo, 1).getTime(),
          to: new Date(y, mo + 1, 1).getTime(),
        }
      : preset === "last"
        ? {
            label: monthLabel(
              new Date(y, mo - 1, 1).getFullYear(),
              new Date(y, mo - 1, 1).getMonth(),
            ),
            from: new Date(y, mo - 1, 1).getTime(),
            to: new Date(y, mo, 1).getTime(),
          }
        : preset === "pick"
          ? {
              label: monthLabel(picked.y, picked.m),
              from: new Date(picked.y, picked.m, 1).getTime(),
              to: new Date(picked.y, picked.m + 1, 1).getTime(),
            }
          : preset === "year"
            ? {
                label: `Year ${y}`,
                from: new Date(y, 0, 1).getTime(),
                to: new Date(y + 1, 0, 1).getTime(),
              }
            : preset === "all"
              ? { label: "All time", from: -8.64e15, to: 8.64e15 }
              : {
                  label: `${dateLabel(from)} to ${dateLabel(to)}`,
                  from: startOfDay(from).getTime(),
                  // Up to the end of the "to" day.
                  to: startOfDay(to).getTime() + 86400000,
                };

  const report = buildReport(kind, data, period);
  const statement = accountId ? buildStatement(data, accountId, period) : null;
  const count = statement ? statement.lines.length : report.count;

  const run = async (format: "csv" | "pdf") => {
    setBusy(true);
    setNote("");
    const slug =
      (statement?.account ?? "")
        .replace(/[^a-z0-9]+/gi, "-")
        .replace(/^-|-$/g, "") || "account";
    const name = statement
      ? `statement-${slug}-${dayKey(new Date())}`
      : `paisabook-${kind}-wise-${dayKey(new Date())}`;
    try {
      if (format === "csv")
        await exportCsv(
          `${name}.csv`,
          statement ? statementCsv(statement) : reportCsv(report),
        );
      else
        await exportPdf(
          `${name}.pdf`,
          statement ? statementHtml(statement) : reportHtml(report),
        );
      setNote(`${count} transaction${count === 1 ? "" : "s"} exported.`);
    } catch (e) {
      setNote(`Export failed: ${(e as Error).message}`);
    }
    setBusy(false);
  };

  return (
    <Screen>
      <Header back title="Export Data" />
      <ScrollView contentContainerStyle={styles.body}>
        <Text style={styles.label}>Account</Text>
        <View style={styles.wrap}>
          <Chip
            label="All accounts"
            selected={accountId == null}
            onPress={() => setAccountId(null)}
          />
          {data.accounts.map((a) => (
            <Chip
              key={a.id}
              label={a.name}
              color={a.color}
              selected={accountId === a.id}
              onPress={() => setAccountId(a.id)}
            />
          ))}
        </View>

        {/* One account is always exported as its statement, so there is no report type to choose. */}
        {statement == null && (
          <>
            <Text style={styles.label}>Report type</Text>
            <View style={styles.wrap}>
              {REPORT_KINDS.map((k) => (
                <Chip
                  key={k.kind}
                  label={k.label}
                  selected={kind === k.kind}
                  onPress={() => setKind(k.kind)}
                />
              ))}
            </View>
          </>
        )}

        <Text style={styles.label}>Period</Text>
        <View style={styles.wrap}>
          {PRESETS.map((p) => (
            <Chip
              key={p.key}
              label={
                p.key === "pick" && preset === "pick"
                  ? monthLabel(picked.y, picked.m)
                  : p.label
              }
              selected={preset === p.key}
              onPress={() => {
                setPreset(p.key);
                if (p.key === "pick") setPickingMonth(true);
              }}
            />
          ))}
        </View>
        {preset === "custom" && (
          <View style={styles.dates}>
            {(["from", "to"] as const).map((which) => (
              <Pressable
                key={which}
                style={styles.date}
                onPress={() => setPicking(which)}
              >
                <Icon name="calendar" size={18} color={C.muted} />
                <View>
                  <Text style={styles.dateLabel}>
                    {which === "from" ? "From" : "To"}
                  </Text>
                  <Text style={styles.dateText}>
                    {dateLabel(which === "from" ? from : to)}
                  </Text>
                </View>
              </Pressable>
            ))}
          </View>
        )}

        <View style={styles.preview}>
          <Text style={styles.previewTitle}>
            {statement ? `${statement.account} — statement` : report.title}
          </Text>
          <Text style={styles.previewSub}>
            {period.label} · {count} transaction{count === 1 ? "" : "s"}
          </Text>
          <View style={styles.totals}>
            <Text style={[styles.total, { color: C.income }]}>
              Income{" "}
              {money(
                statement ? statement.income : report.income,
                data.currency,
              )}
            </Text>
            <Text style={[styles.total, { color: C.expense }]}>
              Expense{" "}
              {money(
                statement ? statement.expense : report.expense,
                data.currency,
              )}
            </Text>
          </View>
          {statement && (
            <Text style={styles.previewSub}>
              Opening {money(statement.opening, data.currency)} · Closing{" "}
              {money(statement.closing, data.currency)}
            </Text>
          )}
        </View>

        <Button title="Export PDF" onPress={() => run("pdf")} disabled={busy} />
        <Button
          title="Export Excel (CSV)"
          outline
          onPress={() => run("csv")}
          disabled={busy}
        />
        {note !== "" && <Text style={styles.note}>{note}</Text>}
      </ScrollView>
      {pickingMonth && (
        <MonthModal
          year={picked.y}
          month={picked.m}
          onPick={(y, m) => setPicked({ y, m })}
          onClose={() => setPickingMonth(false)}
        />
      )}
      {picking && (
        <DateModal
          value={picking === "from" ? from : to}
          onClose={() => setPicking(null)}
          onChange={(d) => {
            if (picking === "from") {
              setFrom(d);
              if (d > to) setTo(d);
            } else {
              setTo(d);
              if (d < from) setFrom(d);
            }
          }}
        />
      )}
    </Screen>
  );
}

const styles = themed(() => ({
  body: { padding: 16, gap: 10, paddingBottom: 40 },
  label: { fontSize: 13, color: C.muted, marginTop: 6 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  dates: { flexDirection: "row", gap: 10 },
  date: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: 10,
    paddingHorizontal: 12,
    minHeight: 54,
  },
  dateLabel: { fontSize: 12, color: C.muted },
  dateText: { fontSize: 16, color: C.text },
  preview: {
    backgroundColor: C.band,
    borderRadius: 12,
    padding: 14,
    gap: 4,
    marginVertical: 8,
  },
  previewTitle: { fontSize: 17, fontWeight: "700", color: C.text },
  previewSub: { fontSize: 14, color: C.muted },
  totals: { flexDirection: "row", flexWrap: "wrap", gap: 16, marginTop: 6 },
  total: { fontSize: 16, fontWeight: "700" },
  note: { fontSize: 14, color: C.muted, textAlign: "center" },
}));
