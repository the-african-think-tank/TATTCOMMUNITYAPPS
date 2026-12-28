export type MembershipTier = "FREE" | "UBUNTU" | "IMANI" | "KIONGOZI";

const TIER_RANK: Record<MembershipTier, number> = {
  FREE: 0,
  UBUNTU: 1,
  IMANI: 2,
  KIONGOZI: 3,
};

export function hasTierAccess(
  currentTier: string | null | undefined,
  minimumTier: string,
): boolean {
  const currentRank = TIER_RANK[(currentTier || "FREE").toUpperCase() as MembershipTier];
  const minimumRank = TIER_RANK[minimumTier.toUpperCase() as MembershipTier];
  return currentRank !== undefined && minimumRank !== undefined && currentRank >= minimumRank;
}

export function hasEventTierAccess(
  currentTier: string | null | undefined,
  targetTiers: readonly string[] | null | undefined,
): boolean {
  return Boolean(targetTiers?.some((minimumTier) => hasTierAccess(currentTier, minimumTier)));
}

export function hasMemberDirectoryAccess(
  currentTier: string | null | undefined,
  isStaff = false,
): boolean {
  return isStaff || hasTierAccess(currentTier, "UBUNTU");
}
