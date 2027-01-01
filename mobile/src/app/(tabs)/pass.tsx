import { Redirect } from "expo-router";

/** The tab bar's middle button never opens this (see _layout); a link to /pass shows your tickets. */
export default function PassScreen() {
  return <Redirect href="/tickets" />;
}
