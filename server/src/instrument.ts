import * as Sentry from '@sentry/nestjs';

try {
    process.loadEnvFile();
} catch {
    // Local .env is optional. Runtime env vars still apply.
}

const dsn = process.env.SENTRY_DSN?.trim();

Sentry.init({
    dsn,
    enabled: Boolean(dsn),
    environment: process.env.SENTRY_ENVIRONMENT || process.env.NODE_ENV,
    tracesSampleRate: process.env.NODE_ENV === 'production' ? 0.1 : 1.0,
    integrations: [
        Sentry.nestIntegration(),
        Sentry.consoleLoggingIntegration({
            levels: ['warn', 'error'],
        }),
    ],
});

if (dsn) {
    Sentry.logger.info('TATT API monitoring started', {
        service: 'tatt-api',
    });
}
