import { useRef, useState } from "react";
import { Alert, Linking, StyleSheet, View } from "react-native";
import { WebView } from "react-native-webview";
import { colors } from "../theme";
import { ErrorState, Loading } from "./ui";

type Props = {
  url: string;
  /** Asked before each page opens. Return false to stop it (and handle it yourself). */
  onOpen?: (url: string) => boolean;
  /** Told about each page that did open. */
  onPage?: (url: string) => void;
  /** Runs in every page once it has loaded. */
  script?: string;
};

/** Opens a link in the phone's browser or the app it belongs to (a bank, Zoom, email…). */
export function openOutside(url: string) {
  Linking.openURL(url).catch(() => Alert.alert("Couldn't open that", "The app for this link may not be on this phone. Try another way."));
}

/** A web page shown inside the app. */
export function WebPage({ url, onOpen, onPage, script }: Props) {
  const view = useRef<WebView<object>>(null);
  const [attempt, setAttempt] = useState(0); // a new key rebuilds the page after the phone closes it to free memory

  return (
    <WebView<object>
      key={attempt}
      ref={view}
      source={{ uri: url }}
      style={styles.page}
      // Everything reaches the check below, which sends other apps' links (bank apps, email) outside.
      originWhitelist={["*"]}
      onShouldStartLoadWithRequest={({ url: next, isTopFrame }) => {
        if (/^about:/i.test(next)) return true;
        if (!/^https?:/i.test(next)) {
          // Only what links can sensibly open; never the phone's own files or scripts.
          if (!/^(file|content|javascript|data|blob):/i.test(next)) openOutside(next);
          return false;
        }
        if (isTopFrame === false) return true; // a frame inside the page, e.g. the bank's check
        return onOpen ? onOpen(next) : true;
      }}
      onNavigationStateChange={(state) => onPage?.(state.url)}
      onOpenWindow={({ nativeEvent }) => {
        if (/^https?:/i.test(nativeEvent.targetUrl)) openOutside(nativeEvent.targetUrl);
      }}
      injectedJavaScript={script}
      startInLoadingState
      renderLoading={() => (
        <View style={styles.cover}>
          <Loading />
        </View>
      )}
      renderError={() => (
        <View style={styles.cover}>
          <ErrorState message="This page didn't load. Check your internet connection and try again." onRetry={() => view.current?.reload()} />
        </View>
      )}
      onRenderProcessGone={() => setAttempt((n) => n + 1)}
      onContentProcessDidTerminate={() => setAttempt((n) => n + 1)}
    />
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.page },
  cover: { ...StyleSheet.absoluteFill, backgroundColor: colors.page },
});
