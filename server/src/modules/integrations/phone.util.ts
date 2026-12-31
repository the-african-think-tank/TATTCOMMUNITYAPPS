const E164_PATTERN = /^\+[1-9]\d{6,14}$/;

export function normalizePhoneToE164(value?: string | null): string | null {
    if (value == null) return null;
    const trimmed = String(value).trim();
    if (!trimmed) return null;

    const compact = trimmed.replace(/[^\d+]/g, '');
    if (!compact.startsWith('+')) {
        return null;
    }
    if (!E164_PATTERN.test(compact)) {
        return null;
    }
    return compact;
}

export function isValidE164(value?: string | null): boolean {
    return !!value && E164_PATTERN.test(value);
}
