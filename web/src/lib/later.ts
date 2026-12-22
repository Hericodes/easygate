import { after } from "next/server";

/**
 * Runs work (emails, refunds through the payment hub) after the response has been sent, so the person isn't kept waiting.
 * Outside a request (scripts, tests) it simply runs in the background.
 */
export function later(task: () => Promise<unknown>) {
  const run = () =>
    task().catch((err) => {
      console.error("Background task failed", err);
    });
  try {
    after(run);
  } catch {
    void run();
  }
}
