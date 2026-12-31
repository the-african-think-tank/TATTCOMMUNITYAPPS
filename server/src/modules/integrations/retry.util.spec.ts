import { hasExhaustedRetries, isRetryableStatus, nextRetryDelayMs, RETRY_DELAYS_MS } from './retry.util';

describe('outbound retry policy', () => {
    it('retries 5xx, 429, and credential failures, but not other 4xx', () => {
        expect(isRetryableStatus(500)).toBe(true);
        expect(isRetryableStatus(429)).toBe(true);
        expect(isRetryableStatus(401)).toBe(true);
        expect(isRetryableStatus(403)).toBe(true);
        expect(isRetryableStatus(400)).toBe(false);
        expect(isRetryableStatus(404)).toBe(false);
    });

    it('uses the spec backoff and honors Retry-After on 429', () => {
        expect(RETRY_DELAYS_MS).toEqual([1000, 5000, 30000, 300000, 1800000, 7200000]);
        expect(nextRetryDelayMs(0)).toBe(1000);
        expect(nextRetryDelayMs(0, '12')).toBe(12000);
        expect(hasExhaustedRetries(7)).toBe(true);
    });
});
