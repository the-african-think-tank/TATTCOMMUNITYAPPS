import { ForbiddenException } from '@nestjs/common';
import { CommunityTier, SystemRole } from '../iam/enums/roles.enum';
import { RecommenderService } from './recommender.service';

describe('RecommenderService membership access', () => {
    const userRepo = { findByPk: jest.fn(), findAll: jest.fn() };
    const connectionRepo = { findAll: jest.fn() };
    const service = new RecommenderService(userRepo as never, connectionRepo as never);

    beforeEach(() => {
        jest.clearAllMocks();
        userRepo.findAll.mockResolvedValue([]);
        connectionRepo.findAll.mockResolvedValue([]);
    });

    it('does not disclose member recommendations to free members', async () => {
        await expect(service.getRecommendations({
            id: 'free-member',
            communityTier: CommunityTier.FREE,
            systemRole: SystemRole.COMMUNITY_MEMBER,
        } as never)).rejects.toBeInstanceOf(ForbiddenException);

        expect(userRepo.findByPk).not.toHaveBeenCalled();
        expect(connectionRepo.findAll).not.toHaveBeenCalled();
        expect(userRepo.findAll).not.toHaveBeenCalled();
    });

    it('allows Ubuntu and higher members to access recommendations', async () => {
        userRepo.findByPk.mockResolvedValue({
            interests: [],
            industry: null,
            chapterId: null,
        });

        await expect(service.getRecommendations({
            id: 'ubuntu-member',
            communityTier: CommunityTier.UBUNTU,
            systemRole: SystemRole.COMMUNITY_MEMBER,
        } as never)).resolves.toEqual([]);

        expect(userRepo.findByPk).toHaveBeenCalledTimes(1);
    });
});
