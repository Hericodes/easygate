import { NextResponse } from "next/server";
import { ZodError } from "zod";
import * as Sentry from "@sentry/nextjs";
import { UploadError } from "./images";
import { RateLimitError } from "./rate-limit";

export function jsonError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

/** A mistake the user can fix, with the HTTP status to send. Thrown from shared code, turned into JSON here. */
export class UserError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

export function handleError(err: unknown) {
  if (err instanceof ZodError) {
    return jsonError(err.issues[0]?.message ?? "Invalid input", 422);
  }
  if (err instanceof UploadError) return jsonError(err.message, err.status);
  if (err instanceof UserError) return jsonError(err.message, err.status);
  if (err instanceof RateLimitError) {
    return NextResponse.json(
      { error: err.message },
      { status: 429, headers: { "Retry-After": String(err.retryAfterSeconds) } },
    );
  }
  console.error(err);
  Sentry.captureException(err);
  return jsonError("Something went wrong", 500);
}
