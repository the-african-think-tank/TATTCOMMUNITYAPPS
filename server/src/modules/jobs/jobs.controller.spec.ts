import { ForbiddenException } from '@nestjs/common';
import { CommunityTier, SystemRole } from '../iam/enums/roles.enum';
import { JobsController } from './jobs.controller';

describe('JobsController membership access', () => {
    const jobsService = {
        getListings: jest.fn(),
        createMemberListing: jest.fn(),
        getMarketInsights: jest.fn(),
        getSavedListings: jest.fn(),
        getSavedJobIds: jest.fn(),
        getAppliedJobIds: jest.fn(),
        getJobAlerts: jest.fn(),
        createJobAlert: jest.fn(),
        deleteJobAlert: jest.fn(),
        getListingById: jest.fn(),
        apply: jest.fn(),
        toggleSaved: jest.fn(),
        submitCommunitySource: jest.fn(),
    };
    const controller = new JobsController(jobsService as never);

    const requestFor = (communityTier: CommunityTier) => ({
        user: { id: 'member-1', systemRole: SystemRole.COMMUNITY_MEMBER, communityTier },
    });

    const freeOnlyOperations: Array<[string, () => Promise<unknown>]> = [
        ['job listings', () => controller.getListings(requestFor(CommunityTier.FREE))],
        ['job insights', () => controller.getInsights(requestFor(CommunityTier.FREE))],
        ['saved jobs', () => controller.getSaved(requestFor(CommunityTier.FREE))],
        ['saved job IDs', () => controller.getSavedIds(requestFor(CommunityTier.FREE))],
        ['applied job IDs', () => controller.getAppliedIds(requestFor(CommunityTier.FREE))],
        ['job alerts', () => controller.getAlerts(requestFor(CommunityTier.FREE))],
        ['creating a job alert', () => controller.createAlert({ keyword: 'engineer' }, requestFor(CommunityTier.FREE))],
        ['deleting a job alert', () => controller.deleteAlert('alert-1', requestFor(CommunityTier.FREE))],
        ['job details', () => controller.getOne('job-1', requestFor(CommunityTier.FREE))],
        ['applying to a job', () => controller.apply('job-1', {} as never, requestFor(CommunityTier.FREE))],
        ['saving a job', () => controller.toggleSave('job-1', requestFor(CommunityTier.FREE))],
        ['removing a saved job', () => controller.unsave('job-1', requestFor(CommunityTier.FREE))],
        ['submitting an employer source', () => controller.submitSource('https://jobs.example', requestFor(CommunityTier.FREE))],
    ];

    beforeEach(() => {
        Object.values(jobsService).forEach((mock) => {
            mock.mockReset().mockResolvedValue({});
        });
    });

    it.each(freeOnlyOperations)('blocks free members from %s', async (_operation, run) => {
        await expect(run()).rejects.toBeInstanceOf(ForbiddenException);
        Object.values(jobsService).forEach((mock) => {
            expect(mock).not.toHaveBeenCalled();
        });
    });

    it.each([CommunityTier.UBUNTU, CommunityTier.IMANI, CommunityTier.KIONGOZI])(
        'allows %s members to use the job board',
        async (tier) => {
            await expect(controller.getListings(requestFor(tier))).resolves.toEqual({});
            expect(jobsService.getListings).toHaveBeenCalledTimes(1);
        },
    );

    it.each([CommunityTier.FREE, CommunityTier.UBUNTU, CommunityTier.IMANI])(
        'blocks %s members from posting a job',
        async (tier) => {
            await expect(controller.create({} as never, requestFor(tier)))
                .rejects.toBeInstanceOf(ForbiddenException);
            expect(jobsService.createMemberListing).not.toHaveBeenCalled();
        },
    );

    it('allows Kiongozi members to post jobs', async () => {
        await controller.create({} as never, requestFor(CommunityTier.KIONGOZI));
        expect(jobsService.createMemberListing).toHaveBeenCalledWith('member-1', {});
    });
});
