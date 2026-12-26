export function getSentryDsn(): string | undefined {
  const dsn = process.env.SENTRY_DSN || process.env.NEXT_PUBLIC_SENTRY_DSN;
  const trimmed = dsn?.trim();
  return trimmed ? trimmed : undefined;
}

export function isSentryEnabled(): boolean {
  return Boolean(getSentryDsn());
}
