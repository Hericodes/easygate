import Ionicons from "@expo/vector-icons/Ionicons";
import * as DocumentPicker from "expo-document-picker";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { DateTimeField } from "../../../components/DateTimeField";
import { Meter } from "../../../components/Meter";
import { Pick } from "../../../components/Pick";
import { SmallButton } from "../../../components/SmallButton";
import { Toast } from "../../../components/Toast";
import { Messages, ToolPage } from "../../../components/ToolPage";
import { openOutside } from "../../../components/WebPage";
import { Button, Card, Chip, Field, Muted, Notice, Text, Title } from "../../../components/ui";
import { useAction } from "../../../hooks/useAction";
import { useEventTool } from "../../../hooks/useEventTool";
import { ask } from "../../../lib/ask";
import { eventDate, plural } from "../../../lib/format";
import { fileProblem, MATERIAL_MIMES, uploadMaterial, type PickedFile } from "../../../lib/materials";
import { organizerApi } from "../../../lib/organizer-api";
import type { Material, MaterialInput, MaterialKind, Materials, Release } from "../../../lib/organizer-types";
import { colors, fonts, space } from "../../../theme";

const KINDS: { value: MaterialKind; label: string; hint: string }[] = [
  { value: "FILE", label: "File", hint: "Slides, a PDF, a spreadsheet or a picture." },
  { value: "LINK", label: "Link", hint: "A form, a shared folder, a website." },
  { value: "NOTE", label: "Instructions", hint: "Dress code, what to bring, how to join." },
];

const RELEASES: { value: Release; label: string }[] = [
  { value: "NOW", label: "Straight after they register" },
  { value: "AT", label: "At a time I choose" },
  { value: "AFTER_END", label: "After the event ends" },
];

const load = async (id: string) => {
  const [materials, { lastMaterialsEmailAt }] = await Promise.all([organizerApi.materials(id), organizerApi.guestEmails(id)]);
  return { materials, lastEmailAt: lastMaterialsEmailAt };
};

/** What registered guests get beside the meeting link: files, links and instructions. */
export default function MaterialsScreen() {
  const { id = "" } = useLocalSearchParams<{ id: string }>();
  const tool = useEventTool(id, load);
  const action = useAction();
  const [editing, setEditing] = useState<string | null>(null); // an item's id, or "new"

  /** Every change answers with the materials as they are now. */
  const change = (key: string, send: () => Promise<Materials>) =>
    action.run(key, async () => {
      const materials = await send();
      tool.setData((now) => now && { ...now, data: { ...now.data, materials } });
    });

  const close = () => {
    setEditing(null);
    action.setError(null);
  };

  const move = (items: Material[], from: number, by: 1 | -1) => {
    const order = items.map((m) => m.id);
    [order[from], order[from + by]] = [order[from + by], order[from]];
    return change("order", () => organizerApi.orderMaterials(id, order));
  };

  return (
    <ToolPage tool={tool} intro="Slides, documents, links and instructions for your guests. Only registered guests see them, on their guest page.">
      {({ materials: { items, filesEnabled, maxBytes }, lastEmailAt }, { guests, event, ended }) => {
        const form = (item?: Material) => (
          <MaterialForm
            eventId={id}
            item={item}
            filesEnabled={filesEnabled}
            maxBytes={maxBytes}
            onCancel={items.length ? close : undefined}
            onSave={async (data) => {
              const materials = item ? await organizerApi.editMaterial(id, item.id, data) : await organizerApi.addMaterial(id, data);
              tool.setData((now) => now && { ...now, data: { ...now.data, materials } });
              setEditing(null);
            }}
          />
        );
        const adding = editing === "new" || items.length === 0;
        return (
          <>
            {items.length ? <Muted>{`${plural(items.length, "item")}, in the order guests see them.`}</Muted> : null}
            {items.map((m, i) =>
              editing === m.id ? (
                <View key={m.id}>{form(m)}</View>
              ) : (
                <Card key={m.id} style={{ gap: space.md }}>
                  <View style={{ flexDirection: "row", gap: space.md }}>
                    <Ionicons name={m.kind === "LINK" ? "link-outline" : m.kind === "FILE" ? "document-text-outline" : "reader-outline"} size={22} color={colors.brandDark} />
                    <View style={{ flex: 1, gap: 3 }}>
                      <Text style={{ fontFamily: fonts.semibold, fontSize: 16 }}>{m.title}</Text>
                      <Muted style={{ fontSize: 13 }} numberOfLines={2}>
                        {[m.kind === "FILE" ? m.fileLabel : m.kind === "LINK" ? m.url : "Instructions", m.note].filter(Boolean).join(" · ")}
                      </Muted>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                        <Ionicons name={m.released ? "checkmark-circle-outline" : "lock-closed-outline"} size={14} color={m.released ? colors.accent : colors.warning} />
                        <Text style={{ flex: 1, fontSize: 13, color: m.released ? colors.accent : colors.warning }}>{m.released ? "Guests can see this" : m.opens}</Text>
                      </View>
                    </View>
                  </View>
                  <View style={styles.buttons}>
                    <SmallButton icon="pencil-outline" title="Edit" onPress={() => setEditing(m.id)} disabled={action.busy !== null} label={`Edit ${m.title}`} />
                    {m.kind === "FILE" ? (
                      <SmallButton icon="open-outline" title="Open" onPress={() => action.run(m.id, async () => openOutside((await organizerApi.materialFile(id, m.id)).url))} disabled={action.busy !== null} label={`Open ${m.title}`} />
                    ) : m.kind === "LINK" && m.url ? (
                      <SmallButton icon="open-outline" title="Open" onPress={() => openOutside(m.url!)} label={`Open ${m.title}`} />
                    ) : null}
                    {i > 0 ? <SmallButton icon="arrow-up" title="Up" onPress={() => move(items, i, -1)} disabled={action.busy !== null} label={`Move ${m.title} up`} /> : null}
                    {i < items.length - 1 ? <SmallButton icon="arrow-down" title="Down" onPress={() => move(items, i, 1)} disabled={action.busy !== null} label={`Move ${m.title} down`} /> : null}
                    <SmallButton
                      icon="trash-outline"
                      title="Remove"
                      danger
                      disabled={action.busy !== null}
                      label={`Remove ${m.title}`}
                      onPress={async () => {
                        if (await ask(`Remove “${m.title}”?`, "Guests won't see it any more.", "Remove")) await change(m.id, () => organizerApi.deleteMaterial(id, m.id));
                      }}
                    />
                  </View>
                </Card>
              ),
            )}
            <Toast action={action} />
            {adding ? form() : <Button title="Add something" variant="secondary" onPress={() => setEditing("new")} icon={<Ionicons name="add" size={20} color={colors.ink} />} />}
            {event.cancelledAt || ended ? null : (
              <LetGuestsKnow eventId={id} guests={guests} lastEmailAt={lastEmailAt} onSent={(at) => tool.setData((now) => now && { ...now, data: { ...now.data, lastEmailAt: at } })} />
            )}
          </>
        );
      }}
    </ToolPage>
  );
}

function MaterialForm({
  eventId,
  item,
  filesEnabled,
  maxBytes,
  onSave,
  onCancel,
}: {
  eventId: string;
  item?: Material;
  filesEnabled: boolean;
  maxBytes: number;
  onSave: (data: MaterialInput) => Promise<void>;
  onCancel?: () => void;
}) {
  const action = useAction();
  const [kind, setKind] = useState<MaterialKind>(item?.kind ?? (filesEnabled ? "FILE" : "LINK"));
  const [file, setFile] = useState<PickedFile | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [title, setTitle] = useState(item?.title ?? "");
  const [url, setUrl] = useState(item?.url ?? "");
  const [text, setText] = useState(item?.text ?? "");
  const [note, setNote] = useState(item?.note ?? "");
  const [release, setRelease] = useState<Release>(item?.release ?? "NOW");
  const [releaseAt, setReleaseAt] = useState<Date | null>(item?.releaseAt ? new Date(item.releaseAt) : null);
  const busy = action.busy !== null;

  const choose = () =>
    action.run("choose", async () => {
      const picked = await DocumentPicker.getDocumentAsync({ type: MATERIAL_MIMES, copyToCacheDirectory: true });
      if (picked.canceled) return;
      const { uri, name, size = 0 } = picked.assets[0];
      const problem = fileProblem({ uri, name, size }, maxBytes);
      if (problem) throw new Error(problem);
      setFile({ uri, name, size });
      if (!title) setTitle(name.replace(/\.[^.]*$/, "").slice(0, 120));
    });

  const save = () =>
    action.run("save", async () => {
      if (kind === "FILE" && !item && !file) throw new Error("Choose a file first.");
      if (!title.trim()) throw new Error("Give it a title.");
      if (kind === "LINK" && !/^https?:\/\/\S+\.\S+/i.test(url.trim())) throw new Error("Paste the full link, starting with https://");
      if (kind === "NOTE" && !text.trim()) throw new Error("Write the instructions first.");
      if (release === "AT" && !releaseAt) throw new Error("Choose when guests can see it.");
      let uploaded = {};
      if (kind === "FILE" && file) {
        setProgress(0);
        try {
          uploaded = await uploadMaterial(eventId, file, setProgress);
        } finally {
          setProgress(null);
        }
      }
      await onSave({
        kind,
        title: title.trim(),
        note: note.trim() || null,
        url: kind === "LINK" ? url.trim() : null,
        text: kind === "NOTE" ? text.trim() : null,
        ...uploaded,
        release,
        releaseAt: release === "AT" ? releaseAt!.toISOString() : null,
      });
    });

  return (
    <Card style={{ gap: space.lg }}>
      <Title size={19}>{item ? "Edit" : "Add something for guests"}</Title>
      {item ? null : (
        <View style={{ gap: space.sm }}>
          <View style={styles.buttons}>
            {KINDS.map((k) => (
              <Chip key={k.value} label={k.label} active={kind === k.value} onPress={() => setKind(k.value)} />
            ))}
          </View>
          <Muted style={{ fontSize: 13 }}>{KINDS.find((k) => k.value === kind)!.hint}</Muted>
        </View>
      )}
      {kind === "FILE" ? (
        filesEnabled ? (
          <View style={{ gap: 6 }}>
            <Button
              title={file || item ? "Choose another file" : "Choose a file"}
              variant="secondary"
              onPress={() => void choose()}
              disabled={busy}
              icon={<Ionicons name="attach-outline" size={19} color={colors.ink} />}
            />
            <Muted style={{ fontSize: 13 }}>
              {file ? file.name : item?.fileName ? `Now: ${item.fileName} · ${item.fileLabel}` : `PDF, PowerPoint, Word, Excel or an image, up to ${Math.round(maxBytes / 1024 / 1024)} MB.`}
            </Muted>
          </View>
        ) : (
          <Notice tone="warning">File uploads aren't switched on yet. You can add links and instructions.</Notice>
        )
      ) : null}
      <Field label="Title" value={title} onChangeText={setTitle} maxLength={120} placeholder={kind === "NOTE" ? "e.g. Before you join" : "e.g. Meeting slides"} />
      {kind === "LINK" ? <Field label="Link" value={url} onChangeText={setUrl} maxLength={1000} placeholder="https://" keyboardType="url" autoCapitalize="none" autoCorrect={false} /> : null}
      {kind === "NOTE" ? <Field label="Instructions" value={text} onChangeText={setText} maxLength={5000} multiline style={{ minHeight: 120, paddingTop: 12, textAlignVertical: "top" }} /> : null}
      <Field label="Note (optional)" value={note} onChangeText={setNote} maxLength={300} placeholder="A short line under the title" />
      <View style={{ gap: space.sm }} accessibilityRole="radiogroup">
        <Text style={{ fontFamily: fonts.semibold, fontSize: 14 }}>When can guests see it?</Text>
        {RELEASES.map((r) => (
          <Pick key={r.value} title={r.label} on={release === r.value} onPress={() => setRelease(r.value)} />
        ))}
        {release === "AT" ? <DateTimeField label="Opens at (Nigerian time)" value={releaseAt} onChange={setReleaseAt} /> : null}
        {release === "NOW" ? null : <Muted style={{ fontSize: 13 }}>Until then, guests see the title and when it opens, not what's inside.</Muted>}
      </View>
      {progress !== null ? (
        <View style={{ gap: 6 }}>
          <Meter value={progress} max={100} label="Uploading" />
          <Muted style={{ fontSize: 13 }}>{`Uploading ${progress}%. Keep the app open.`}</Muted>
        </View>
      ) : null}
      <Messages action={action} />
      <Button title={item ? "Save" : "Add"} onPress={() => void save()} loading={action.busy === "save"} disabled={busy || (kind === "FILE" && !filesEnabled)} />
      {onCancel ? <Button title="Cancel" variant="ghost" onPress={onCancel} disabled={busy} style={{ minHeight: 40 }} /> : null}
    </Card>
  );
}

/** Emails every guest that there's something new on their guest page. */
function LetGuestsKnow({ eventId, guests, lastEmailAt, onSent }: { eventId: string; guests: number; lastEmailAt: string | null; onSent: (at: string) => void }) {
  const action = useAction();
  const send = async () => {
    if (!(await ask(`Email all ${plural(guests, "guest")}?`, "We'll tell them there's something new on their guest page.", "Send it", { danger: false }))) return;
    await action.run("send", async () => {
      const result = await organizerApi.emailGuestsAboutMaterials(eventId);
      onSent(result.summary.lastMaterialsEmailAt ?? new Date().toISOString());
      const notYet = result.retrying + result.failed;
      return notYet ? `Sent to ${plural(result.sent, "guest")}. ${notYet} didn't go through yet; we'll keep trying. See Guests for details.` : `Sent to ${plural(result.guests, "guest")}.`;
    });
  };
  return (
    <Card style={{ gap: space.md }}>
      <Title size={19}>Let guests know</Title>
      <Muted>
        {guests
          ? "Added or changed something? Email your guests so they check their guest page. Things that open later aren't included until they open."
          : "Once people register, you can email them here when you add something."}
      </Muted>
      {lastEmailAt ? <Muted style={{ fontSize: 13 }}>{`Last emailed ${eventDate(lastEmailAt)}`}</Muted> : null}
      <Messages action={action} />
      <Button title="Email guests" variant="secondary" onPress={() => void send()} loading={action.busy !== null} disabled={!guests} icon={<Ionicons name="send-outline" size={17} color={colors.ink} />} />
    </Card>
  );
}

const styles = StyleSheet.create({
  buttons: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
});
