import { Redirect, Stack, useLocalSearchParams, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useHeaderHeight } from "expo-router/react-navigation";
import { KeyboardAvoidingView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { openOutside, WebPage } from "../components/WebPage";
import { EmptyState } from "../components/ui";
import { useAuth } from "../context/auth";
import { API_URL } from "../lib/config";
import { appScreen, isOurSite, needsLogin, opensInApp, splitUrl } from "../lib/links";

/**
 * Hides the website's own header, footer and tab bar (the app has its own), and makes its links load normally so
 * they can be opened in the right place: an app screen, here, or outside.
 */
const SCRIPT = `(function () {
  if (window.__l4eApp) return;
  window.__l4eApp = true;
  var style = document.createElement("style");
  style.textContent = "body > header, body > footer, body > nav { display: none !important }";
  document.head.appendChild(style);
  window.addEventListener("click", function (e) {
    var a = e.target && e.target.closest && e.target.closest("a[href]");
    if (!a || a.target === "_blank" || a.origin !== location.origin) return;
    if (a.pathname === location.pathname && a.hash) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    location.assign(a.href);
  }, true);
})(); true;`;

/** A Look4Event website page inside the app: Help, Terms, Privacy, Refunds and guest pages. Only those: `path` can come from a link. */
export default function WebScreen() {
  const { path = "", title } = useLocalSearchParams<{ path: string; title?: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const headerHeight = useHeaderHeight();

  if (!path) return <Redirect href="/" />;
  if (!opensInApp(path)) return <EmptyState title="Page not found" body="This page can't be opened in the app." />;

  const onOpen = (url: string) => {
    if (!isOurSite(url)) {
      openOutside(url);
      return false;
    }
    const next = splitUrl(url)!.path;
    if (opensInApp(next)) return true;
    // Calendar files and downloads: the phone's browser saves them.
    if (next.startsWith("/guest/")) {
      openOutside(url);
      return false;
    }
    const screen = appScreen(url);
    if (screen === "/login" || screen === "/signup") {
      if (!user) router.push(screen);
    } else if (screen) router.push(!user && needsLogin(screen) ? "/login" : screen);
    else void WebBrowser.openBrowserAsync(url);
    return false;
  };

  return (
    <SafeAreaView style={{ flex: 1 }} edges={["bottom"]}>
      <Stack.Screen options={{ title: title || "Look4Event" }} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" keyboardVerticalOffset={headerHeight}>
        <WebPage url={`${API_URL}${path}`} onOpen={onOpen} script={SCRIPT} />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
