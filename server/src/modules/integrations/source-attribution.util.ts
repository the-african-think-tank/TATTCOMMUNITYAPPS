export type SourceAttribution = {
    utmSource?: string;
    utmMedium?: string;
    utmCampaign?: string;
    utmContent?: string;
    ref?: string;
};

const MAX_SOURCE_LENGTH = 255;

function clip(value?: string | null): string | undefined {
    if (value == null) return undefined;
    const trimmed = String(value).trim();
    if (!trimmed) return undefined;
    return trimmed.slice(0, MAX_SOURCE_LENGTH);
}

export function normalizeSourceAttribution(input?: {
    utmSource?: string;
    utmMedium?: string;
    utmCampaign?: string;
    utmContent?: string;
    ref?: string;
    utm_source?: string;
    utm_medium?: string;
    utm_campaign?: string;
    utm_content?: string;
}): SourceAttribution {
    return {
        utmSource: clip(input?.utmSource ?? input?.utm_source),
        utmMedium: clip(input?.utmMedium ?? input?.utm_medium),
        utmCampaign: clip(input?.utmCampaign ?? input?.utm_campaign),
        utmContent: clip(input?.utmContent ?? input?.utm_content),
        ref: clip(input?.ref),
    };
}

export function hasAnySource(source: SourceAttribution): boolean {
    return Boolean(source.utmSource || source.utmMedium || source.utmCampaign || source.utmContent || source.ref);
}

export function buildSourceFirstTouch(source: SourceAttribution): string {
    const parts: string[] = [];
    if (source.utmSource) parts.push(`utm_source=${source.utmSource}`);
    if (source.utmMedium) parts.push(`utm_medium=${source.utmMedium}`);
    if (source.utmCampaign) parts.push(`utm_campaign=${source.utmCampaign}`);
    if (source.utmContent) parts.push(`utm_content=${source.utmContent}`);
    if (source.ref) parts.push(`ref=${source.ref}`);
    return parts.length > 0 ? parts.join(';') : 'direct';
}

export function hasStoredSource(user: {
    sourceFirstTouch?: string | null;
    sourceUtmCampaign?: string | null;
    sourceRef?: string | null;
    sourceUtmSource?: string | null;
}): boolean {
    return Boolean(user.sourceFirstTouch || user.sourceUtmCampaign || user.sourceRef || user.sourceUtmSource);
}
