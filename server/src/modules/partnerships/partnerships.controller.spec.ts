import { SystemRole, CommunityTier } from '../iam/enums/roles.enum';
import { PartnershipController } from './partnerships.controller';

describe('PartnershipController membership access', () => {
    const partnershipService = {
        findAll: jest.fn(),
        findOne: jest.fn(),
    };
    const controller = new PartnershipController(partnershipService as never);

    beforeEach(() => {
        jest.clearAllMocks();
    });

    it('locks partner benefits for free users and omits redemption details', async () => {
        partnershipService.findAll.mockResolvedValue([{
            toJSON: () => ({
                id: 'partner-1',
                name: 'Partner',
                tierAccess: ['FREE', 'UBUNTU'],
                redemptionLink: 'https://partner.example/redeem',
                redemptionInstructions: 'Use code TATT',
            }),
        }]);

        const [partner] = await controller.getMyBenefits({
            user: {
                systemRole: SystemRole.COMMUNITY_MEMBER,
                communityTier: CommunityTier.FREE,
            },
        });

        expect(partner.isLocked).toBe(true);
        expect(partner).not.toHaveProperty('redemptionLink');
        expect(partner).not.toHaveProperty('redemptionInstructions');
    });

    it('makes an explicitly eligible Ubuntu benefit available', async () => {
        partnershipService.findAll.mockResolvedValue([{
            toJSON: () => ({
                id: 'partner-1',
                tierAccess: ['UBUNTU', 'IMANI'],
                redemptionLink: 'https://partner.example/redeem',
            }),
        }]);

        const [partner] = await controller.getMyBenefits({
            user: {
                systemRole: SystemRole.COMMUNITY_MEMBER,
                communityTier: CommunityTier.UBUNTU,
            },
        });

        expect(partner.isLocked).toBe(false);
        expect(partner.redemptionLink).toBe('https://partner.example/redeem');
    });

    it.each([
        [CommunityTier.UBUNTU, true],
        [CommunityTier.IMANI, false],
        [CommunityTier.KIONGOZI, false],
    ])('applies Imani-level partner access to %s members: %s', async (tier, expectedLocked) => {
        partnershipService.findAll.mockResolvedValue([{
            toJSON: () => ({ id: 'partner-1', tierAccess: ['IMANI'] }),
        }]);

        const [partner] = await controller.getMyBenefits({
            user: { systemRole: SystemRole.COMMUNITY_MEMBER, communityTier: tier },
        });

        expect(partner.isLocked).toBe(expectedLocked);
    });

    it('keeps details locked when a free member requests a partner directly', async () => {
        partnershipService.findOne.mockResolvedValue({
            tierQuotas: { FREE: 0 },
            toJSON: () => ({
                id: 'partner-1',
                tierAccess: ['FREE', 'UBUNTU'],
                redemptionLink: 'https://partner.example/redeem',
                redemptionInstructions: 'Use code TATT',
            }),
        });

        const partner = await controller.findOne('partner-1', {
            user: { systemRole: SystemRole.COMMUNITY_MEMBER, communityTier: CommunityTier.FREE },
        });

        expect(partner.isLocked).toBe(true);
        expect(partner).not.toHaveProperty('redemptionLink');
        expect(partner).not.toHaveProperty('redemptionInstructions');
    });
});
