import { CommunityTier } from '../enums/roles.enum';

const TIER_RANK: Record<CommunityTier, number> = {
    [CommunityTier.FREE]: 0,
    [CommunityTier.UBUNTU]: 1,
    [CommunityTier.IMANI]: 2,
    [CommunityTier.KIONGOZI]: 3,
};

export function hasMinimumMembershipTier(
    currentTier: CommunityTier | string | null | undefined,
    minimumTier: CommunityTier,
): boolean {
    const tier = (currentTier || CommunityTier.FREE).toUpperCase() as CommunityTier;
    const currentRank = TIER_RANK[tier];
    return currentRank !== undefined && currentRank >= TIER_RANK[minimumTier];
}

export function hasEventTierAccess(
    currentTier: CommunityTier | string | null | undefined,
    targetTiers: CommunityTier[] | null | undefined,
): boolean {
    return Array.isArray(targetTiers) &&
        targetTiers.some((minimumTier) => hasMinimumMembershipTier(currentTier, minimumTier));
}

export function hasPartnershipTierAccess(
    currentTier: CommunityTier | string | null | undefined,
    allowedTiers: string[] | null | undefined,
): boolean {
    const tier = (currentTier || CommunityTier.FREE).toUpperCase();
    if (tier === CommunityTier.FREE || !Array.isArray(allowedTiers)) return false;

    const minimumAllowedRank = allowedTiers.reduce<number | null>((minimumRank, allowedTier) => {
        if (typeof allowedTier !== 'string') return minimumRank;
        const rank = TIER_RANK[allowedTier.toUpperCase() as CommunityTier];
        if (rank === undefined) return minimumRank;
        return minimumRank === null ? rank : Math.min(minimumRank, rank);
    }, null);
    const currentRank = TIER_RANK[tier as CommunityTier];
    return minimumAllowedRank !== null &&
        currentRank !== undefined &&
        currentRank >= minimumAllowedRank;
}
