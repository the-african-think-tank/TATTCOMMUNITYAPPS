import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Op } from 'sequelize';
import { OutboundDestination, OutboundJob } from './entities/outbound-job.entity';

@Injectable()
export class OutboundQueueService {
    private readonly logger = new Logger(OutboundQueueService.name);

    constructor(
        @InjectModel(OutboundJob) private readonly jobRepo: typeof OutboundJob,
    ) {}

    buildIdempotencyKey(eventType: string, userId: string, at: Date = new Date()): string {
        const day = at.toISOString().slice(0, 10);
        return `${eventType}:${userId}:${day}`;
    }

    async enqueue(params: {
        userId: string;
        eventType: string;
        destination: OutboundDestination;
        payload: Record<string, unknown>;
        at?: Date;
    }): Promise<OutboundJob> {
        const idempotencyKey = this.buildIdempotencyKey(params.eventType, params.userId, params.at);
        const existing = await this.jobRepo.findOne({ where: { idempotencyKey } });
        const payloadJson = JSON.stringify(params.payload);

        if (existing) {
            const existingJson = JSON.stringify(existing.payload ?? {});
            if (existingJson === payloadJson && existing.status === 'succeeded') {
                return existing;
            }
            existing.payload = params.payload;
            existing.status = 'pending';
            existing.nextAttemptAt = new Date();
            existing.lastError = null;
            await existing.save();
            return existing;
        }

        const last = await this.jobRepo.findOne({
            where: { userId: params.userId },
            order: [['sequence', 'DESC']],
        });

        return this.jobRepo.create({
            userId: params.userId,
            eventType: params.eventType,
            destination: params.destination,
            idempotencyKey,
            payload: params.payload,
            status: 'pending',
            attempts: 0,
            nextAttemptAt: new Date(),
            sequence: (last?.sequence ?? 0) + 1,
        } as OutboundJob);
    }

    async claimNextJob(): Promise<OutboundJob | null> {
        const now = new Date();
        const candidates = await this.jobRepo.findAll({
            where: {
                status: { [Op.in]: ['pending', 'failed'] },
                [Op.or]: [
                    { nextAttemptAt: null },
                    { nextAttemptAt: { [Op.lte]: now } },
                ],
            },
            order: [['createdAt', 'ASC'], ['sequence', 'ASC']],
            limit: 50,
        });

        for (const candidate of candidates) {
            const earlierUnfinished = await this.jobRepo.findOne({
                where: {
                    userId: candidate.userId,
                    destination: candidate.destination,
                    sequence: { [Op.lt]: candidate.sequence },
                    status: { [Op.in]: ['pending', 'processing', 'failed'] },
                },
            });
            if (earlierUnfinished) continue;

            const [updated] = await this.jobRepo.update(
                { status: 'processing' },
                { where: { id: candidate.id, status: { [Op.in]: ['pending', 'failed'] } } },
            );
            if (updated > 0) {
                await candidate.reload();
                return candidate;
            }
        }

        return null;
    }

    async markSucceeded(job: OutboundJob): Promise<void> {
        job.status = 'succeeded';
        job.lastError = null;
        job.nextAttemptAt = null;
        await job.save();
    }

    async markRetry(job: OutboundJob, delayMs: number, error: string): Promise<void> {
        job.status = 'failed';
        job.lastError = error;
        job.nextAttemptAt = new Date(Date.now() + delayMs);
        await job.save();
    }

    async markDead(job: OutboundJob, error: string): Promise<void> {
        job.status = 'dead';
        job.lastError = error;
        job.nextAttemptAt = null;
        await job.save();
        this.logger.error(`Outbound job ${job.idempotencyKey} marked dead: ${error}`);
    }

    async releaseUnconfigured(job: OutboundJob, reason: string): Promise<void> {
        job.status = 'pending';
        job.lastError = reason;
        job.nextAttemptAt = new Date(Date.now() + 60_000);
        await job.save();
    }
}
