import Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useAuth } from "../context/auth";
import { api, errorMessage } from "../lib/api";
import { rememberCheckout } from "../lib/checkout";
import { API_URL } from "../lib/config";
import { money } from "../lib/format";
import { buyerPrice } from "../lib/pricing";
import type { GuestTicketType, RegistrationState } from "../lib/types";
import { colors, fonts, radius, space } from "../theme";
import { Button, Card, Field, Muted, Notice, Text, Title } from "./ui";
import { VerifyEmail } from "./VerifyEmail";

const CLOSED: Record<Exclude<RegistrationState, "open">, [string, string]> = {
  cancelled: ["Registration", "This event was cancelled."],
  ended: ["Registration", "This event has ended."],
  closed: ["Registration has closed", "The organizer isn't taking new guests any more."],
  full: ["Registration is full", "Every place has been taken. Ask the organizer if more open up."],
};

/** Opens a guest's own page (meeting link, files) for a private or code-only event. */
export function useGuestPage() {
  const router = useRouter();
  return (path: string) => router.push({ pathname: "/web", params: { path, title: "Your guest page" } });
}

/**
 * Registering for a private (invite link) or code-only event, as on the website. Logged in: one tap. Not logged in:
 * name and email, no account needed, unless the organizer asks for one. Paid places need an account.
 */
export function GuestRegister({
  entry,
  state,
  ticketTypes,
  organizerName,
  needsAccount,
  defaultEmail = "",
  onRegistered,
}: {
  entry: { invite: string } | { slug: string; code?: string };
  state: RegistrationState;
  ticketTypes: GuestTicketType[];
  organizerName: string;
  needsAccount: boolean;
  defaultEmail?: string;
  /** Something changed (registered, or a payment started): load the page again. */
  onRegistered: () => void;
}) {
  const router = useRouter();
  const openGuestPage = useGuestPage();
  const { user } = useAuth();
  const byInvite = "invite" in entry;
  const [code, setCode] = useState(byInvite ? "" : (entry.code ?? "").toUpperCase());
  const [codeOk, setCodeOk] = useState(byInvite);
  const [typeId, setTypeId] = useState(ticketTypes.find((t) => t.left > 0)?.id ?? null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState(defaultEmail);
  const [phone, setPhone] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (state !== "open") {
    return (
      <Card>
        <Title size={20}>{CLOSED[state][0]}</Title>
        <Muted style={{ marginTop: 4 }}>{CLOSED[state][1]}</Muted>
      </Card>
    );
  }

  const chosen = ticketTypes.find((t) => t.id === typeId) ?? null;
  const paid = ticketTypes.some((t) => t.priceKobo > 0);
  const total = chosen ? buyerPrice(chosen.priceKobo) : 0;

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const checkCode = () =>
    run(async () => {
      if (byInvite) return;
      if (!code.trim()) throw new Error("Enter your access code");
      await api.checkAccessCode(entry.slug, code.trim());
      setCodeOk(true);
    });

  const register = () =>
    run(async () => {
      if (!user && name.trim().length < 2) throw new Error("Enter your full name");
      if (!user && !/^\S+@\S+\.\S+$/.test(email.trim())) throw new Error("Enter a valid email address");
      const result = await api.register({
        ...(byInvite ? { invite: entry.invite } : { slug: entry.slug, code: code.trim() }),
        ticketTypeId: typeId,
        ...(user ? {} : { name: name.trim(), email: email.trim(), phone: phone.trim() || null }),
      });
      if (result.payUrl && result.reference) {
        rememberCheckout(result.reference, result.payUrl.startsWith("/") ? API_URL + result.payUrl : result.payUrl);
        router.push({ pathname: "/payment/[reference]", params: { reference: result.reference } });
      } else if (result.guestPath) openGuestPage(result.guestPath);
      else return setSentTo(result.email ?? email.trim());
      onRegistered();
    });

  const logIn = (
    <View style={{ gap: space.sm, marginTop: space.md }}>
      <Button title={paid ? "Log in to pay" : "Log in"} onPress={() => router.push("/login")} />
      <Button title="Create an account" variant="secondary" onPress={() => router.push("/signup")} />
    </View>
  );

  if (needsAccount && !user && !paid) {
    return (
      <Card>
        <Title size={20}>Log in to register</Title>
        <Muted style={{ marginTop: 4 }}>{organizerName} asks guests to register with a Look4Event account. It's free, and the event then shows in My tickets.</Muted>
        {logIn}
      </Card>
    );
  }

  if (needsAccount && user && !user.emailVerifiedAt) {
    return (
      <Card style={{ gap: space.md }}>
        <View>
          <Title size={20}>Confirm your email to register</Title>
          <Muted style={{ marginTop: 4 }}>{organizerName} asks guests to register with a confirmed email.</Muted>
        </View>
        <VerifyEmail />
      </Card>
    );
  }

  if (sentTo) {
    return (
      <Card>
        <Ionicons name="mail-outline" size={28} color={colors.brandDark} />
        <Title size={20} style={{ marginTop: space.sm }}>
          Check your email
        </Title>
        <Muted style={{ marginTop: 4 }}>We've sent the guest link to {sentTo}. It can take a minute; check your spam folder too.</Muted>
      </Card>
    );
  }

  const lostLink = (
    <Pressable onPress={() => router.push("/find-events")} accessibilityRole="link" hitSlop={8}>
      <Muted style={{ textAlign: "center" }}>
        Already registered? <Text style={styles.link}>Get your guest link</Text>
      </Muted>
    </Pressable>
  );

  if (!codeOk) {
    return (
      <Card style={{ gap: space.md }}>
        <View>
          <Title size={20}>Register</Title>
          <Muted style={{ marginTop: 4 }}>You need an access code from the organizer to register.</Muted>
        </View>
        <Field
          label="Access code"
          value={code}
          onChangeText={(t) => setCode(t.toUpperCase())}
          placeholder="e.g. TEAM2027"
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={40}
          returnKeyType="done"
          onSubmitEditing={checkCode}
          error={error}
        />
        <Button title="Continue" onPress={checkCode} loading={busy} />
        {lostLink}
      </Card>
    );
  }

  return (
    <Card style={{ gap: space.md }}>
      <View>
        <Title size={20}>{paid ? "Get your place" : "Register"}</Title>
        {byInvite ? (
          <Muted style={{ marginTop: 4 }}>
            {paid
              ? "Pay for your place and you'll get the meeting link straight after."
              : user
                ? "One tap and you're in. It shows in My tickets."
                : "No account needed. You'll get the meeting link straight after."}
          </Muted>
        ) : (
          <View style={styles.codeOk}>
            <Ionicons name="checkmark-circle" size={17} color={colors.accent} />
            <Text style={{ color: colors.accent, fontSize: 14 }}>
              Code <Text style={{ color: colors.accent, fontFamily: fonts.bold }}>{code.trim()}</Text> accepted
            </Text>
            <Pressable onPress={() => setCodeOk(false)} hitSlop={10} accessibilityRole="button">
              <Muted style={{ fontSize: 13, textDecorationLine: "underline" }}>Change</Muted>
            </Pressable>
          </View>
        )}
      </View>

      {ticketTypes.length > 1
        ? ticketTypes.map((t) => (
            <Pressable
              key={t.id}
              onPress={() => setTypeId(t.id)}
              disabled={t.left <= 0}
              accessibilityRole="radio"
              accessibilityState={{ selected: t.id === typeId, disabled: t.left <= 0 }}
              style={[styles.type, t.id === typeId && { borderColor: colors.brand, backgroundColor: colors.brandSoft }, t.left <= 0 && { opacity: 0.5 }]}
            >
              <Ionicons name={t.id === typeId ? "radio-button-on" : "radio-button-off"} size={20} color={t.id === typeId ? colors.brand : colors.muted} />
              <Text style={{ flex: 1, fontFamily: fonts.semibold }}>{t.name}</Text>
              <Muted>{t.left <= 0 ? "Full" : t.priceKobo > 0 ? money(buyerPrice(t.priceKobo)) : "Free"}</Muted>
            </Pressable>
          ))
        : null}

      {paid && chosen ? (
        <View style={styles.sums}>
          <Sum label={`1 × ${chosen.name}`} value={money(chosen.priceKobo)} />
          <Sum label="Service fee" value={money(total - chosen.priceKobo)} />
          <Sum label="Total" value={money(total)} bold />
        </View>
      ) : null}

      {user ? (
        <View style={[styles.sums, { flexDirection: "row", alignItems: "center", gap: space.md }]}>
          <Ionicons name="person-circle-outline" size={30} color={colors.brandDark} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: fonts.semibold }} numberOfLines={1}>
              {user.name}
            </Text>
            <Muted style={{ fontSize: 13 }} numberOfLines={1}>
              {user.email}
            </Muted>
          </View>
        </View>
      ) : paid ? (
        <View>
          <Muted>Log in to pay, so your place, receipt and any refund stay with you. An account is free.</Muted>
          {logIn}
        </View>
      ) : (
        <>
          <Field label="Full name" value={name} onChangeText={setName} autoComplete="name" maxLength={100} />
          <Field
            label="Email"
            value={email}
            onChangeText={setEmail}
            autoComplete="email"
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={200}
            hint="We send your guest link here."
          />
          <Field label="Phone (optional)" value={phone} onChangeText={setPhone} autoComplete="tel" keyboardType="phone-pad" maxLength={30} />
        </>
      )}

      {error ? <Notice tone="danger">{error}</Notice> : null}
      {user || !paid ? <Button title={paid ? `Pay ${money(total)}` : "Register"} onPress={register} loading={busy} disabled={!typeId} /> : null}
      {!user && !paid ? (
        <View style={{ gap: 6 }}>
          {lostLink}
          <Pressable onPress={() => router.push("/login")} accessibilityRole="link" hitSlop={8}>
            <Muted style={{ textAlign: "center" }}>
              Have an account? <Text style={styles.link}>Log in to register in one tap</Text>
            </Muted>
          </Pressable>
        </View>
      ) : null}
      <Muted style={{ fontSize: 12, lineHeight: 17 }}>
        Your name{user ? " and email" : ", email and phone"} go to {organizerName}, the organizer, to manage the guest list and contact you about this event. Other
        guests can't see them.
      </Muted>
    </Card>
  );
}

function Sum({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  const style = bold ? { fontFamily: fonts.semibold } : { color: colors.muted, fontSize: 14 };
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", gap: space.md }}>
      <Text style={[{ flex: 1 }, style]}>{label}</Text>
      <Text style={style}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  codeOk: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 4 },
  type: { flexDirection: "row", alignItems: "center", gap: space.sm, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, padding: space.md },
  sums: { gap: 6, backgroundColor: colors.page, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, padding: space.md },
  link: { color: colors.brandDark, fontFamily: fonts.semibold, textDecorationLine: "underline", fontSize: 14 },
});
