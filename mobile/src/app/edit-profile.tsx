import { useRouter } from "expo-router";
import { useState } from "react";
import { Alert } from "react-native";
import { FormScreen } from "../components/FormScreen";
import { PhotoPicker } from "../components/PhotoPicker";
import { Button, Field, Notice } from "../components/ui";
import { useAuth } from "../context/auth";
import { api, errorMessage } from "../lib/api";

export default function EditProfileScreen() {
  const router = useRouter();
  const { user, setUser } = useAuth();
  const [name, setName] = useState(user?.name ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [phone, setPhone] = useState(user?.phone ?? "");
  const [bio, setBio] = useState(user?.bio ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!user) return null;

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const { user: updated } = await api.updateAccount({ name: name.trim(), email: email.trim(), phone: phone.trim(), bio: bio.trim() });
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
      <PhotoPicker />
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
        hint="Organizers may use it to reach you about an event. Leave it empty to remove it."
      />
      <Field
        label="About you (optional)"
        value={bio}
        onChangeText={setBio}
        multiline
        maxLength={300}
        hint="If you host events, this shows on your organizer page."
        style={{ minHeight: 90, paddingVertical: 12, textAlignVertical: "top" }}
      />
      <Button title="Save changes" onPress={save} loading={busy} />
    </FormScreen>
  );
}
