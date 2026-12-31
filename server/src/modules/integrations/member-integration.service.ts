import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { randomUUID } from 'crypto';
import { User } from '../iam/entities/user.entity';
import { CommunityTier } from '../iam/enums/roles.enum';
import { CONSENT_TEXT_VERSION } from './consent.constants';
import {
    buildSourceFirstTouch,
    hasAnySource,
    hasStoredSource,
    normalizeSourceAttribution,
    SourceAttribution,
} from './source-attribution.util';
import { OutboundQueueService } from './outbound-queue.service';

export type SignupIntegrationInput = {
    phone?: string | null;
    emailConsent?: boolean;
    smsConsent?: boolean;
    source?: SourceAttribution;
};

@Injectable()
export class MemberIntegrationService {
    private readonly logger = new Logger(MemberIntegrationService.name);

    constructor(
        @InjectModel(User) private readonly userRepo: typeof User,
        private readonly queue: OutboundQueueService,
    ) {}

    async applySignupFields(user: User, input: SignupIntegrationInput): Promise<User> {
        if (input.phone) {
            user.phone = input.phone;
            user.phoneNumber = input.phone;
        }

        user.emailConsent = Boolean(input.emailConsent);
        user.smsConsent = Boolean(input.smsConsent) && Boolean(user.phone);
        user.consentTimestamp = new Date();
        user.consentTextVersion = CONSENT_TEXT_VERSION;

        this.applyFirstTouch(user, input.source);
        await user.save();
        return user;
    }

    applyFirstTouch(user: User, raw?: SourceAttribution): void {
        if (hasStoredSource(user)) return;
        const source = normalizeSourceAttribution(raw);
        if (!hasAnySource(source)) {
            user.sourceFirstTouch = user.sourceFirstTouch || 'direct';
            return;
        }
        user.sourceUtmSource = source.utmSource;
        user.sourceUtmMedium = source.utmMedium;
        user.sourceUtmCampaign = source.utmCampaign;
        user.sourceUtmContent = source.utmContent;
        user.sourceRef = source.ref;
        user.sourceFirstTouch = buildSourceFirstTouch(source);
    }

    async recordPaidStart(user: User, paidAt: Date = new Date()): Promise<boolean> {
        if (user.paidStartedAt) return false;
        if (!user.communityTier || user.communityTier === CommunityTier.FREE) return false;
        user.paidStartedAt = paidAt;
        await user.save();
        return true;
    }

    async onAccountCreated(user: User, purchase?: { value: number; currency?: string }): Promise<void> {
        await this.safeEnqueue(user.id, 'account_created', 'hubspot', { userId: user.id });
        const signUpEventId = randomUUID();
        await this.safeEnqueue(user.id, 'ga4_sign_up', 'ga4', {
            name: 'sign_up',
            eventId: signUpEventId,
            clientId: user.id,
        });
        await this.safeEnqueue(user.id, 'meta_complete_registration', 'meta', {
            eventName: 'CompleteRegistration',
            eventId: signUpEventId,
            email: user.email,
            phone: user.phone || user.phoneNumber || null,
        });

        if (purchase && user.communityTier !== CommunityTier.FREE) {
            await this.onPaidStarted(user, purchase.value, purchase.currency);
        }
    }

    async onPaidStarted(user: User, value: number, currency = 'USD'): Promise<void> {
        const firstPaid = await this.recordPaidStart(user);
        await this.safeEnqueue(user.id, 'tier_changed', 'hubspot', { userId: user.id, tier: user.communityTier });
        if (!firstPaid) return;

        const purchaseEventId = randomUUID();
        await this.safeEnqueue(user.id, 'ga4_purchase', 'ga4', {
            name: 'purchase',
            eventId: purchaseEventId,
            clientId: user.id,
            value,
            currency,
        });
        await this.safeEnqueue(user.id, 'meta_subscribe', 'meta', {
            eventName: 'Subscribe',
            eventId: purchaseEventId,
            email: user.email,
            phone: user.phone || user.phoneNumber || null,
            value,
            currency,
        });
    }

    async onTierChanged(user: User): Promise<void> {
        await this.safeEnqueue(user.id, 'tier_changed', 'hubspot', { userId: user.id, tier: user.communityTier });
    }

    async onConsentChanged(user: User): Promise<void> {
        await this.safeEnqueue(user.id, 'consent_changed', 'hubspot', {
            userId: user.id,
            emailConsent: user.emailConsent,
            smsConsent: user.smsConsent,
            consentTimestamp: user.consentTimestamp,
        });
    }

    async onProfileChanged(user: User): Promise<void> {
        await this.safeEnqueue(user.id, 'profile_changed', 'hubspot', { userId: user.id });
    }

    private async safeEnqueue(
        userId: string,
        eventType: string,
        destination: 'hubspot' | 'ga4' | 'meta',
        payload: Record<string, unknown>,
    ): Promise<void> {
        try {
            await this.queue.enqueue({ userId, eventType, destination, payload });
        } catch (error) {
            this.logger.error(`Failed to queue ${eventType} for ${userId}: ${(error as Error).message}`);
        }
    }
}
