import { ForbiddenException } from '@nestjs/common';
import { CommunityTier, SystemRole } from '../iam/enums/roles.enum';
import { ConnectionsService } from './connections.service';

describe('ConnectionsService member directory access', () => {
    const userRepo = { findAndCountAll: jest.fn(), findByPk: jest.fn() };
    const connectionRepo = { count: jest.fn() };
    const businessPartnerRepo = { findOne: jest.fn() };
    const service = new ConnectionsService(
        connectionRepo as never,
        userRepo as never,
        businessPartnerRepo as never,
        {} as never,
        {} as never,
    );

    beforeEach(() => {
        jest.clearAllMocks();
        userRepo.findAndCountAll.mockResolvedValue({ rows: [], count: 0 });
        connectionRepo.count.mockResolvedValue(0);
        businessPartnerRepo.findOne.mockResolvedValue(null);
    });

    it('blocks free members from listing the directory', async () => {
        await expect(service.getAllMembers({}, {
            id: 'free-member',
            communityTier: CommunityTier.FREE,
            systemRole: SystemRole.COMMUNITY_MEMBER,
        } as never)).rejects.toBeInstanceOf(ForbiddenException);

        expect(userRepo.findAndCountAll).not.toHaveBeenCalled();
    });

    it('allows a free member to retrieve only their own profile', async () => {
        const freeMember = {
            id: 'free-member',
            communityTier: CommunityTier.FREE,
            systemRole: SystemRole.COMMUNITY_MEMBER,
        } as never;
        await expect(service.getMemberProfile('another-member', freeMember))
            .rejects.toBeInstanceOf(ForbiddenException);

        userRepo.findByPk.mockResolvedValue({
            id: 'free-member',
            isActive: true,
            toJSON: () => ({ id: 'free-member' }),
        });
        await expect(service.getMemberProfile('free-member', freeMember))
            .resolves.toEqual({ id: 'free-member', connectionCount: 0, businessId: null });
    });

    it('includes the approved business directory id on a member profile', async () => {
        const paidMember = {
            id: 'ubuntu-member',
            communityTier: CommunityTier.UBUNTU,
            systemRole: SystemRole.COMMUNITY_MEMBER,
        } as never;
        userRepo.findByPk.mockResolvedValue({
            id: 'kiongozi-member',
            isActive: true,
            toJSON: () => ({ id: 'kiongozi-member', communityTier: CommunityTier.KIONGOZI }),
        });
        businessPartnerRepo.findOne.mockResolvedValue({ id: 'business-123' });

        await expect(service.getMemberProfile('kiongozi-member', paidMember)).resolves.toEqual({
            id: 'kiongozi-member',
            communityTier: CommunityTier.KIONGOZI,
            connectionCount: 0,
            businessId: 'business-123',
        });
        expect(businessPartnerRepo.findOne).toHaveBeenCalledWith({
            where: { submittedById: 'kiongozi-member', status: 'APPROVED' },
            attributes: ['id'],
        });
    });

    it.each([CommunityTier.UBUNTU, CommunityTier.IMANI, CommunityTier.KIONGOZI])(
        'allows %s members to use the directory',
        async (tier) => {
            await expect(service.getAllMembers({}, {
                id: 'paid-member',
                communityTier: tier,
                systemRole: SystemRole.COMMUNITY_MEMBER,
            } as never)).resolves.toEqual({
                members: [],
                meta: { total: 0, page: 1, limit: 10, totalPages: 0 },
            });
        },
    );

    it('allows staff to use the directory regardless of membership tier', async () => {
        await expect(service.getAllMembers({}, {
            id: 'staff-member',
            communityTier: CommunityTier.FREE,
            systemRole: SystemRole.ADMIN,
        } as never)).resolves.toMatchObject({ members: [] });
    });
});
