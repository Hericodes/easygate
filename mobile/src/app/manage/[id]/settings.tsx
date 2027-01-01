import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Menu, MenuRow } from "../../../components/Menu";
import { Messages, ToolPage } from "../../../components/ToolPage";
import { Button, Card, Field, Muted, Notice, Title } from "../../../components/ui";
import { useAction } from "../../../hooks/useAction";
import { useEventTool } from "../../../hooks/useEventTool";
import { organizerApi } from "../../../lib/organizer-api";
import type { EventOverview } from "../../../lib/organizer-types";
import { colors, space } from "../../../theme";

/** Changing the event's details, and cancelling it. */
export default function EventSettingsScreen() {
  const { id = "" } = useLocalSearchParams<{ id: string }>();
  const tool = useEventTool(id, async () => null);
  return (
    <ToolPage tool={tool} intro="Change your event's details, or call it off.">
      {(_, overview) =>
        overview.event.cancelledAt || overview.ended ? (
          <Notice>{`This event is ${overview.event.cancelledAt ? "cancelled" : "over"}, so it can't be changed any more.`}</Notice>
        ) : (
          <>
            <Menu>
              <MenuRow
                href={{ pathname: "/manage/[id]/edit", params: { id } }}
                icon="pencil-outline"
                title="Edit event details"
                sub={
                  overview.event.access === "PUBLIC"
                    ? "Title, flyer, date, venue, description and tickets. Ticket holders are emailed if the date, time or venue changes."
                    : "Title, flyer, date, meeting link, description, guest limit and who can come."
                }
              />
            </Menu>
            <CancelEvent overview={overview} />
          </>
        )
      }
    </ToolPage>
  );
}

/** Calls the event off and refunds everyone. Two steps, with what happens spelled out. */
function CancelEvent({ overview: { event, paidOrders } }: { overview: EventOverview }) {
  const router = useRouter();
  const action = useAction();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [typed, setTyped] = useState("");
  const online = event.access !== "PUBLIC";

  const cancel = () =>
    action.run("cancel", async () => {
      await organizerApi.cancel(event.id, reason.trim());
      router.dismissTo({ pathname: "/manage/[id]", params: { id: event.id } });
    });

  const money = paidOrders
    ? `All ${paidOrders.toLocaleString("en")} paid order${paidOrders === 1 ? " is" : "s are"} refunded in full. Refunds come out of your earnings.`
    : "Nobody has paid, so there's nothing to refund.";

  return (
    <Card style={{ gap: space.md }}>
      <Title size={20} style={{ color: colors.danger }}>
        Cancel this event
      </Title>
      <Muted>
        {online
          ? `Registration stops and guest pages show that it's cancelled. ${money} Every guest is emailed. This can't be undone.`
          : `Ticket sales stop and every ticket stops working. ${money} Everyone with a ticket is emailed. This can't be undone.`}
      </Muted>
      {open ? (
        <>
          <Field label={`Why? (${online ? "guests" : "ticket holders"} see this)`} value={reason} onChangeText={setReason} maxLength={300} placeholder="e.g. The venue is no longer available" />
          <Field label="Type CANCEL to confirm" value={typed} onChangeText={setTyped} autoCapitalize="characters" autoCorrect={false} autoComplete="off" />
          <Messages action={action} />
          <Button
            title={paidOrders ? "Cancel it and refund everyone" : "Cancel the event"}
            variant="danger"
            onPress={() => void cancel()}
            loading={action.busy !== null}
            disabled={typed.trim().toUpperCase() !== "CANCEL" || reason.trim().length < 5}
          />
          <Button title="Keep the event" variant="ghost" onPress={() => setOpen(false)} disabled={action.busy !== null} style={{ minHeight: 42 }} />
        </>
      ) : (
        <Button title="Cancel event…" variant="danger" onPress={() => setOpen(true)} style={{ minHeight: 46 }} />
      )}
    </Card>
  );
}
