import { useRouter } from "expo-router";
import type { ReactNode } from "react";
import { ScrollView, View } from "react-native";
import { space } from "../theme";
import { Button, Muted, Title } from "./ui";

/** What signed-out people see where an account is needed. Logging in brings them back here. */
export function SignInPrompt({ title, body, children }: { title: string; body: string; children?: ReactNode }) {
  const router = useRouter();
  return (
    <ScrollView contentContainerStyle={{ padding: space.lg, paddingVertical: space.xxl, gap: space.lg, flexGrow: 1 }}>
      <View style={{ gap: space.sm }}>
        <Title size={26}>{title}</Title>
        <Muted>{body}</Muted>
      </View>
      <View style={{ gap: space.md }}>
        <Button title="Log in" onPress={() => router.push("/login")} />
        <Button title="Create an account" variant="secondary" onPress={() => router.push("/signup")} />
      </View>
      {children}
    </ScrollView>
  );
}
