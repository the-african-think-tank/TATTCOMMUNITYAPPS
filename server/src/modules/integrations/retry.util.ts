export const RETRY_DELAYS_MS = [1_000, 5_000, 30_000, 300_000, 1_800_000, 7_200_000];

export function isRetryableStatus(status: number): boolean {
    // 401/403 are credential failures, not bad payloads. Acceptance Test 5
    // requires a queued write to land after the token is restored.
    return status === 429 || status === 401 || status === 403 || status >= 500;
}

export function nextRetryDelayMs(attemptIndex: number, retryAfterHeader?: string | null): number {
    const scheduled = RETRY_DELAYS_MS[Math.min(attemptIndex, RETRY_DELAYS_MS.length - 1)];
    if (!retryAfterHeader) return scheduled;

    const asSeconds = Number(retryAfterHeader);
    if (Number.isFinite(asSeconds) && asSeconds >= 0) {
        return Math.max(asSeconds * 1000, 0);
    }

    const asDate = Date.parse(retryAfterHeader);
    if (!Number.isNaN(asDate)) {
        return Math.max(asDate - Date.now(), 0);
    }

    return scheduled;
}

export function hasExhaustedRetries(attempts: number): boolean {
    return attempts > RETRY_DELAYS_MS.length;
}
