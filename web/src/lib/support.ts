/** Topics on the Help page's contact form. */
export const SUPPORT_TOPICS = [
  { value: "PAYMENT", label: "I paid but have no ticket" },
  { value: "REFUND", label: "Refund" },
  { value: "TICKET", label: "My ticket or the gate" },
  { value: "ORGANIZER", label: "Hosting an event" },
  { value: "OTHER", label: "Something else" },
] as const;

export const TOPIC_VALUES = SUPPORT_TOPICS.map((t) => t.value) as unknown as [string, ...string[]];
