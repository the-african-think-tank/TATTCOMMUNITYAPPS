import { CommunityTier } from '../iam/enums/roles.enum';
import { MembershipService } from './membership.service';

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
