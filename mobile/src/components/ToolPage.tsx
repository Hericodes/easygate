import type { ReactNode } from "react";
import { View } from "react-native";
import type { Action } from "../hooks/useAction";
import type { EventOverview } from "../lib/organizer-types";
import { colors, fonts, space } from "../theme";
import { FormScreen } from "./FormScreen";
import { ErrorState, Loading, Muted, Notice, Text } from "./ui";

/** What useEventTool returns. */
type Tool<T> = {
  data: { overview: EventOverview; data: T } | null;
  error: string | null;
  loading: boolean;
  refreshing: boolean;
  refresh: () => Promise<void>;
  reload: () => Promise<void>;
};

/** One of an event's tools: which event, what the tool is for, and its loading and error states. */
export function ToolPage<T>({ tool, intro, children }: { tool: Tool<T>; intro: string | ((overview: EventOverview) => string); children: (data: T, overview: EventOverview) => ReactNode }) {
  if (tool.loading) return <Loading />;
  if (!tool.data) return <ErrorState message={tool.error ?? "Please try again."} onRetry={tool.reload} />;
  const { overview, data } = tool.data;
  return (
    <FormScreen pull={tool}>
      <ToolIntro title={overview.event.title} text={typeof intro === "string" ? intro : intro(overview)} />
      {tool.error ? <Notice tone="warning">{`Couldn't update just now: ${tool.error}`}</Notice> : null}
      {children(data, overview)}
    </FormScreen>
  );
}

export function ToolIntro({ title, text }: { title: string; text: string }) {
  return (
    <View style={{ gap: space.xs }}>
      <Text style={{ fontFamily: fonts.semibold, fontSize: 13, color: colors.brandDark }} numberOfLines={2}>
        {title}
      </Text>
      <Muted>{text}</Muted>
    </View>
  );
}

/** What the last button did, or why it couldn't. */
export function Messages({ action }: { action: Action }) {
  return (
    <>
      {action.error ? <Notice tone="danger">{action.error}</Notice> : null}
      {action.note ? <Notice tone="success">{action.note}</Notice> : null}
    </>
  );
}
