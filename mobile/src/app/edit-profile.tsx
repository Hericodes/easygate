import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Alert } from "react-native";
import { FormScreen } from "../components/FormScreen";
import { Button, Field, Muted, Notice } from "../components/ui";
import { useAuth } from "../context/auth";
import { api, errorMessage } from "../lib/api";
import { cacheKeys, loadJson, saveJson } from "../lib/storage";

export default function EditProfileScreen() {
  const router = useRouter();
  const { user, setUser } = useAuth();
  const [name, setName] = useState(user?.name ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [phone, setPhone] = useState("");
  const [phoneKnown, setPhoneKnown] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // /api/auth/me doesn't return the phone number, so we remember the last one saved from this phone.
  useEffect(() => {
    void loadJson<string | null>(cacheKeys.phone, null).then((p) => {
      if (p === null) return;
      setPhoneKnown(true);
      setPhone((current) => current || p);
    });
  }, []);

  if (!user) return null;

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const { user: updated } = await api.updateAccount({ name: name.trim(), email: email.trim(), phone: phone.trim() });
      await saveJson(cacheKeys.phone, updated.phone ?? "");
      setUser({ ...user, ...updated });
      const emailChanged = updated.email !== user.email;
      if (emailChanged) {
        Alert.alert("Check your new email", `We've sent a link to ${updated.email}. Open it to confirm the address.`);
      }
      router.back();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormScreen>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Field label="Name" value={name} onChangeText={setName} autoComplete="name" textContentType="name" />
      <Field
        label="Email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        keyboardType="email-address"
        autoComplete="email"
        hint="If you change it, you'll need to confirm the new address."
      />
      <Field
        label="Phone (optional)"
        value={phone}
        onChangeText={setPhone}
        keyboardType="phone-pad"
        autoComplete="tel"
        textContentType="telephoneNumber"
        placeholder="0803 123 4567"
        hint={
          phoneKnown
            ? "Organizers may use it to reach you about an event. Leave it empty to remove it."
            : "If you added a phone number on the website, type it again here, or saving will remove it."
        }
      />
      <Button title="Save changes" onPress={save} loading={busy} />
      <Muted style={{ fontSize: 13 }}>To change your profile photo, campus or bio, use the Look4Event website.</Muted>
    </FormScreen>
  );
}
