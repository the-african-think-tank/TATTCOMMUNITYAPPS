import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'crypto';
import { outboundFetch } from './http-client.util';

@Injectable()
export class MetaCapiClient {
    constructor(private readonly configService: ConfigService) {}

    isConfigured(): boolean {
        return Boolean(this.getPixelId() && this.getAccessToken());
    }

    async sendEvent(params: {
        eventName: 'CompleteRegistration' | 'Subscribe';
        eventId: string;
        email: string;
        phone?: string | null;
        value?: number;
        currency?: string;
        eventSourceUrl?: string;
    }): Promise<{ skipped: boolean; reason?: string }> {
        const pixelId = this.getPixelId();
        const metaCredential = this.getAccessToken();
        if (!pixelId || !metaCredential) {
            return { skipped: true, reason: 'Meta Conversions API credentials are not set' };
        }

        const userData: Record<string, string[]> = {
            em: [this.hash(params.email)],
        };
        if (params.phone) {
            userData.ph = [this.hash(params.phone.replace(/[^\d]/g, ''))];
        }

        const payload: Record<string, unknown> = {
            event_name: params.eventName,
            event_time: Math.floor(Date.now() / 1000),
            event_id: params.eventId,
            action_source: 'website',
            user_data: userData,
        };
        if (params.eventSourceUrl) {
            payload.event_source_url = params.eventSourceUrl;
        }
        if (params.eventName === 'Subscribe') {
            payload.custom_data = {
                value: params.value ?? 0,
                currency: params.currency || 'USD',
            };
        }

        const url = `https://graph.facebook.com/v21.0/${encodeURIComponent(pixelId)}/events?access_token=${encodeURIComponent(metaCredential)}`;
        await outboundFetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ data: [payload] }),
        });
        return { skipped: false };
    }

    private hash(value: string): string {
        return createHash('sha256').update(value.trim().toLowerCase()).digest('hex');
    }

    private getPixelId(): string | undefined {
        return this.configService.get<string>('META_PIXEL_ID')?.trim() || undefined;
    }

    private getAccessToken(): string | undefined {
        return this.configService.get<string>('META_ACCESS_TOKEN')?.trim()
            || this.configService.get<string>('META_CAPI_ACCESS_TOKEN')?.trim()
            || undefined;
    }
}
