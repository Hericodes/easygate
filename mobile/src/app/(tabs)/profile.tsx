import Ionicons from "@expo/vector-icons/Ionicons";
import { Link, useRouter, type Href } from "expo-router";
import type { ReactNode } from "react";
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { Avatar } from "../../components/Avatar";
import { Menu, MenuRow } from "../../components/Menu";
import { SignInPrompt } from "../../components/SignInPrompt";
import { Thumb } from "../../components/Thumb";
import { Badge, Button, Card, Muted, Notice, SectionTitle, Text, Title } from "../../components/ui";
import { VerifyEmail } from "../../components/VerifyEmail";
import { useAuth } from "../../context/auth";
import { useApi } from "../../hooks/useApi";
import { useReloadOnFocus } from "../../hooks/useReloadOnFocus";
import { api } from "../../lib/api";
import { dateParts, money, monthYear, plural, soonLabel } from "../../lib/format";
import { useUnread } from "../../lib/notifications";
import { pendingScanCount } from "../../lib/offline-scan";
import { isAdmin, isOrganizer, ROLE_LABEL } from "../../lib/roles";
import type { AccountOverview, User } from "../../lib/types";
import { colors, fonts, radius, space } from "../../theme";

export default function ProfileScreen() {
  const { user } = useAuth();
  if (!user) {
    return (
      <SignInPrompt title="Join Look4Event" body="Log in to buy tickets, save events and manage your account.">
        <AboutLinks />
      </SignInPrompt>
    );
  }
  return <Profile key={user.id} user={user} />;
}

function Profile({ user }: { user: User }) {
  const router = useRouter();
  const { refreshUser, signOut } = useAuth();
  const unread = useUnread();
  // Your details and the numbers around them, again on every visit (e.g. after confirming the email in another app).
  const { data, error, refreshing, refresh, reload } = useApi(async () => {
    const [overview] = await Promise.all([api.accountOverview(), refreshUser()]);
    return overview;
  });
  useReloadOnFocus(reload);

  const organizer = isOrganizer(user);
  const stats = data?.stats;

  const logOut = async () => {
    const pending = await pendingScanCount();
    Alert.alert(
      "Log out?",
      pending
        ? `${pending} check-in${pending === 1 ? "" : "s"} made offline on this phone haven't been uploaded yet. If you log out now, they'll be lost. Connect to the internet and open the scanner first.`
        : "Tickets saved on this phone for offline use will be removed. Log in again to see them.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Log out", style: "destructive", onPress: () => void signOut() },
      ],
    );
  };

  return (
    <ScrollView
      contentContainerStyle={{ padding: space.lg, gap: space.xl, paddingBottom: space.xxl }}
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.brand} />}
    >
      {error ? <Notice tone="warning">{`Some details may be out of date: ${error}`}</Notice> : null}

      {user.id && !user.emailVerifiedAt ? (
        <Card style={{ gap: space.md, backgroundColor: colors.warningSoft, borderColor: colors.warningSoft }}>
          <View style={{ gap: 4 }}>
            <Text style={{ fontFamily: fonts.semibold, color: colors.warning }}>Confirm your email</Text>
            <Text style={{ color: colors.warning, lineHeight: 20 }}>
              You need it for free tickets, sending tickets to friends and password resets. Open the link we emailed to {user.email}.
            </Text>
          </View>
          <VerifyEmail />
        </Card>
      ) : null}

      <View style={{ gap: space.lg }}>
        <View style={styles.header}>
          <Pressable onPress={() => router.push("/edit-profile")} accessibilityRole="button" accessibilityLabel="Change your photo">
            <Avatar name={user.name} url={user.avatarUrl} size={80} />
          </Pressable>
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={styles.eyebrow}>{ROLE_LABEL[user.role] ?? user.role}</Text>
            <Title size={27} style={{ fontFamily: fonts.displayRegular }}>
              {user.name || "Your profile"}
            </Title>
            <Muted style={{ fontSize: 13 }}>{[user.email, user.campus, data ? `Joined ${monthYear(data.joinedAt)}` : ""].filter(Boolean).join(" · ")}</Muted>
          </View>
        </View>
        {user.bio ? <Text style={{ lineHeight: 21 }}>{user.bio}</Text> : null}
        {user.id ? (
          <View style={{ flexDirection: "row", gap: space.md }}>
            <Button
              title="Edit profile"
              variant="secondary"
              onPress={() => router.push("/edit-profile")}
              icon={<Ionicons name="pencil-outline" size={16} color={colors.ink} />}
              style={{ flex: 1, minHeight: 44 }}
            />
            <Button title="My tickets" onPress={() => router.navigate("/tickets")} icon={<Ionicons name="ticket-outline" size={17} color={colors.white} />} style={{ flex: 1, minHeight: 44 }} />
          </View>
        ) : null}
      </View>

      {stats ? (
        <View style={styles.stats}>
          <Stat label="Tickets bought" value={String(stats.ticketsBought)} />
          <Stat label="Upcoming" value={String(stats.upcoming)} />
          <Stat label="Events attended" value={String(stats.eventsAttended)} />
          <Stat label="Total spent" value={money(stats.totalSpentKobo)} />
        </View>
      ) : null}

      {data ? <NextEvent ticket={data.nextTicket} /> : null}

      {data ? (
        organizer ? (
          <OrganizerCard hosted={data.hosted} verified={Boolean(user.organizerVerifiedAt) || isAdmin(user)} />
        ) : data.applicationPending ? (
          <Card style={{ flexDirection: "row", gap: space.md }}>
            <Ionicons name="time-outline" size={24} color={colors.warning} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ fontFamily: fonts.semibold }}>Organizer application in review</Text>
              <Muted>An admin will look at it soon. We'll let you know in your notifications.</Muted>
            </View>
          </Card>
        ) : (
          <DarkCard>
            <Text style={styles.gold}>For organizers</Text>
            <Title size={24} style={{ color: colors.page, fontFamily: fonts.displayRegular }}>
              Hosting an event on campus?
            </Title>
            <Text style={styles.soft}>Anyone can sell tickets on Look4Event. Set up in a minute.</Text>
            <Button title="Start hosting" variant="secondary" onPress={() => router.push("/host")} style={{ marginTop: space.sm, minHeight: 44 }} />
          </DarkCard>
        )
      ) : null}

      {user.id ? (
        <Menu>
          <MenuRow href="/orders" icon="receipt-outline" title="Transactions" sub="Payments, refunds and receipts" />
          <MenuRow href="/saved" icon="heart-outline" title="Saved events" sub={data ? `${data.savedCount} saved` : undefined} />
          {data && data.doorDuty > 0 && !organizer ? <MenuRow href="/scan" icon="scan-outline" title="Door duty" sub={`${plural(data.doorDuty, "event")} to scan for`} /> : null}
          <MenuRow href="/notifications" icon="notifications-outline" title="Notifications" sub={unread ? `${unread} new` : "You're all caught up"} badge={unread} />
          {isAdmin(user) ? <MenuRow href="/admin" icon="shield-checkmark-outline" title="Admin panel" sub="Reviews, payouts, users and orders" /> : null}
          <MenuRow href={page("/help", "Help")} icon="help-circle-outline" title="Help" sub="Payments, refunds and tickets" />
        </Menu>
      ) : null}

      {user.id ? (
        <View>
          <SectionTitle>Sign-in and security</SectionTitle>
          <View style={styles.methods}>
            <Method icon={<Ionicons name="mail-outline" size={19} color={colors.ink} />} title="Email and password" sub={user.hasPassword === false ? "No password yet" : user.email} on={user.hasPassword !== false} onLabel="On" offLabel="Not set" />
            <Method
              icon={<Ionicons name="logo-google" size={18} color={colors.ink} />}
              title="Google"
              sub={user.googleLinked ? "Continue with Google works for this account" : "Continue with Google using this email to link it"}
              on={Boolean(user.googleLinked)}
              onLabel="Connected"
              offLabel="Not linked"
              line
            />
          </View>
          <Button
            title={user.hasPassword === false ? "Set a password" : "Change password"}
            variant="secondary"
            onPress={() => router.push("/change-password")}
            icon={<Ionicons name="key-outline" size={17} color={colors.ink} />}
            style={{ marginTop: space.md }}
          />
        </View>
      ) : null}

      <AboutLinks />

      <View style={{ gap: space.sm }}>
        <Button title="Log out" variant="danger" onPress={logOut} />
        {user.id ? (
          <Link href="/delete-account" style={{ alignSelf: "center", padding: space.sm }} accessibilityRole="link">
            <Text style={{ color: colors.muted, fontFamily: fonts.medium, textDecorationLine: "underline" }}>Delete my account</Text>
          </Link>
        ) : null}
      </View>
    </ScrollView>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text style={styles.eyebrow}>{label}</Text>
      <Title size={28} numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: fonts.displayRegular }}>
        {value}
      </Title>
    </View>
  );
}

function NextEvent({ ticket }: { ticket: AccountOverview["nextTicket"] }) {
  const router = useRouter();
  if (!ticket) {
    return (
      <Card style={{ gap: space.md }}>
        <View style={{ flexDirection: "row", gap: space.md }}>
          <Ionicons name="ticket-outline" size={24} color={colors.brandDark} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ fontFamily: fonts.semibold }}>No upcoming events</Text>
            <Muted>Tickets you buy show up here, ready to scan at the gate.</Muted>
          </View>
        </View>
        <Button title="Find events" variant="secondary" onPress={() => router.navigate("/explore")} style={{ minHeight: 44 }} />
      </Card>
    );
  }
  const { event } = ticket;
  const d = dateParts(event.startsAt);
  const soon = soonLabel(event.startsAt);
  return (
    <View>
      <SectionTitle>Your next event</SectionTitle>
      <Pressable
        style={({ pressed }) => [styles.next, pressed && { opacity: 0.85 }]}
        onPress={() => router.push({ pathname: "/ticket/[code]", params: { code: ticket.code } })}
        accessibilityRole="link"
        accessibilityLabel={`${event.title}, ${d.weekday} ${d.day} ${d.month}. Show ticket`}
      >
        <Thumb title={event.title} category={event.category} imageUrl={event.imageUrl} style={{ width: 104, minHeight: 130, borderRadius: radius.md }} />
        <View style={{ flex: 1, gap: 4 }}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {soon ? <Badge label={soon} tone="hot" /> : null}
            <Badge label={ticket.ticketType.name} tone="brand" />
          </View>
          <Title size={19} numberOfLines={2} style={{ marginTop: 3 }}>
            {event.title}
          </Title>
          <Muted style={{ fontSize: 13 }} numberOfLines={2}>
            {`${d.weekday}, ${d.day} ${d.month} • ${d.time}\n${event.venue}`}
          </Muted>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 5, marginTop: "auto" }}>
            <Ionicons name="qr-code-outline" size={15} color={colors.brandDark} />
            <Text style={{ color: colors.brandDark, fontFamily: fonts.semibold, fontSize: 14 }}>Show ticket</Text>
          </View>
        </View>
      </Pressable>
    </View>
  );
}

function OrganizerCard({ hosted, verified }: { hosted: number; verified: boolean }) {
  const router = useRouter();
  return (
    <DarkCard>
      <Text style={styles.gold}>{verified ? "Verified organizer" : "Organizer · not verified yet"}</Text>
      <Title size={44} style={{ color: colors.page, fontFamily: fonts.displayRegular }}>
        {hosted}
      </Title>
      <Text style={styles.soft}>{hosted === 1 ? "event created" : "events created"}</Text>
      <View style={{ flexDirection: "row", gap: space.sm, marginTop: space.sm }}>
        <Button title="Dashboard" variant="secondary" onPress={() => router.navigate("/dashboard")} style={{ flex: 1, minHeight: 44 }} />
        <Button title="New event" variant="secondary" onPress={() => router.push("/manage/new")} style={{ flex: 1, minHeight: 44 }} />
      </View>
      <View style={{ flexDirection: "row", justifyContent: "center", gap: space.xl }}>
        <DarkLink icon="scan-outline" title="Scan tickets" onPress={() => router.push("/scan")} />
        <DarkLink icon="wallet-outline" title="Payouts" onPress={() => router.push("/earnings")} />
      </View>
    </DarkCard>
  );
}

function DarkLink({ icon, title, onPress }: { icon: React.ComponentProps<typeof Ionicons>["name"]; title: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="link" style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 10 }}>
      <Ionicons name={icon} size={16} color="rgba(245,239,230,0.75)" />
      <Text style={styles.soft}>{title}</Text>
    </Pressable>
  );
}

const DarkCard = ({ children }: { children: ReactNode }) => <View style={styles.dark}>{children}</View>;

/** A way of logging in, and whether this account has it. */
function Method({ icon, title, sub, on, onLabel, offLabel, line }: { icon: ReactNode; title: string; sub: string; on: boolean; onLabel: string; offLabel: string; line?: boolean }) {
  return (
    <View style={[styles.method, line && { borderTopWidth: 1, borderTopColor: colors.line }]}>
      <View style={styles.methodIcon}>{icon}</View>
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: fonts.semibold }}>{title}</Text>
        <Muted style={{ fontSize: 13, lineHeight: 18 }}>{sub}</Muted>
      </View>
      <Badge label={on ? onLabel : offLabel} tone={on ? "success" : "info"} />
    </View>
  );
}

/** A page of the website, shown inside the app. */
const page = (path: string, title: string): Href => ({ pathname: "/web", params: { path, title } });

/** The legal pages (and help, when signed out). */
function AboutLinks() {
  const { user } = useAuth();
  return (
    <Menu>
      {user ? null : <MenuRow href="/find-events" icon="search-outline" title="Find my events" sub="Online events you registered for without an account" />}
      {user?.id ? null : <MenuRow href={page("/help", "Help")} icon="help-circle-outline" title="Help & contact" />}
      <MenuRow href={page("/about", "About")} icon="information-circle-outline" title="About Look4Event" />
      <MenuRow href={page("/refunds", "Refund policy")} icon="return-down-back-outline" title="Refund policy" />
      <MenuRow href={page("/terms", "Terms")} icon="document-text-outline" title="Terms" />
      <MenuRow href={page("/privacy", "Privacy")} icon="shield-checkmark-outline" title="Privacy" />
    </Menu>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", gap: space.lg },
  eyebrow: { color: colors.muted, fontFamily: fonts.semibold, fontSize: 11, letterSpacing: 0.9, textTransform: "uppercase" },
  stats: { flexDirection: "row", flexWrap: "wrap", columnGap: space.lg, rowGap: space.lg },
  stat: { flexGrow: 1, flexBasis: "42%", borderTopWidth: 1, borderTopColor: colors.ink, paddingTop: 10, gap: 2 },
  next: { flexDirection: "row", gap: 14, backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.line, borderRadius: radius.lg, padding: space.md },
  dark: { backgroundColor: colors.ink, borderRadius: radius.lg, padding: space.xl, gap: 6 },
  gold: { color: "#e8c99b", fontFamily: fonts.semibold, fontSize: 11, letterSpacing: 0.9, textTransform: "uppercase" },
  soft: { color: "rgba(245,239,230,0.7)", fontSize: 14, lineHeight: 20 },
  methods: { backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.line, borderRadius: radius.lg },
  method: { flexDirection: "row", alignItems: "center", gap: space.md, padding: 14 },
  methodIcon: { width: 38, height: 38, borderRadius: 11, backgroundColor: colors.sand, alignItems: "center", justifyContent: "center" },
});
