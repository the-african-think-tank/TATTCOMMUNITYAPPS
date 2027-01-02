import { CommunityTier } from '../enums/roles.enum';
import { hasEventTierAccess, hasMinimumMembershipTier, hasPartnershipTierAccess } from './membership-access';

describe('membership access rules', () => {
    it.each([
        [CommunityTier.FREE, false],
        [CommunityTier.UBUNTU, true],
        [CommunityTier.IMANI, true],
        [CommunityTier.KIONGOZI, true],
    ])('requires Ubuntu or higher for member directory and job board access: %s', (tier, allowed) => {
        expect(hasMinimumMembershipTier(tier, CommunityTier.UBUNTU)).toBe(allowed);
    });

    it.each([
        [CommunityTier.FREE, false],
        [CommunityTier.UBUNTU, false],
        [CommunityTier.IMANI, true],
        [CommunityTier.KIONGOZI, true],
    ])('requires Imani or higher for Imani-level benefits: %s', (tier, allowed) => {
        expect(hasMinimumMembershipTier(tier, CommunityTier.IMANI)).toBe(allowed);
    });

    it.each([
        [CommunityTier.FREE, false],
        [CommunityTier.UBUNTU, false],
        [CommunityTier.IMANI, false],
        [CommunityTier.KIONGOZI, true],
    ])('requires Kiongozi for Kiongozi benefits: %s', (tier, allowed) => {
        expect(hasMinimumMembershipTier(tier, CommunityTier.KIONGOZI)).toBe(allowed);
    });

    it('never grants partner benefits to the free tier, even if configured', () => {
        expect(hasPartnershipTierAccess(CommunityTier.FREE, ['FREE', 'UBUNTU'])).toBe(false);
    });

    it('normalizes tier values before applying access rules', () => {
        expect(hasMinimumMembershipTier('ubuntu', CommunityTier.UBUNTU)).toBe(true);
    });

    it('honors explicit paid-tier eligibility for partner benefits', () => {
        expect(hasPartnershipTierAccess(CommunityTier.UBUNTU, ['UBUNTU', 'IMANI'])).toBe(true);
        expect(hasPartnershipTierAccess(CommunityTier.UBUNTU, ['IMANI', 'KIONGOZI'])).toBe(false);
        expect(hasPartnershipTierAccess(CommunityTier.KIONGOZI, ['UBUNTU'])).toBe(true);
        expect(hasPartnershipTierAccess(CommunityTier.IMANI, ['UBUNTU'])).toBe(true);
    });

    it('treats event target tiers as minimum tiers inherited by higher memberships', () => {
        expect(hasEventTierAccess(CommunityTier.FREE, [CommunityTier.FREE])).toBe(true);
        expect(hasEventTierAccess(CommunityTier.KIONGOZI, [CommunityTier.FREE])).toBe(true);
        expect(hasEventTierAccess(CommunityTier.IMANI, [CommunityTier.UBUNTU])).toBe(true);
        expect(hasEventTierAccess(CommunityTier.FREE, [CommunityTier.UBUNTU])).toBe(false);
        expect(hasEventTierAccess(CommunityTier.UBUNTU, [CommunityTier.KIONGOZI])).toBe(false);
        expect(hasEventTierAccess(CommunityTier.KIONGOZI, [])).toBe(false);
    });
});
