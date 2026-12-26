import * as Sentry from "@sentry/nextjs";
import { getSentryDsn } from "@/lib/sentry-dsn";

const dsn = getSentryDsn();

Sentry.init({
  dsn,
  enabled: Boolean(dsn),
  environment: process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT || process.env.NODE_ENV,
  tracesSampleRate: process.env.NODE_ENV === "production" ? 0.1 : 1.0,
  integrations: [
    Sentry.consoleLoggingIntegration({
      levels: ["warn", "error"],
    }),
  ],
});

if (dsn) {
  Sentry.logger.info("TATT frontend client monitoring started", {
    service: "tatt-frontend",
  });
}

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
