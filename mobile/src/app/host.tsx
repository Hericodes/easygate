import Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { FormScreen } from "../components/FormScreen";
import { Button, Card, Field, Muted, Notice, Text, Title } from "../components/ui";
import { VerifyEmail } from "../components/VerifyEmail";
import { useAuth } from "../context/auth";
import { useAction } from "../hooks/useAction";
import { money } from "../lib/format";
import { FREE_EVENT_FEE_KOBO } from "../lib/hosting-fee";
import { organizerApi } from "../lib/organizer-api";
import { isAdmin, isOrganizer } from "../lib/roles";
import { colors, fonts, radius, space } from "../theme";

const PERKS = [
  { icon: "card-outline", title: "Sell tickets online", text: "Students pay online at a secure checkout run by Avenz Lab, our payment partner." },
  { icon: "shield-checkmark-outline", title: "No fake tickets", text: "Every ticket has a unique QR code that works only once." },
  { icon: "scan-outline", title: "Scan at the gate", text: "Check guests in with your phone camera." },
  { icon: "trending-up-outline", title: "Track sales live", text: "See tickets sold, revenue and attendance in your dashboard." },
] as const;

/** What hosting on Look4Event is, and the short form that makes you an organizer straight away. */
export default function HostScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const verified = Boolean(user?.organizerVerifiedAt) || isAdmin(user);

  return (
    <FormScreen>
      <View style={{ gap: space.md }}>
        <Title size={34} style={{ fontFamily: fonts.displayRegular }}>
          Host your event on <Text style={styles.italic}>Look4Event.</Text>
        </Title>
        <Muted style={{ fontSize: 15, lineHeight: 22 }}>
          Anyone can host on Look4Event. Tell us who you are and create your first event straight away. Our team checks each event before it goes live, until we've verified you; verified organizers publish instantly and get a Verified badge. We verify you before your first payout.
        </Muted>
        <Muted>{`Free events cost ${money(FREE_EVENT_FEE_KOBO)} to submit.`}</Muted>
      </View>

      {!user ? (
        <Card style={{ gap: space.md }}>
          <Title size={22}>First, create a free account</Title>
          <Muted>You'll host with your Look4Event account.</Muted>
          <Button title="Sign up" onPress={() => router.push("/signup")} />
          <Button title="I have an account" variant="secondary" onPress={() => router.push("/login")} />
        </Card>
      ) : !user.id ? (
        <Notice tone="warning">You're offline. Connect to the internet to start hosting.</Notice>
      ) : isOrganizer(user) ? (
        <Card style={{ gap: space.md }}>
          <Ionicons name="checkmark-circle" size={30} color={colors.accent} />
          <Title size={22}>{verified ? "You're a verified organizer" : "You can host events"}</Title>
          <Muted>{verified ? "Your events go live as soon as you publish them." : "Our team checks each of your events before it goes live. We'll verify you before your first payout."}</Muted>
          <Button title="Create an event" onPress={() => router.push("/manage/new")} />
          <Button title="Go to dashboard" variant="secondary" onPress={() => router.navigate("/dashboard")} />
        </Card>
      ) : !user.emailVerifiedAt ? (
        <Card style={{ gap: space.md }}>
          <Title size={22}>Confirm your email first</Title>
          <Muted>{`You need a confirmed email to host events. Open the link we emailed to ${user.email}.`}</Muted>
          <VerifyEmail />
        </Card>
      ) : (
        <StartHosting />
      )}

      <View style={styles.perks}>
        {PERKS.map(({ icon, title, text }) => (
          <View key={title} style={styles.perk}>
            <Ionicons name={icon} size={22} color={colors.brandDark} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ fontFamily: fonts.semibold }}>{title}</Text>
              <Muted style={{ fontSize: 13 }}>{text}</Muted>
            </View>
          </View>
        ))}
      </View>
    </FormScreen>
  );
}

function StartHosting() {
  const router = useRouter();
  const { refreshUser } = useAuth();
  const action = useAction();
  const [orgName, setOrgName] = useState("");
  const [phone, setPhone] = useState("");
  const [eventTypes, setEventTypes] = useState("");
  const [socialHandle, setSocialHandle] = useState("");
  const [message, setMessage] = useState("");
  const busy = action.busy !== null;

  const start = () =>
    action.run("start", async () => {
      await organizerApi.startHosting({ orgName, phone, eventTypes, socialHandle, message });
      await refreshUser();
      router.replace("/manage/new");
    });

  return (
    <Card style={{ gap: space.lg }}>
      <View style={{ gap: 3 }}>
        <Title size={22}>Start hosting</Title>
        <Muted>Takes a minute. You can create your event right after.</Muted>
      </View>
      <Field label="Club / association / brand name" value={orgName} onChangeText={setOrgName} maxLength={80} placeholder="e.g. OOU Law Students' Society" editable={!busy} />
      <Field label="Phone (WhatsApp)" value={phone} onChangeText={setPhone} maxLength={16} keyboardType="phone-pad" autoComplete="tel" placeholder="0803 123 4567" editable={!busy} />
      <Field label="What events will you host?" value={eventTypes} onChangeText={setEventTypes} maxLength={200} placeholder="e.g. Faculty dinner, departmental week, parties" editable={!busy} />
      <Field label="Instagram / X handle (optional)" value={socialHandle} onChangeText={setSocialHandle} maxLength={100} placeholder="@yourhandle" autoCapitalize="none" autoCorrect={false} editable={!busy} />
      <Field
        label="Anything else? (optional)"
        value={message}
        onChangeText={setMessage}
        maxLength={1000}
        multiline
        placeholder="Past events you've organized, who you are…"
        style={{ minHeight: 90, paddingTop: 12, textAlignVertical: "top" }}
        editable={!busy}
      />
      {action.error ? <Notice tone="danger">{action.error}</Notice> : null}
      <Button title="Start hosting" onPress={() => void start()} loading={busy} disabled={!orgName.trim() || !phone.trim() || !eventTypes.trim()} />
    </Card>
  );
}

const styles = StyleSheet.create({
  italic: { fontFamily: fonts.displayItalic, fontSize: 34, color: colors.brandDark },
  perks: { gap: space.lg, borderRadius: radius.lg, backgroundColor: colors.sand, padding: space.lg },
  perk: { flexDirection: "row", gap: space.md },
});
