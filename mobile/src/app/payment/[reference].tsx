import Ionicons from "@expo/vector-icons/Ionicons";
import { useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, AppState, BackHandler, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Confetti } from "../../components/Confetti";
import { WebPage } from "../../components/WebPage";
import { Button, Muted, Notice, Title } from "../../components/ui";
import { api, errorMessage } from "../../lib/api";
import { checkoutUrl } from "../../lib/checkout";
import { money, plural } from "../../lib/format";
import { isFeeReference } from "../../lib/hosting-fee";
import { isOurSite, isPaymentReturn, splitUrl } from "../../lib/links";
import { organizerApi } from "../../lib/organizer-api";
import type { HostingFee } from "../../lib/organizer-types";
import type { OrderStatusResponse } from "../../lib/types";
import { colors, space } from "../../theme";

type Order = OrderStatusResponse["order"];

const POLL_EVERY_MS = 2000;
const POLL_FOR_MS = 60_000;

/**
 * Shows the checkout (Avenz Lab's payment hub, then Paystack) inside the app. When it sends the buyer back to
 * Look4Event, the page closes and we check the order until it's paid or failed. Checking runs only while the app is
 * on screen, and each return to the app starts a fresh minute of it.
 * Organizers pay their hosting fees here too. `topUp`: for an edit, which has to be saved again after paying.
 */
export default function PaymentScreen() {
  const { reference = "", topUp } = useLocalSearchParams<{ reference: string; topUp?: string }>();
  const forHosting = isFeeReference(reference);
  const url = checkoutUrl(reference); // null if the app was restarted since: then we only check the order
  const router = useRouter();
  const navigation = useNavigation();
  const [payment, setPayment] = useState<Order | HostingFee | null>(null);
  const order = payment && "quantity" in payment ? payment : null;
  const hosting = payment && !("quantity" in payment) ? payment : null;
  const [phase, setPhase] = useState<"paying" | "checking" | "gave-up">(url ? "paying" : "checking");
  const [cancelled, setCancelled] = useState(false);
  const [host, setHost] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const deadline = useRef(Date.now() + POLL_FOR_MS);
  const returned = useRef(false);
  const headerHeight = useHeaderHeight();

  const done = payment !== null && payment.status !== "PENDING";

  const startChecking = useCallback(() => {
    deadline.current = Date.now() + POLL_FOR_MS;
    setPhase("checking");
  }, []);

  const openCheckout = useCallback(() => {
    returned.current = false;
    setError(null);
    setPhase("paying");
  }, []);

  /** The checkout is done. Our website checks the payment with Avenz Lab (or frees the seats), then we read the order. */
  const finish = useCallback(
    async (returnUrl: string) => {
      if (returned.current) return;
      returned.current = true;
      setCancelled(/[?&]status=cancelled(&|$)/.test(returnUrl));
      startChecking();
      if (!isPaymentReturn(returnUrl)) return; // the website already did it and moved on to another page
      // If this fails, the payment still gets confirmed by Avenz Lab's own message to the website.
      await fetch(returnUrl).catch(() => undefined);
    },
    [startChecking],
  );

  const confirmClose = useCallback(() => {
    const paidAlready = forHosting ? "it still counts" : "your tickets will still arrive";
    Alert.alert("Leave the payment?", `If you've already paid, ${paidAlready}. If not, you can open the payment again.`, [
      { text: "Keep paying", style: "cancel" },
      { text: "Leave", style: "destructive", onPress: startChecking },
    ]);
  }, [startChecking, forHosting]);

  // Android's back button: ask first while paying, instead of dropping the payment.
  const paying = phase === "paying" && !done;
  useEffect(() => {
    if (!paying) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      confirmClose();
      return true;
    });
    return () => sub.remove();
  }, [paying, confirmClose]);

  // While paying, a close button replaces the back arrow; afterwards the arrow comes back.
  useLayoutEffect(() => {
    navigation.setOptions({
      title: paying ? "Pay securely" : "Payment",
      headerBackVisible: !paying,
      headerLeft: paying
        ? () => (
            <Pressable onPress={confirmClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close payment" style={styles.close}>
              <Ionicons name="close" size={26} color={colors.ink} />
            </Pressable>
          )
        : undefined,
    });
  }, [navigation, paying, confirmClose]);

  // Coming back to the app restarts the checks (but leaves an open checkout alone, e.g. after approving in a bank app).
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active" && !done && !paying) startChecking();
    });
    return () => sub.remove();
  }, [done, paying, startChecking]);

  useEffect(() => {
    if (phase !== "checking" || done) return;
    let stopped = false;
    const tick = async () => {
      if (AppState.currentState !== "active") return;
      try {
        const fresh = forHosting ? (await organizerApi.fee(reference)).fee : (await api.order(reference)).order;
        if (stopped) return;
        setPayment(fresh);
        setError(null);
        if (fresh.status !== "PENDING") return;
      } catch (err) {
        if (!stopped) setError(errorMessage(err));
      }
      if (Date.now() > deadline.current) setPhase("gave-up");
    };
    void tick();
    const timer = setInterval(tick, POLL_EVERY_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [phase, done, reference, forHosting]);

  const goToTickets = () => {
    if (router.canDismiss()) router.dismissAll();
    router.navigate("/tickets");
  };

  if (paying && url) {
    return (
      <SafeAreaView style={{ flex: 1 }} edges={["bottom"]}>
        {host ? (
          <View style={styles.host}>
            <Ionicons name="lock-closed" size={12} color={colors.muted} />
            <Muted style={{ fontSize: 12 }} numberOfLines={1}>
              {host}
            </Muted>
          </View>
        ) : null}
        <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" keyboardVerticalOffset={headerHeight}>
          <WebPage
            url={url}
            onOpen={(next) => {
              if (!isPaymentReturn(next)) return true;
              void finish(next);
              return false;
            }}
            onPage={(page) => {
              // In case the phone opened our return page without asking first.
              if (isOurSite(page) && !splitUrl(page)!.path.startsWith("/checkout/")) void finish(page);
              else setHost(splitUrl(page)?.host ?? null);
            }}
          />
        </KeyboardAvoidingView>
      </SafeAreaView>
    );
  }

  const goBack = () => (router.canGoBack() ? router.back() : router.replace("/dashboard"));

  if (hosting && hosting.status !== "PENDING") {
    const paid = hosting.status === "PAID";
    return (
      <Result icon={paid ? "checkmark-circle" : "close-circle"} color={paid ? colors.accent : colors.danger} title={paid ? "Payment received" : "Payment didn't go through"}>
        <Muted style={{ textAlign: "center" }}>
          {!paid
            ? "You haven't been charged. You can try again from your event."
            : topUp
              ? `You've paid the ${money(hosting.amountKobo)}. Go back and save your changes again to finish.`
              : hosting.event.status === "APPROVED"
                ? `${hosting.event.title} is live.`
                : `${hosting.event.title} has been sent for review. We'll tell you as soon as it's live.`}
        </Muted>
        <Button title={paid && topUp ? "Back to your changes" : "Done"} onPress={goBack} />
      </Result>
    );
  }

  if (order?.status === "PAID" && order.guestPath) {
    return (
      <Result icon="checkmark-circle" color={colors.accent} title="You have a place" celebrate>
        <Muted style={{ textAlign: "center" }}>
          You're registered for {order.event.title} ({money(order.amountKobo)}). The meeting link is on your guest page, and the event is in My tickets.
        </Muted>
        <Button title="Open my guest page" onPress={() => router.replace({ pathname: "/web", params: { path: order.guestPath!, title: "Your guest page" } })} />
        <Button title="Go to My tickets" variant="ghost" onPress={goToTickets} />
      </Result>
    );
  }

  if (order?.status === "PAID") {
    return (
      <Result icon="checkmark-circle" color={colors.accent} title="You're in!" celebrate>
        <Muted style={{ textAlign: "center" }}>
          Payment confirmed: {plural(order.quantity, "ticket")} for {order.event.title} ({money(order.amountKobo)}). {order.quantity === 1 ? "It's" : "They're"} in My tickets now.
        </Muted>
        <Button title="See my tickets" onPress={goToTickets} />
      </Result>
    );
  }

  if (order && order.status !== "PENDING") {
    const refund = order.status === "REFUND_PENDING" || order.status === "REFUNDED";
    return (
      <Result
        icon={refund ? "return-down-back" : "close-circle"}
        color={refund ? colors.warning : colors.danger}
        title={
          refund ? "You're being refunded" : cancelled ? "Payment cancelled" : order.status === "EXPIRED" ? "Your seat hold ran out" : "Payment didn't go through"
        }
      >
        <Muted style={{ textAlign: "center" }}>
          {refund
            ? (order.refundReason ?? "We couldn't issue your tickets, so your payment is being refunded.") +
              (order.status === "REFUNDED" ? " The refund has been sent." : " Refunds usually take a few working days.")
            : order.status === "EXPIRED"
              ? "We hold seats for 15 minutes while you pay. You haven't been charged. Pick your tickets again to start over."
              : "You haven't been charged for any tickets. You can try again from the event page."}
        </Muted>
        <Button title="Back to the event" variant="secondary" onPress={() => router.back()} />
      </Result>
    );
  }

  const holdOpen = !order?.expiresAt || new Date(order.expiresAt).getTime() > Date.now();

  return (
    <ScrollView contentContainerStyle={{ padding: space.xl, gap: space.lg, flexGrow: 1, justifyContent: "center" }}>
      {phase === "gave-up" ? (
        <>
          <Title size={26} style={{ textAlign: "center" }}>
            Still processing
          </Title>
          <Muted style={{ textAlign: "center" }}>
            {forHosting
              ? "We haven't heard back about your payment yet. If you paid, your event moves on by itself as soon as the payment is confirmed. If you didn't finish, you can pay from your event any time."
              : "We haven't heard back about your payment yet. If you paid, your tickets will appear in My tickets as soon as the payment is confirmed. If you didn't finish paying, your seats are held until the 15 minutes run out."}
          </Muted>
          <Button title="Check again" onPress={startChecking} />
          {holdOpen && url ? <Button title="Open the payment page again" variant="secondary" onPress={openCheckout} /> : null}
          <Button title={forHosting ? "Back to your event" : "Go to My tickets"} variant="ghost" onPress={forHosting ? goBack : goToTickets} />
        </>
      ) : (
        <>
          <ActivityIndicator size="large" color={colors.brand} />
          <Title size={24} style={{ textAlign: "center" }}>
            Checking your payment…
          </Title>
          <Muted style={{ textAlign: "center" }}>
            This usually takes a few seconds. Please keep the app open.
          </Muted>
          {url ? <Button title="Open the payment page again" variant="secondary" onPress={openCheckout} /> : null}
        </>
      )}
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Muted style={{ textAlign: "center", fontSize: 12 }}>Reference: {reference}</Muted>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  close: { marginRight: space.md },
  host: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingBottom: space.sm, paddingHorizontal: space.lg },
});

function Result({
  icon,
  color,
  title,
  celebrate,
  children,
}: {
  icon: React.ComponentProps<typeof Ionicons>["name"];
  color: string;
  title: string;
  celebrate?: boolean;
  children: React.ReactNode;
}) {
  const page = (
    <ScrollView contentContainerStyle={{ padding: space.xl, gap: space.lg, flexGrow: 1, justifyContent: "center" }}>
      <View style={{ alignItems: "center" }}>
        <Ionicons name={icon} size={72} color={color} />
      </View>
      <Title size={26} style={{ textAlign: "center" }}>
        {title}
      </Title>
      {children}
    </ScrollView>
  );
  if (!celebrate) return page;
  return (
    <View style={{ flex: 1 }}>
      {page}
      <Confetti />
    </View>
  );
}
