import { CommunityTier, SystemRole } from '../iam/enums/roles.enum';
import { Op } from 'sequelize';
import { calculateMembershipGrowthRate, MembershipService } from './membership.service';

describe('calculateMembershipGrowthRate', () => {
    it('calculates relative change from the previous period', () => {
        expect(calculateMembershipGrowthRate(3, 1)).toBe('+200.0%');
        expect(calculateMembershipGrowthRate(1, 2)).toBe('-50.0%');
    });

    it('does not present a fabricated percentage when there is no previous-period baseline', () => {
        expect(calculateMembershipGrowthRate(0, 0)).toBe('0%');
        expect(calculateMembershipGrowthRate(2, 0)).toBe('—');
    });
});

describe('MembershipService default plan benefits', () => {
    const createPlan = jest.fn().mockImplementation(async (plan: Record<string, unknown>) => plan);
    const planRepo = {
        count: jest.fn().mockResolvedValue(0),
        create: createPlan,
    };
    const service = new MembershipService(
        {} as never,
        planRepo as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        { get: jest.fn().mockReturnValue('test') } as never,
        {} as never,
    );

    const plansByTier = async () => {
        await service.onApplicationBootstrap();
        return new Map(
            createPlan.mock.calls.map(([plan]) => [String(plan.tier), plan]),
        );
    };

    const featuresFor = (plan: Record<string, unknown>) =>
        Array.isArray(plan.features)
            ? plan.features.filter((feature): feature is string => typeof feature === 'string')
            : [];

    const controlFor = (plan: Record<string, unknown>, title: string) => {
        const controls = Array.isArray(plan.accessControls)
            ? plan.accessControls as { title: string; enabled: boolean }[]
            : [];
        return controls.find((control) => control.title === title)?.enabled;
    };

    beforeEach(() => {
        jest.clearAllMocks();
        planRepo.count.mockResolvedValue(0);
    });

    describe('MembershipService membership analytics', () => {
        it('compares member signups over matching month-to-date periods and excludes staff', async () => {
            jest.useFakeTimers().setSystemTime(new Date(2026, 11, 26, 18, 13, 25));
            const currentSignups = {
                [CommunityTier.FREE]: 3,
                [CommunityTier.UBUNTU]: 1,
                [CommunityTier.IMANI]: 0,
                [CommunityTier.KIONGOZI]: 2,
            };
            const previousSignups = {
                [CommunityTier.FREE]: 2,
                [CommunityTier.UBUNTU]: 2,
                [CommunityTier.IMANI]: 0,
                [CommunityTier.KIONGOZI]: 0,
            };
            const currentMembers = {
                [CommunityTier.FREE]: 60,
                [CommunityTier.UBUNTU]: 3,
                [CommunityTier.IMANI]: 2,
                [CommunityTier.KIONGOZI]: 0,
            };
            const userRepo = {
                findAll: jest.fn().mockResolvedValue([]),
                count: jest.fn().mockImplementation(({ where }: { where: Record<PropertyKey, any> }) => {
                    if (!where.createdAt) return Promise.resolve(currentMembers[where.communityTier as CommunityTier]);
                    return Promise.resolve(
                        (where.createdAt[Op.gte] as Date).getMonth() === 11
                            ? currentSignups[where.communityTier as CommunityTier]
                            : previousSignups[where.communityTier as CommunityTier],
                    );
                }),
            };
            const service = new MembershipService(
                {} as never,
                {} as never,
                {} as never,
                userRepo as never,
                {} as never,
                {} as never,
                {} as never,
                {} as never,
                {} as never,
                {} as never,
            );

            try {
                const analytics = await service.getMembershipAnalytics();

                expect(analytics.stats).toMatchObject({
                    total: 65,
                    free: 60,
                    ubuntu: 3,
                    imani: 2,
                    kiongozi: 0,
                    freeRate: '+50.0%',
                    ubuntuRate: '-50.0%',
                    imaniRate: '0%',
                    kiongoziRate: '—',
                });
                expect(userRepo.count).toHaveBeenCalledWith(expect.objectContaining({
                    where: expect.objectContaining({ systemRole: SystemRole.COMMUNITY_MEMBER }),
                }));

                const previousPeriod = userRepo.count.mock.calls
                    .map(([options]) => options.where.createdAt)
                    .find((createdAt) => createdAt?.[Op.gte]?.getMonth() === 10);
                expect(previousPeriod?.[Op.lt]).toEqual(new Date(2026, 10, 26, 18, 13, 25));
            } finally {
                jest.useRealTimers();
            }
        });
    });

    it('matches the core feature progression from Sankofa through Kiongozi', async () => {
        const plans = await plansByTier();
        const free = plans.get(CommunityTier.FREE)!;
        const ubuntu = plans.get(CommunityTier.UBUNTU)!;
        const imani = plans.get(CommunityTier.IMANI)!;
        const kiongozi = plans.get(CommunityTier.KIONGOZI)!;

        expect(featuresFor(free)).toEqual(expect.arrayContaining([
            'Access to chapter events',
            'Basic community forums',
            'Newsletter updates',
            'Premium Resource Library',
            '25% off TATT Events',
        ]));
        expect(featuresFor(ubuntu)).toEqual(expect.arrayContaining([
            'Member directory & networking',
            'Job board access',
            'Discounts from TATT business partners',
            'Coursera Career Academy license ($399 value for $99)',
            'Digital ID card, TATT T-shirt & discounted event access',
        ]));
        expect(featuresFor(imani)).toEqual(expect.arrayContaining([
            'All Ubuntu features',
            'Exclusive 1-on-1 mentorship opportunities',
            'Full access to the training & recordings library',
            'Private investment & founder access sessions',
            'Career mobility support: resume coaching, upskilling & placement with Fortune 500 partners',
        ]));
        expect(featuresFor(kiongozi)).toEqual(expect.arrayContaining([
            'All Imani features',
            'Spotlight in the annual business feature',
            'Free job & staffing posts on the TATT job board',
            'Small business coaching & capital-readiness support via BizGuider',
        ]));
    });

    it('enables shared benefits at their minimum tier and preserves the higher-tier controls', async () => {
        const plans = await plansByTier();
        const free = plans.get(CommunityTier.FREE)!;
        const ubuntu = plans.get(CommunityTier.UBUNTU)!;
        const imani = plans.get(CommunityTier.IMANI)!;
        const kiongozi = plans.get(CommunityTier.KIONGOZI)!;

        expect(controlFor(free, 'Free vendor tables')).toBe(false);
        expect(controlFor(free, 'TATT-U job board')).toBe(false);
        expect(controlFor(free, 'Premium resource library')).toBe(true);

        expect(controlFor(ubuntu, 'Free vendor tables')).toBe(true);
        expect(controlFor(ubuntu, 'TATT-U job board')).toBe(true);
        expect(controlFor(ubuntu, 'Pitch event access')).toBe(false);
        expect(controlFor(ubuntu, 'Talent access')).toBe(false);

        expect(controlFor(imani, 'Pitch event access')).toBe(true);
        expect(controlFor(imani, 'Talent access')).toBe(true);
        expect(controlFor(imani, 'TATT-U job board')).toBe(true);

        expect(controlFor(kiongozi, 'Free vendor tables')).toBe(true);
        expect(controlFor(kiongozi, 'Pitch event access')).toBe(true);
        expect(controlFor(kiongozi, 'Talent access')).toBe(true);
        expect(controlFor(kiongozi, 'TATT-U job board')).toBe(true);
    });
});
