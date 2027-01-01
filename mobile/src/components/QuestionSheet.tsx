import { useRef, useState } from "react";
import { useAction } from "../hooks/useAction";
import { Sheet } from "./Sheet";
import { Button, Field, Notice, Text } from "./ui";

export type Question = {
  title: string;
  body?: string;
  /** What to type, e.g. "Reason (the buyer sees this)". */
  label: string;
  button: string;
  danger?: boolean;
  /** The fewest letters needed. Left out: it can be empty. */
  min?: number;
  max?: number;
  onSend: (words: string) => Promise<void>;
};

/** A panel that asks for one thing before doing something: a reason, a bank reference… It closes once that's done. */
export function QuestionSheet({ question, onClose }: { question: Question | null; onClose: () => void }) {
  // Keeps its words while it slides away.
  const last = useRef(question);
  if (question) last.current = question;
  const shown = question ?? last.current;
  return (
    <Sheet open={question !== null} title={shown?.title ?? ""} onClose={onClose}>
      {shown ? <Answer question={shown} onDone={onClose} /> : null}
    </Sheet>
  );
}

function Answer({ question, onDone }: { question: Question; onDone: () => void }) {
  const { body, label, button, danger, min = 0, max = 300, onSend } = question;
  const [words, setWords] = useState("");
  const action = useAction();
  const said = words.trim();

  const send = async () => {
    if (await action.run("send", () => onSend(said))) onDone();
  };

  return (
    <>
      {body ? <Text style={{ lineHeight: 21 }}>{body}</Text> : null}
      <Field label={label} value={words} onChangeText={setWords} maxLength={max} multiline={max > 100} style={max > 100 ? { minHeight: 84, paddingTop: 12, textAlignVertical: "top" } : undefined} />
      {action.error ? <Notice tone="danger">{action.error}</Notice> : null}
      <Button title={button} variant={danger ? "danger" : "primary"} onPress={() => void send()} loading={action.busy !== null} disabled={said.length < min} />
    </>
  );
}
