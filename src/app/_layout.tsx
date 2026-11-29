import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { StyleSheet, Text, View } from "react-native";

import { SignIn } from "@/components/sign-in";
import { Button } from "@/components/ui";
import { startStore, sync, useStore } from "@/lib/store";
import { C, themed } from "@/lib/theme";

export default function RootLayout() {
  // This component stays mounted when the theme changes, so it must not keep colors it
  // worked out earlier: the theme colors are plain values React cannot see changing.
  'use no memo';
  const s = useStore();
  useEffect(() => {
    startStore();
  }, []);

  const dark = s.theme === 'dark';
  const base = dark ? DarkTheme : DefaultTheme;
  const navTheme = {
    ...base,
    colors: {
      ...base.colors,
      background: C.bg,
      card: C.bg,
      border: C.line,
      text: C.text,
    },
  };
  const ready =
    s.auth === "in" && s.data.profiles.some((p) => p.id === s.activeProfileId);

  return (
    // Changing the theme redraws the whole app with the new colors (the key makes that happen).
    <ThemeProvider key={s.theme} value={navTheme}>
      <View style={styles.page}>
        <View style={styles.app}>
          <StatusBar style={dark ? "light" : "dark"} />
          {/* No screen transitions anywhere: screens swap instantly. */}
          <Stack
            screenOptions={{
              headerShown: false,
              animation: "none",
              contentStyle: { backgroundColor: C.bg },
            }}
          />
          {!ready && (
            <View style={styles.cover}>
              {s.auth === "out" && <SignIn />}
              {s.auth === "in" && (
                <View style={styles.setup}>
                  <Text style={styles.setupText}>
                    {s.syncing || !s.syncError
                      ? "Loading your data…"
                      : "Could not load your data. Check the internet connection."}
                  </Text>
                  {!s.syncing && s.syncError != null && (
                    <Button title="Try again" onPress={() => void sync()} />
                  )}
                </View>
              )}
            </View>
          )}
        </View>
      </View>
    </ThemeProvider>
  );
}

const styles = themed(() => ({
  page: { flex: 1, backgroundColor: C.band },
  // On wide screens the app stays phone-shaped in the middle.
  app: {
    flex: 1,
    width: "100%",
    maxWidth: 560,
    alignSelf: "center",
    backgroundColor: C.bg,
  },
  cover: { ...StyleSheet.absoluteFill, backgroundColor: C.bg },
  setup: { flex: 1, justifyContent: "center", padding: 32, gap: 16 },
  setupText: { textAlign: "center", color: C.muted, fontSize: 16 },
}));
