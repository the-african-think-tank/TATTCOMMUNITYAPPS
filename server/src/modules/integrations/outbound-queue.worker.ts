import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { User } from '../iam/entities/user.entity';
import { Chapter } from '../chapters/entities/chapter.entity';
import { OutboundQueueService } from './outbound-queue.service';
import { HubSpotClient } from './hubspot.client';
import { Ga4Client } from './ga4.client';
import { MetaCapiClient } from './meta-capi.client';
import { OutboundHttpError } from './http-client.util';
import { hasExhaustedRetries, isRetryableStatus, nextRetryDelayMs } from './retry.util';
import { OutboundJob } from './entities/outbound-job.entity';

@Injectable()
export class OutboundQueueWorker implements OnModuleInit, OnModuleDestroy {
    private readonly logger = new Logger(OutboundQueueWorker.name);
    private timer?: NodeJS.Timeout;
    private running = false;
    private lastHubSpotAt = 0;

    constructor(
        private readonly queue: OutboundQueueService,
        private readonly hubSpot: HubSpotClient,
        private readonly ga4: Ga4Client,
        private readonly meta: MetaCapiClient,
        @InjectModel(User) private readonly userRepo: typeof User,
    ) {}

    onModuleInit() {
        this.timer = setInterval(() => {
            void this.tick();
        }, 2000);
        this.timer.unref?.();
    }

    onModuleDestroy() {
        if (this.timer) clearInterval(this.timer);
    }

    private async tick() {
        if (this.running) return;
        this.running = true;
        try {
            for (let i = 0; i < 10; i += 1) {
                const job = await this.queue.claimNextJob();
                if (!job) break;
                await this.process(job);
            }
        } catch (error) {
            this.logger.error(`Outbound queue tick failed: ${(error as Error).message}`);
        } finally {
            this.running = false;
        }
    }

    private async process(job: OutboundJob) {
        try {
            if (job.destination === 'hubspot') {
                await this.waitForHubSpotSlot();
                const user = await this.userRepo.findByPk(job.userId, {
                    include: [{ model: Chapter, as: 'chapter' }],
                });
                if (!user) {
                    await this.queue.markDead(job, 'Member no longer exists');
                    return;
                }
                const result = await this.hubSpot.upsertMember(user);
                if (result.skipped) {
                    await this.queue.releaseUnconfigured(job, result.reason || 'HubSpot is not configured');
                    return;
                }
            } else if (job.destination === 'ga4') {
                const result = await this.ga4.sendEvent({
                    clientId: String(job.payload.clientId || job.userId),
                    userId: job.userId,
                    name: job.payload.name as 'sign_up' | 'purchase',
                    eventId: String(job.payload.eventId),
                    value: typeof job.payload.value === 'number' ? job.payload.value : undefined,
                    currency: typeof job.payload.currency === 'string' ? job.payload.currency : undefined,
                });
                if (result.skipped) {
                    await this.queue.releaseUnconfigured(job, result.reason || 'GA4 is not configured');
                    return;
                }
            } else if (job.destination === 'meta') {
                const result = await this.meta.sendEvent({
                    eventName: job.payload.eventName as 'CompleteRegistration' | 'Subscribe',
                    eventId: String(job.payload.eventId),
                    email: String(job.payload.email),
                    phone: typeof job.payload.phone === 'string' ? job.payload.phone : null,
                    value: typeof job.payload.value === 'number' ? job.payload.value : undefined,
                    currency: typeof job.payload.currency === 'string' ? job.payload.currency : undefined,
                    eventSourceUrl: typeof job.payload.eventSourceUrl === 'string' ? job.payload.eventSourceUrl : undefined,
                });
                if (result.skipped) {
                    await this.queue.releaseUnconfigured(job, result.reason || 'Meta CAPI is not configured');
                    return;
                }
            }

            await this.queue.markSucceeded(job);
        } catch (error) {
            await this.handleFailure(job, error);
        }
    }

    private async waitForHubSpotSlot() {
        const minGapMs = 110;
        const wait = this.lastHubSpotAt + minGapMs - Date.now();
        if (wait > 0) {
            await new Promise((resolve) => setTimeout(resolve, wait));
        }
        this.lastHubSpotAt = Date.now();
    }

    private async handleFailure(job: OutboundJob, error: unknown) {
        job.attempts += 1;
        const status = error instanceof OutboundHttpError ? error.status : 500;
        const retryAfter = error instanceof OutboundHttpError ? error.retryAfter : null;
        const body = error instanceof OutboundHttpError ? error.body : undefined;
        const message = (error as Error).message || 'Unknown outbound error';

        this.logger.error(JSON.stringify({
            message: 'Outbound job failed',
            idempotencyKey: job.idempotencyKey,
            destination: job.destination,
            eventType: job.eventType,
            userId: job.userId,
            attempts: job.attempts,
            status,
            payload: job.payload,
            error: message,
            responseBody: body,
        }));

        if (!isRetryableStatus(status) && status !== 0) {
            await this.queue.markDead(job, `${message} (status ${status})`);
            return;
        }

        if (hasExhaustedRetries(job.attempts)) {
            await this.queue.markDead(job, `${message} (retries exhausted)`);
            return;
        }

        const delay = nextRetryDelayMs(job.attempts - 1, status === 429 ? retryAfter : null);
        await this.queue.markRetry(job, delay, `${message} (status ${status})`);
    }
}
