import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { User } from '../iam/entities/user.entity';
import { Chapter } from '../chapters/entities/chapter.entity';
import { buildDesiredHubSpotProperties, diffHubSpotProperties } from './hubspot.mapper';
import { outboundFetch, OutboundHttpError } from './http-client.util';

const HUBSPOT_CONTACT_PROPERTIES = [
    'email',
    'firstname',
    'lastname',
    'phone',
    'tatt_member_id',
    'membership_tier',
    'membership_status',
    'tatt_lifecycle_stage',
    'chapter',
    'free_join_date',
    'paid_join_date',
    'original_source_tatt',
    'utm_campaign_signup',
    'referral_code',
    'email_consent',
    'sms_consent',
    'consent_timestamp',
    'consent_text_version',
    'contact_type',
].join(',');

@Injectable()
export class HubSpotClient {
    private readonly logger = new Logger(HubSpotClient.name);

    constructor(private readonly configService: ConfigService) {}

    isConfigured(): boolean {
        return Boolean(this.getToken());
    }

    async upsertMember(user: User): Promise<{ skipped: boolean; reason?: string }> {
        const hubspotCredential = this.getToken();
        if (!hubspotCredential) {
            return { skipped: true, reason: 'HUBSPOT_ACCESS_TOKEN is not set' };
        }

        const chapterName = user.chapter?.name
            || (user.chapterId ? (await Chapter.findByPk(user.chapterId))?.name : undefined);
        const desired = buildDesiredHubSpotProperties(user, chapterName);
        const existing = await this.getContactByEmail(user.email, hubspotCredential);

        if (!existing) {
            await this.createContact(desired, hubspotCredential);
            return { skipped: false };
        }

        const changed = diffHubSpotProperties(desired, existing.properties);
        if (Object.keys(changed).length === 0) {
            return { skipped: false };
        }

        await this.patchContact(user.email, changed, hubspotCredential);
        return { skipped: false };
    }

    private getToken(): string | undefined {
        const hubspotCredential = this.configService.get<string>('HUBSPOT_ACCESS_TOKEN')
            || this.configService.get<string>('HUBSPOT_PRIVATE_APP_TOKEN')
            || this.configService.get<string>('HUBSPOT_TOKEN');
        return hubspotCredential?.trim() || undefined;
    }

    private authHeaders(token: string): Record<string, string> {
        return {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
        };
    }

    private async getContactByEmail(email: string, token: string) {
        const url = `https://api.hubapi.com/crm/v3/objects/contacts/${encodeURIComponent(email)}?idProperty=email&properties=${HUBSPOT_CONTACT_PROPERTIES}`;
        try {
            const result = await outboundFetch(url, {
                method: 'GET',
                headers: this.authHeaders(token),
            });
            return JSON.parse(result.body) as { id: string; properties: Record<string, unknown> };
        } catch (error) {
            if (error instanceof OutboundHttpError && error.status === 404) {
                return null;
            }
            throw error;
        }
    }

    private async patchContact(email: string, properties: Record<string, string>, token: string) {
        const url = `https://api.hubapi.com/crm/v3/objects/contacts/${encodeURIComponent(email)}?idProperty=email`;
        try {
            await outboundFetch(url, {
                method: 'PATCH',
                headers: this.authHeaders(token),
                body: JSON.stringify({ properties }),
            });
        } catch (error) {
            if (error instanceof OutboundHttpError && error.status === 404) {
                await this.createContact({ email, ...properties }, token);
                return;
            }
            throw error;
        }
    }

    private async createContact(properties: Record<string, string>, token: string) {
        await outboundFetch('https://api.hubapi.com/crm/v3/objects/contacts', {
            method: 'POST',
            headers: this.authHeaders(token),
            body: JSON.stringify({ properties }),
        });
        this.logger.log(`Created HubSpot contact for ${properties.email}`);
    }
}
