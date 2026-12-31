import { User } from '../iam/entities/user.entity';
import { AccountFlags, CommunityTier } from '../iam/enums/roles.enum';

export type HubSpotContactProperties = Record<string, string>;

const WRITE_ONCE_PROPERTIES = new Set(['original_source_tatt', 'paid_join_date']);

export function toHubSpotDate(value?: Date | string | null): string | undefined {
    if (!value) return undefined;
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return undefined;
    return date.toISOString().slice(0, 10);
}

export function resolveContactType(user: User): string {
    const flags = Array.isArray(user.flags) ? user.flags : [];
    if (flags.includes(AccountFlags.VOLUNTEER)) {
        return 'VOLUNTEER';
    }
    return user.systemRole;
}

export function buildDesiredHubSpotProperties(user: User, chapterName?: string | null): HubSpotContactProperties {
    const phone = user.phone || user.phoneNumber || '';
    const isPaid = !!user.communityTier && user.communityTier !== CommunityTier.FREE;
    const properties: HubSpotContactProperties = {
        email: user.email,
        firstname: user.firstName || '',
        lastname: user.lastName || '',
        phone,
        tatt_member_id: user.tattMemberId || '',
        membership_tier: user.communityTier || CommunityTier.FREE,
        membership_status: user.isActive ? 'Active' : 'Inactive',
        tatt_lifecycle_stage: isPaid ? 'paid_member' : 'free_member',
        chapter: chapterName || '',
        email_consent: user.emailConsent ? 'true' : 'false',
        sms_consent: user.smsConsent ? 'true' : 'false',
        contact_type: resolveContactType(user),
    };

    const freeJoinDate = toHubSpotDate(user.createdAt);
    if (freeJoinDate) properties.free_join_date = freeJoinDate;

    const paidJoinDate = toHubSpotDate(user.paidStartedAt);
    if (paidJoinDate) properties.paid_join_date = paidJoinDate;

    if (user.sourceFirstTouch) properties.original_source_tatt = user.sourceFirstTouch;
    if (user.sourceUtmCampaign) properties.utm_campaign_signup = user.sourceUtmCampaign;
    if (user.sourceRef) properties.referral_code = user.sourceRef;
    if (user.consentTimestamp) properties.consent_timestamp = new Date(user.consentTimestamp).toISOString();
    if (user.consentTextVersion) properties.consent_text_version = user.consentTextVersion;

    return properties;
}

function normalizeHubSpotValue(value: unknown): string {
    if (value == null) return '';
    return String(value).trim();
}

export function diffHubSpotProperties(
    desired: HubSpotContactProperties,
    existing?: Record<string, unknown> | null,
): HubSpotContactProperties {
    const changed: HubSpotContactProperties = {};
    for (const [key, value] of Object.entries(desired)) {
        if (key === 'lifecyclestage') continue;

        const current = normalizeHubSpotValue(existing?.[key]);
        if (WRITE_ONCE_PROPERTIES.has(key)) {
            if (!current && value) {
                changed[key] = value;
            }
            continue;
        }

        if (normalizeHubSpotValue(value) !== current) {
            changed[key] = value;
        }
    }
    return changed;
}
