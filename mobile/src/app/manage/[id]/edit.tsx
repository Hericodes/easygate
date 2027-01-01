import { useLocalSearchParams } from "expo-router";
import { EventForm } from "../../../components/EventForm";
import { FormScreen } from "../../../components/FormScreen";
import { EmptyState, ErrorState, Loading, Notice } from "../../../components/ui";
import { useApi } from "../../../hooks/useApi";
import { organizerApi } from "../../../lib/organizer-api";

export default function EditEventScreen() {
  const { id = "" } = useLocalSearchParams<{ id: string }>();
  const { data, error, loading, reload } = useApi(async () => {
    const [toEdit, campuses] = await Promise.all([organizerApi.eventToEdit(id), organizerApi.campuses()]);
    return { toEdit, campuses };
  }, [id]);
  if (loading) return <Loading />;
  if (!data) return <ErrorState message={error ?? "Please try again."} onRetry={reload} />;
  const { event, edit } = data.toEdit;
  if (edit.locked) {
    return <EmptyState title={edit.locked === "cancelled" ? "This event is cancelled" : "This event has ended"} body="It can no longer be edited." />;
  }
  return (
    <FormScreen>
      {event.status === "REJECTED" ? <Notice tone="warning">Saving sends the event back to an admin for review.</Notice> : null}
      <EventForm editing={data.toEdit} autoApprove={edit.autoApprove} noFee={edit.noFee} campuses={data.campuses.campuses} defaultCampus={event.campus} />
    </FormScreen>
  );
}
