import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { useKeepAwake } from "expo-keep-awake";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useEffect, useState } from "react";
import { Alert, KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { RefundAsk } from "../../components/RefundAsk";
import { Button, Card, EmptyState, ErrorState, Field, Loading, Muted, Notice, Text, Title } from "../../components/ui";
import { useAuth } from "../../context/auth";
import { useApi } from "../../hooks/useApi";
import { api, ApiError, errorMessage } from "../../lib/api";
import { dateParts, eventDate, shortDate } from "../../lib/format";
import { saveTicketPicture } from "../../lib/save-ticket";
import { cachedTicket, loadTickets, ticketStatus } from "../../lib/tickets";
import type { Ticket, TicketPage } from "../../lib/types";
import { colors, fonts, radius, space } from "../../theme";

type Shown = Omit<Ticket, "id" | "eventId" | "orderId"> & Partial<NonNullable<TicketPage["ticket"]>>;

export default function TicketScreen() {
  // Keeps the screen on while the QR is shown at the gate.
  useKeepAwake();
  const { code = "" } = useLocalSearchParams<{ code: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const headerHeight = useHeaderHeight();
  // The copy on this phone shows at once (and works with no signal); then how the ticket stands now.
  const [saved, setSaved] = useState<Ticket | null>();
  useEffect(() => {
    void cachedTicket(code).then(setSaved);
  }, [code]);
  const { data: page, error, reload } = useApi(
    () =>
      api.ticket(code).catch((err: unknown) => {
        if (err instanceof ApiError && err.status === 404) return { missing: true as const };
        throw err;
      }),
    [code],
  );

  if (page && "missing" in page) {
    return <EmptyState title="Ticket not found" body="It isn't in this account. Pull down on My tickets to refresh the list." />;
  }
  if (page?.sent) {
    return (
      <EmptyState
        title="You sent this ticket"
        body={`Your ${page.sent.title} ticket now belongs to ${page.sent.to}. Its old QR code no longer works.`}
        action={<Button title="My tickets" onPress={() => router.navigate("/tickets")} />}
      />
    );
  }
  const ticket: Shown | null | undefined = page?.ticket ?? saved;
  if (!ticket) {
    if (error && saved === null) return <ErrorState message={error} onRetry={reload} />;
    return <Loading />;
  }

  const status = ticketStatus(ticket);
  const valid = status === "valid";
  const { event, order } = ticket;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" keyboardVerticalOffset={headerHeight}>
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: space.xxl }} keyboardShouldPersistTaps="handled">
        {status === "refunded" ? (
          <Notice tone="danger">{`This ticket was refunded or cancelled and no longer works.${ticket.refundReason ? ` ${ticket.refundReason}.` : ""}`}</Notice>
        ) : null}

        <FullTicket ticket={ticket} holder={ticket.holder ?? user?.name ?? ""} />

        <View style={{ flexDirection: "row", gap: space.md }}>
          {valid ? <SaveButton code={ticket.code} /> : null}
          <Button title="View event" variant="secondary" onPress={() => router.push({ pathname: "/event/[slug]", params: { slug: event.slug } })} style={{ flex: 1 }} />
        </View>

        {valid ? (
          <>
            <Muted style={{ textAlign: "center", fontSize: 13 }}>Turn your screen brightness up at the gate. The app and a saved picture both work without data.</Muted>
            <SendToFriend code={ticket.code} title={event.title} />
          </>
        ) : null}

        {valid && order?.refundAskStatus === "PENDING" ? (
          <Notice tone="warning">You asked for a refund. We'll email you our answer; this ticket keeps working until then.</Notice>
        ) : null}
        {valid && order?.refundAskStatus === "DECLINED" ? (
          <Notice>{`Your refund request was declined${order.refundAskNote ? `: ${order.refundAskNote}` : "."} You can still send the ticket to a friend.`}</Notice>
        ) : null}
        {valid && order?.canAskForRefund ? (
          <RefundAsk reference={order.reference} amountKobo={order.amountKobo} quantity={order.quantity} onSent={reload} />
        ) : null}

        <Muted style={{ textAlign: "center", fontSize: 12 }}>Got this ticket on {shortDate(ticket.createdAt)}</Muted>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/** The ticket itself, like the website's: event, holder, type and the QR code the scanner reads. */
function FullTicket({ ticket, holder }: { ticket: Shown; holder: string }) {
  const [big, setBig] = useState(false);
  const { width } = useWindowDimensions();
  const d = dateParts(ticket.event.startsAt);
  const status = ticketStatus(ticket);
  const used = ticket.checkedInAt;
  return (
    <View>
      <View style={styles.top}>
        <View style={styles.between}>
          <Text style={styles.admit}>Look4Event · Admit one</Text>
          <Ionicons name="ticket-outline" size={19} color="rgba(245,239,230,0.6)" />
        </View>
        <Title size={28} style={{ color: colors.page, fontFamily: fonts.displayRegular }}>
          {ticket.event.title}
        </Title>
        <View style={{ flexDirection: "row", gap: space.lg }}>
          <Detail label="Date" value={`${d.weekday}, ${d.day} ${d.month} ${d.year}`} />
          <Detail label="Time" value={d.time} />
        </View>
        <Detail label="Venue" value={ticket.event.venue} />
      </View>

      <View style={styles.tear}>
        <View style={[styles.notch, { left: -11 }]} />
        <View style={styles.dashes}>
          {Array.from({ length: 22 }, (_, i) => (
            <View key={i} style={styles.dash} />
          ))}
        </View>
        <View style={[styles.notch, { right: -11 }]} />
      </View>

      <View style={styles.bottom}>
        <View style={[styles.between, { alignItems: "flex-start" }]}>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>Ticket holder</Text>
            <Text style={styles.value} numberOfLines={1}>
              {holder}
            </Text>
          </View>
          <View style={{ flex: 1, alignItems: "flex-end" }}>
            <Text style={styles.label}>Ticket type</Text>
            <Text style={styles.value} numberOfLines={1}>
              {ticket.ticketType.name}
            </Text>
          </View>
        </View>

        <Pressable onPress={() => setBig(true)} style={styles.qrBox} accessibilityRole="imagebutton" accessibilityLabel={`QR code for ticket ${ticket.code}. Opens full screen`}>
          <View>
            <Image source={{ uri: ticket.qr }} style={[styles.qr, status !== "valid" && { opacity: 0.2 }]} contentFit="contain" />
            {used ? (
              <View style={styles.stampBox}>
                <Text style={styles.stamp}>Used</Text>
              </View>
            ) : null}
          </View>
          {status === "valid" ? <Muted style={{ fontSize: 12 }}>Tap to enlarge</Muted> : null}
        </Pressable>

        <Text style={styles.code} selectable>
          {ticket.code}
        </Text>
        <Muted style={{ textAlign: "center", fontSize: 12 }}>Ticket reference</Muted>
        <View style={[styles.status, status === "valid" ? { backgroundColor: colors.accentSoft } : status === "refunded" ? { backgroundColor: colors.dangerSoft } : null]}>
          {status === "valid" ? <Ionicons name="checkmark-circle" size={16} color={colors.accent} /> : null}
          <Text style={{ fontFamily: fonts.semibold, fontSize: 14, color: status === "valid" ? colors.accent : status === "refunded" ? colors.danger : colors.muted }}>
            {status === "valid" ? "Valid · ready to scan" : status === "used" ? `Used · scanned ${eventDate(used!)}` : status === "refunded" ? "No longer works" : "This event has ended"}
          </Text>
        </View>
      </View>

      <Modal visible={big} animationType="fade" onRequestClose={() => setBig(false)} statusBarTranslucent navigationBarTranslucent>
        <Pressable style={styles.full} onPress={() => setBig(false)} accessibilityRole="button" accessibilityLabel="Close">
          <Title size={22} style={{ textAlign: "center" }}>
            {ticket.event.title}
          </Title>
          <Image source={{ uri: ticket.qr }} style={{ width: Math.min(width - 40, 380), height: Math.min(width - 40, 380) }} contentFit="contain" accessibilityLabel="Ticket QR code" />
          <Text style={[styles.code, { fontSize: 22 }]}>{ticket.code}</Text>
          <Muted style={{ textAlign: "center" }}>{used ? "This ticket has already been used." : "Turn your screen brightness up for a faster scan."}</Muted>
          <View style={styles.close}>
            <Ionicons name="close" size={18} color={colors.ink} />
            <Text style={{ fontFamily: fonts.semibold }}>Close</Text>
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexShrink: 1, minWidth: 110 }}>
      <Text style={[styles.label, { color: "rgba(245,239,230,0.55)" }]}>{label}</Text>
      <Text style={[styles.value, { color: colors.page }]}>{value}</Text>
    </View>
  );
}

/** Saves a picture of the ticket in the phone's photos. */
function SaveButton({ code }: { code: string }) {
  const [state, setState] = useState<"idle" | "busy" | "saved">("idle");
  const save = async () => {
    setState("busy");
    try {
      await saveTicketPicture(code);
      setState("saved");
    } catch (err) {
      setState("idle");
      Alert.alert("Couldn't save your ticket", errorMessage(err));
    }
  };
  return (
    <Button
      title={state === "saved" ? "Saved to photos" : "Save to phone"}
      onPress={save}
      loading={state === "busy"}
      icon={<Ionicons name={state === "saved" ? "checkmark" : "download-outline"} size={18} color={colors.white} />}
      style={{ flex: 1 }}
    />
  );
}

/** Moves the ticket to a friend's account, after asking once more. */
function SendToFriend({ code, title }: { code: string; title: string }) {
  const router = useRouter();
  const [step, setStep] = useState<"idle" | "email" | "confirm">("idle");
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async () => {
    setSending(true);
    setError(null);
    try {
      const { to } = await api.transferTicket(code, email.trim());
      await loadTickets().catch(() => undefined); // refresh the saved copy
      Alert.alert("Ticket sent", `${to} has your ticket now, in their My tickets. We emailed them too.`);
      if (router.canGoBack()) router.back();
      else router.replace("/tickets");
    } catch (err) {
      setError(errorMessage(err));
      setStep("email");
    } finally {
      setSending(false);
    }
  };

  if (step === "idle") {
    return <Button title="Send to a friend" variant="secondary" onPress={() => setStep("email")} icon={<Ionicons name="paper-plane-outline" size={17} color={colors.ink} />} />;
  }
  return (
    <Card style={{ gap: space.md }}>
      <Text style={{ fontFamily: fonts.semibold, fontSize: 16 }}>Send this ticket to a friend</Text>
      {step === "email" ? (
        <>
          <Muted>They need a Look4Event account. The ticket moves to them with a new QR code, and yours stops working.</Muted>
          {error ? <Notice tone="danger">{error}</Notice> : null}
          <Field label="Your friend's email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="off" />
          <Button title="Continue" onPress={() => (email.includes("@") ? setStep("confirm") : setError("Enter your friend's email address."))} />
          <Button title="Cancel" variant="ghost" onPress={() => setStep("idle")} />
        </>
      ) : (
        <>
          <Notice tone="warning">{`Send your ${title} ticket to ${email.trim()}? You can't undo this.`}</Notice>
          <Button title="Yes, send it" onPress={send} loading={sending} />
          <Button title="Back" variant="ghost" onPress={() => setStep("email")} disabled={sending} />
        </>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  between: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.lg },
  top: { backgroundColor: colors.ink, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, padding: space.xl, paddingBottom: 18, gap: 14 },
  admit: { color: "rgba(245,239,230,0.6)", fontFamily: fonts.semibold, fontSize: 11, letterSpacing: 1.8, textTransform: "uppercase" },
  label: { color: colors.muted, fontFamily: fonts.semibold, fontSize: 11, letterSpacing: 0.9, textTransform: "uppercase" },
  value: { fontFamily: fonts.semibold, marginTop: 2 },
  tear: { height: 22, justifyContent: "center", backgroundColor: colors.paper, borderTopWidth: 11, borderTopColor: colors.ink, overflow: "visible" },
  notch: { position: "absolute", top: -11, width: 22, height: 22, borderRadius: 11, backgroundColor: colors.page },
  dashes: { position: "absolute", left: 20, right: 20, top: -1, flexDirection: "row", justifyContent: "space-between" },
  dash: { width: 7, height: 2, backgroundColor: "#d9cdbb" },
  bottom: {
    backgroundColor: colors.paper,
    borderBottomLeftRadius: radius.xl,
    borderBottomRightRadius: radius.xl,
    borderWidth: 1,
    borderTopWidth: 0,
    borderColor: colors.line,
    padding: space.xl,
    paddingTop: space.md,
  },
  qrBox: { alignItems: "center", gap: 8, marginTop: 20, paddingVertical: 18, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.white },
  qr: { width: 230, height: 230 },
  stampBox: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center" },
  stamp: {
    color: colors.danger,
    fontFamily: fonts.bold,
    fontSize: 30,
    letterSpacing: 3,
    textTransform: "uppercase",
    borderWidth: 3,
    borderColor: colors.danger,
    borderRadius: radius.sm,
    paddingHorizontal: 16,
    paddingVertical: 4,
    transform: [{ rotate: "-12deg" }],
  },
  code: { textAlign: "center", fontFamily: fonts.bold, fontSize: 18, letterSpacing: 2.5, marginTop: 18 },
  status: { flexDirection: "row", alignItems: "center", alignSelf: "center", gap: 6, marginTop: 14, borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 7, backgroundColor: colors.sand },
  full: { flex: 1, backgroundColor: colors.white, alignItems: "center", justifyContent: "center", gap: 18, padding: 20 },
  close: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: colors.sand, borderRadius: radius.pill, paddingHorizontal: 18, paddingVertical: 11 },
});
