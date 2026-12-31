export class OutboundHttpError extends Error {
    constructor(
        message: string,
        readonly status: number,
        readonly retryAfter?: string | null,
        readonly body?: string,
    ) {
        super(message);
    }
}

export async function outboundFetch(
    url: string,
    init: RequestInit,
): Promise<{ status: number; body: string; retryAfter: string | null }> {
    const response = await fetch(url, init);
    const body = await response.text();
    const retryAfter = response.headers.get('retry-after');
    if (!response.ok) {
        throw new OutboundHttpError(
            `Outbound request failed with status ${response.status}`,
            response.status,
            retryAfter,
            body,
        );
    }
    return { status: response.status, body, retryAfter };
}
