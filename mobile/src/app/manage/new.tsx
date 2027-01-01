import { EventForm } from "../../components/EventForm";
import { FormScreen } from "../../components/FormScreen";
import { ErrorState, Loading, Muted } from "../../components/ui";
import { useAuth } from "../../context/auth";
import { useApi } from "../../hooks/useApi";
import { organizerApi } from "../../lib/organizer-api";
import { isAdmin } from "../../lib/roles";

export default function NewEventScreen() {
  const { user } = useAuth();
  const { data, error, loading, reload } = useApi(organizerApi.campuses);
  if (loading) return <Loading />;
  if (!data) return <ErrorState message={error ?? "Please try again."} onRetry={reload} />;
  // Admins' and verified organizers' events go live at once; admins also skip the hosting fee.
  const autoApprove = isAdmin(user) || Boolean(user?.organizerVerifiedAt);
  return (
    <FormScreen>
      <Muted>
        {autoApprove
          ? "You're verified: your event goes live as soon as you publish it."
          : "A Look4Event admin checks your event before students can see it, usually within 24 hours. We'll tell you when it's live. Once we've verified you, your events go live straight away."}
      </Muted>
      <EventForm
        autoApprove={autoApprove}
        noFee={isAdmin(user)}
        campuses={data.campuses}
        defaultCampus={data.campuses.some((c) => c.code === user?.campus) ? user!.campus! : data.default}
      />
    </FormScreen>
  );
}
