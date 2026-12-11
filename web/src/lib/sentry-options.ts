type DataCollection = NonNullable<NonNullable<Parameters<typeof import("@sentry/nextjs").init>[0]>["dataCollection"]>;

/**
 * What error reports may contain. Kept tight on purpose: no request bodies (login forms carry passwords),
 * no cookies (session tokens), no user details, and no one-time tokens or ticket codes from URLs.
 */
export const SENTRY_DATA: DataCollection = {
  userInfo: false,
  cookies: false,
  httpBodies: [],
  httpHeaders: { request: { allow: ["user-agent", "referer", "content-type"] }, response: false },
  urlQueryParams: { deny: ["token", "code", "reference", "trxref", "ref", "next"] },
};

export const sentryEnvironment = () => process.env.VERCEL_ENV ?? process.env.NEXT_PUBLIC_VERCEL_ENV ?? process.env.NODE_ENV;
