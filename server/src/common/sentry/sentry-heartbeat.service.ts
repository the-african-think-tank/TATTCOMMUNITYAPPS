import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { SentryCron } from '@sentry/nestjs';
import * as Sentry from '@sentry/nestjs';
import { Sequelize } from 'sequelize-typescript';

const HEARTBEAT_SLUG = 'tatt-api-heartbeat';

@Injectable()
export class SentryHeartbeatService {
    private readonly logger = new Logger(SentryHeartbeatService.name);

    constructor(private readonly sequelize: Sequelize) {}

    /**
     * Periodic API liveness check-in. Sentry Crons marks the monitor missed
     * if this process stops sending beats. The database ping makes a failed
     * beat visible instead of a no-op timer.
     */
    @Cron(CronExpression.EVERY_MINUTE, { name: HEARTBEAT_SLUG })
    @SentryCron(HEARTBEAT_SLUG, {
        schedule: {
            type: 'crontab' as const,
            value: '* * * * *',
        },
        checkinMargin: 2,
        maxRuntime: 1,
        timezone: 'UTC',
    })
    async sendHeartbeat(): Promise<void> {
        await this.sequelize.authenticate();

        if (!process.env.SENTRY_DSN?.trim()) {
            return;
        }

        Sentry.logger.info('API heartbeat', {
            service: 'tatt-api',
            monitor: HEARTBEAT_SLUG,
        });
        this.logger.debug('Sentry heartbeat check-in sent');
    }
}
