import Ionicons from "@expo/vector-icons/Ionicons";
import { CameraView, useCameraPermissions } from "expo-camera";
import { Stack, useIsFocused, useLocalSearchParams } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { Button, Muted, Notice, Text, Title } from "../../components/ui";
import { useDoorScanner } from "../../hooks/useDoorScanner";
import { timeOnly } from "../../lib/format";
import type { CheckinResultKind } from "../../lib/types";
import { colors, fonts, radius, space } from "../../theme";

const RESULTS: Record<CheckinResultKind, { title: string; sub: string; color: string; icon: React.ComponentProps<typeof Ionicons>["name"] }> = {
  VALID: { title: "Valid: let them in", sub: "Checked in", color: colors.accent, icon: "checkmark-circle" },
  ALREADY_USED: { title: "Already used", sub: "This ticket was scanned before", color: "#b45309", icon: "alert-circle" },
  WRONG_EVENT: { title: "Wrong event", sub: "This ticket is for another event", color: colors.danger, icon: "close-circle" },
  NOT_FOUND: { title: "Invalid ticket", sub: "No ticket has this code", color: colors.danger, icon: "close-circle" },
  VOID: { title: "Not valid", sub: "This ticket was refunded or cancelled", color: colors.danger, icon: "close-circle" },
};

export default function ScannerScreen() {
  const { eventId = "", title } = useLocalSearchParams<{ eventId: string; title?: string }>();
  const focused = useIsFocused();
  const headerHeight = useHeaderHeight();
  const [permission, requestPermission] = useCameraPermissions();
  const [manual, setManual] = useState("");
  const s = useDoorScanner(eventId);

  const admitted = s.list ? s.list.tickets.filter((t) => t.checkedInAt).length : 0;
  const guests = s.list ? s.list.tickets.filter((t) => !t.void).length : 0;
  const r = s.last ? RESULTS[s.last.result] : null;

  const submitManual = () => {
    if (!manual.trim()) return;
    void s.check(manual, true);
    setManual("");
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" keyboardVerticalOffset={headerHeight}>
      <Stack.Screen options={{ title: title || "Scan tickets" }} />
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: space.xxl }} keyboardShouldPersistTaps="handled">
        {/* Connection and offline readiness */}
        <View style={[styles.status, !s.online && { backgroundColor: colors.warningSoft, borderColor: "#ecd5a8" }]}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            {s.online ? (
              <View style={styles.dot} />
            ) : (
              <Ionicons name="cloud-offline-outline" size={16} color={colors.warning} />
            )}
            <Text style={{ fontFamily: fonts.semibold, color: s.online ? colors.accent : colors.warning }}>
              {s.online ? "Online" : "Offline: using the saved guest list"}
            </Text>
            {s.queued > 0 ? (
              <View style={styles.queued}>
                <Text style={{ fontSize: 12, fontFamily: fonts.bold, color: colors.warning }}>{s.queued} to upload</Text>
              </View>
            ) : null}
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
            <Muted style={{ flex: 1, fontSize: 13 }}>
              {s.list
                ? `${guests.toLocaleString()} guests saved at ${timeOnly(s.list.generatedAt)}${admitted ? ` · ${admitted} in` : ""}`
                : "No guest list on this phone yet"}
            </Muted>
            <Pressable onPress={() => void s.refresh()} disabled={s.downloading} hitSlop={8} accessibilityRole="button">
              {s.downloading ? (
                <ActivityIndicator size="small" color={colors.brand} />
              ) : (
                <Text style={{ color: colors.brand, fontFamily: fonts.semibold, fontSize: 13 }}>
                  {s.list ? "Refresh" : "Download guest list"}
                </Text>
              )}
            </Pressable>
          </View>
          {s.listError ? <Text style={{ color: colors.danger, fontSize: 13 }}>{s.listError}</Text> : null}
        </View>

        {/* Camera */}
        <View style={styles.camera}>
          {!permission ? (
            <ActivityIndicator color={colors.paper} />
          ) : !permission.granted ? (
            <View style={{ alignItems: "center", gap: space.md, padding: space.xl }}>
              <Ionicons name="camera-outline" size={40} color={colors.sand} />
              <Text style={{ color: colors.paper, textAlign: "center" }}>
                {permission.canAskAgain
                  ? "Allow camera access to scan ticket QR codes."
                  : "Camera access is off. Turn it on for Look4Event in your phone's settings, or type codes below."}
              </Text>
              {permission.canAskAgain ? <Button title="Allow camera" onPress={requestPermission} /> : null}
            </View>
          ) : focused ? (
            <CameraView
              style={StyleSheet.absoluteFill}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
              onBarcodeScanned={({ data }) => void s.check(data)}
            />
          ) : null}
          {permission?.granted ? <View pointerEvents="none" style={styles.frame} /> : null}
        </View>

        {/* Result */}
        {s.last && r ? (
          <View key={s.seq} style={[styles.result, { backgroundColor: r.color }]} accessibilityLiveRegion="assertive">
            <Ionicons name={r.icon} size={44} color={colors.white} />
            <View style={{ flex: 1, gap: 2 }}>
              <Title size={22} style={{ color: colors.white }}>
                {r.title}
              </Title>
              <Text style={styles.resultText}>
                {s.last.holder ? `${s.last.holder} · ${s.last.ticketType}` : (s.last.reason ?? r.sub)}
              </Text>
              {s.last.holder && s.last.reason ? <Text style={styles.resultSmall}>{s.last.reason}</Text> : null}
              {s.last.checkedInAt ? <Text style={styles.resultSmall}>First scanned at {timeOnly(s.last.checkedInAt)}</Text> : null}
              <Text style={styles.resultSmall}>
                {s.last.code}
                {s.last.offline ? " · checked offline" : ""}
              </Text>
            </View>
          </View>
        ) : null}
        {s.error ? <Notice tone="danger">{s.error}</Notice> : null}

        {s.conflicts.length > 0 ? (
          <Notice tone="warning">
            <Text style={{ fontFamily: fonts.semibold, color: colors.warning }}>Offline scans the server didn't accept</Text>
            <Text style={{ fontSize: 13, color: colors.warning, marginTop: 2 }}>
              Usually another door let the same ticket in first. These people may have shared a ticket.
            </Text>
            {s.conflicts.map((c, i) => (
              <Text key={`${c.code}-${i}`} style={{ fontSize: 13, color: colors.warning, marginTop: 4 }}>
                {c.code} · {c.holder ?? "Unknown"} · {RESULTS[c.result]?.title ?? c.result}
              </Text>
            ))}
            <Pressable onPress={s.dismissConflicts} style={{ marginTop: space.sm }} accessibilityRole="button">
              <Text style={{ fontFamily: fonts.semibold, color: colors.warning, textDecorationLine: "underline" }}>Dismiss</Text>
            </Pressable>
          </Notice>
        ) : null}

        {/* Manual entry */}
        <View style={{ flexDirection: "row", gap: space.sm }}>
          <TextInput
            value={manual}
            onChangeText={setManual}
            placeholder="L4E-XXXXXXXXXX"
            placeholderTextColor="#a39a8c"
            autoCapitalize="characters"
            autoCorrect={false}
            accessibilityLabel="Ticket code"
            returnKeyType="done"
            onSubmitEditing={submitManual}
            style={styles.input}
          />
          <Button title="Check" onPress={submitManual} />
        </View>
        <Muted style={{ textAlign: "center", fontSize: 13 }}>
          Bad network at the gate? Download the guest list before guests arrive. Scanning keeps working offline and uploads later.
        </Muted>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  status: {
    gap: 6,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    padding: space.md,
  },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent },
  queued: { backgroundColor: "#f3dfb8", borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 2, marginLeft: "auto" },
  camera: {
    height: 300,
    borderRadius: radius.lg,
    overflow: "hidden",
    backgroundColor: colors.ink,
    alignItems: "center",
    justifyContent: "center",
  },
  frame: {
    position: "absolute",
    width: 210,
    height: 210,
    borderWidth: 3,
    borderColor: "rgba(255,255,255,0.85)",
    borderRadius: radius.lg,
  },
  result: { flexDirection: "row", alignItems: "center", gap: space.md, borderRadius: radius.lg, padding: space.lg },
  resultText: { color: colors.white, fontSize: 15 },
  resultSmall: { color: "rgba(255,255,255,0.85)", fontSize: 12 },
  input: {
    flex: 1,
    minWidth: 0,
    minHeight: 50,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    backgroundColor: colors.paper,
    paddingHorizontal: space.md,
    fontFamily: fonts.medium,
    fontSize: 16,
    letterSpacing: 1,
    color: colors.ink,
  },
});
