import { Module } from '@nestjs/common';
import { SentryHeartbeatService } from './sentry-heartbeat.service';

@Module({
    providers: [SentryHeartbeatService],
})
export class SentryMonitoringModule {}
