import { Image } from "expo-image";
import { useKeepAwake } from "expo-keep-awake";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useState } from "react";
import { Alert, KeyboardAvoidingView, ScrollView, StyleSheet, View } from "react-native";
import { Badge, Button, Card, EmptyState, Field, Loading, Muted, Notice, Text, Title } from "../../components/ui";
import { useApi } from "../../hooks/useApi";
import { api, errorMessage } from "../../lib/api";
import { eventDate, shortDate } from "../../lib/format";
import { cachedTicket, loadTickets, STATUS_LABEL, ticketStatus } from "../../lib/tickets";
import { colors, fonts, radius, space } from "../../theme";

export default function TicketScreen() {
  // Keeps the screen on while the QR is shown at the gate.
  useKeepAwake();
  const { code = "" } = useLocalSearchParams<{ code: string }>();
  const router = useRouter();
  const headerHeight = useHeaderHeight();
  const { data: ticket, loading } = useApi(async () => {
    // The tickets tab saves a copy, so this works with no signal.
    const saved = await cachedTicket(code);
    if (saved) return saved;
    const { tickets } = await loadTickets();
    return tickets.find((t) => t.code === code) ?? null;
  }, [code]);

  const [step, setStep] = useState<"idle" | "email" | "confirm">("idle");
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (loading) return <Loading />;
  if (!ticket) {
    return <EmptyState title="Ticket not found" body="It may have been sent to someone else. Pull down on My tickets to refresh." />;
  }

  const status = ticketStatus(ticket);
  const s = STATUS_LABEL[status];

  const send = async () => {
    setSending(true);
    setError(null);
    try {
      const { to } = await api.transferTicket(ticket.code, email.trim());
      await loadTickets().catch(() => undefined); // refresh the saved copy
      Alert.alert("Ticket sent", `${to} has your ticket now. It's in their Look4Event account.`);
      router.back();
    } catch (err) {
      setError(errorMessage(err));
      setStep("email");
    } finally {
      setSending(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" keyboardVerticalOffset={headerHeight}>
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg }} keyboardShouldPersistTaps="handled">
        <Card style={{ alignItems: "center", gap: space.md, paddingVertical: space.xl }}>
          <Title size={22} style={{ textAlign: "center" }}>
            {ticket.event.title}
          </Title>
          <Muted style={{ textAlign: "center" }}>
            {eventDate(ticket.event.startsAt)}
            {"\n"}
            {ticket.event.venue}
          </Muted>
          <View style={[styles.qrWrap, status !== "valid" && { opacity: 0.25 }]}>
            <Image source={{ uri: ticket.qr }} style={styles.qr} contentFit="contain" accessibilityLabel="Ticket QR code" />
          </View>
          <Text style={styles.code} selectable>
            {ticket.code}
          </Text>
          <View style={{ flexDirection: "row", gap: space.sm, alignItems: "center" }}>
            <Badge label={s.label} tone={s.tone} />
            <Muted>{ticket.ticketType.name}</Muted>
          </View>
          {status === "valid" ? (
            <Muted style={{ textAlign: "center", fontSize: 13 }}>
              Show this at the door. Turn your screen brightness up so it scans first time.
            </Muted>
          ) : status === "used" && ticket.checkedInAt ? (
            <Muted style={{ textAlign: "center", fontSize: 13 }}>Scanned in on {eventDate(ticket.checkedInAt)}.</Muted>
          ) : status === "refunded" ? (
            <Muted style={{ textAlign: "center", fontSize: 13 }}>This ticket was refunded or cancelled and can't be used.</Muted>
          ) : null}
        </Card>

        {status === "valid" ? (
          <Card style={{ gap: space.md }}>
            <Text style={{ fontFamily: fonts.semibold, fontSize: 16 }}>Send to a friend</Text>
            {step === "idle" ? (
              <>
                <Muted>Can't go? Send this ticket to a friend's Look4Event account. This QR code stops working once it's sent.</Muted>
                <Button title="Send to a friend" variant="secondary" onPress={() => setStep("email")} />
              </>
            ) : step === "email" ? (
              <>
                {error ? <Notice tone="danger">{error}</Notice> : null}
                <Field
                  label="Your friend's email"
                  value={email}
                  onChangeText={setEmail}
                  autoCapitalize="none"
                  keyboardType="email-address"
                  autoComplete="email"
                  hint="They need a Look4Event account with this email."
                />
                <Button
                  title="Continue"
                  onPress={() => (email.includes("@") ? setStep("confirm") : setError("Enter your friend's email address."))}
                />
                <Button title="Cancel" variant="ghost" onPress={() => setStep("idle")} />
              </>
            ) : (
              <>
                <Notice tone="warning">
                  {`Send your ${ticket.ticketType.name} ticket to ${email.trim()}? It moves to their account straight away, and this QR code stops working. You can't undo this.`}
                </Notice>
                <Button title="Yes, send it" onPress={send} loading={sending} />
                <Button title="Go back" variant="ghost" onPress={() => setStep("email")} disabled={sending} />
              </>
            )}
          </Card>
        ) : null}

        <Muted style={{ textAlign: "center", fontSize: 12 }}>Got this ticket on {shortDate(ticket.createdAt)}</Muted>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  qrWrap: { backgroundColor: colors.white, borderRadius: radius.lg, padding: space.md, borderWidth: 1, borderColor: colors.line },
  qr: { width: 260, height: 260 },
  code: { fontFamily: fonts.semibold, fontSize: 18, letterSpacing: 1.5 },
});
