import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { outboundFetch } from './http-client.util';

@Injectable()
export class Ga4Client {
    constructor(private readonly configService: ConfigService) {}

    isConfigured(): boolean {
        return Boolean(this.getMeasurementId() && this.getApiSecret());
    }

    async sendEvent(params: {
        clientId: string;
        userId: string;
        name: 'sign_up' | 'purchase';
        eventId: string;
        value?: number;
        currency?: string;
    }): Promise<{ skipped: boolean; reason?: string }> {
        const measurementId = this.getMeasurementId();
        const apiSecret = this.getApiSecret();
        if (!measurementId || !apiSecret) {
            return { skipped: true, reason: 'GA4 credentials are not set' };
        }

        const eventParams: Record<string, unknown> = {
            event_id: params.eventId,
            engagement_time_msec: 1,
        };
        if (params.name === 'purchase') {
            eventParams.value = params.value ?? 0;
            eventParams.currency = params.currency || 'USD';
            eventParams.transaction_id = params.eventId;
        }

        const url = `https://www.google-analytics.com/mp/collect?measurement_id=${encodeURIComponent(measurementId)}&api_secret=${encodeURIComponent(apiSecret)}`;
        await outboundFetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                client_id: params.clientId,
                user_id: params.userId,
                events: [{ name: params.name, params: eventParams }],
            }),
        });
        return { skipped: false };
    }

    private getMeasurementId(): string | undefined {
        return this.configService.get<string>('GA4_MEASUREMENT_ID')?.trim() || undefined;
    }

    private getApiSecret(): string | undefined {
        return this.configService.get<string>('GA4_API_SECRET')?.trim() || undefined;
    }
}
