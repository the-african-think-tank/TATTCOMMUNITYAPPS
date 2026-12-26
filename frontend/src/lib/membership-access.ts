export type MembershipTier = "FREE" | "UBUNTU" | "IMANI" | "KIONGOZI";

const TIER_RANK: Record<MembershipTier, number> = {
  FREE: 0,
  UBUNTU: 1,
  IMANI: 2,
  KIONGOZI: 3,
};

export function hasTierAccess(
  currentTier: string | null | undefined,
  minimumTier: MembershipTier,
): boolean {
  const currentRank = TIER_RANK[(currentTier || "FREE").toUpperCase() as MembershipTier];
  return currentRank !== undefined && currentRank >= TIER_RANK[minimumTier];
}

export function hasMemberDirectoryAccess(
  currentTier: string | null | undefined,
  isStaff = false,
): boolean {
  return isStaff || hasTierAccess(currentTier, "UBUNTU");
}
