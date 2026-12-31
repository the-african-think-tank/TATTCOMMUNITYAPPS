import { CommunityTier, SystemRole, AccountFlags } from '../iam/enums/roles.enum';
import { User } from '../iam/entities/user.entity';
import { buildDesiredHubSpotProperties, diffHubSpotProperties, resolveContactType } from './hubspot.mapper';

describe('HubSpot mapper', () => {
    const member = {
        email: 'member@example.com',
        firstName: 'Ada',
        lastName: 'Member',
        phone: '+12145550123',
        tattMemberId: 'TATT-1007-1',
        communityTier: CommunityTier.FREE,
        isActive: true,
        systemRole: SystemRole.COMMUNITY_MEMBER,
        flags: [],
        createdAt: new Date('2026-12-31T10:00:00.000Z'),
        emailConsent: true,
        smsConsent: true,
        consentTimestamp: new Date('2026-12-31T10:00:00.000Z'),
        consentTextVersion: '2026-12-a',
        sourceFirstTouch: 'utm_campaign=test-2027q1;ref=TEST01',
        sourceUtmCampaign: 'test-2027q1',
        sourceRef: 'TEST01',
        paidStartedAt: null,
    } as unknown as User;

    it('does not write HubSpot lifecyclestage', () => {
        const desired = buildDesiredHubSpotProperties(member, 'Global Chapter');
        expect(desired.lifecyclestage).toBeUndefined();
        expect(desired.tatt_lifecycle_stage).toBe('free_member');
    });

    it('keeps write-once original_source_tatt and paid_join_date when already populated', () => {
        const desired = buildDesiredHubSpotProperties({
            ...member,
            communityTier: CommunityTier.UBUNTU,
            paidStartedAt: new Date('2027-01-15T00:00:00.000Z'),
            sourceFirstTouch: 'utm_source=newsletter',
        } as unknown as User, 'Global Chapter');

        const changed = diffHubSpotProperties(desired, {
            original_source_tatt: 'utm_campaign=test-2027q1;ref=TEST01',
            paid_join_date: '2027-01-02',
            membership_tier: 'FREE',
        });

        expect(changed.original_source_tatt).toBeUndefined();
        expect(changed.paid_join_date).toBeUndefined();
        expect(changed.membership_tier).toBe('UBUNTU');
    });

    it('marks approved volunteers separately from community members', () => {
        expect(resolveContactType(member)).toBe(SystemRole.COMMUNITY_MEMBER);
        expect(resolveContactType({ ...member, flags: [AccountFlags.VOLUNTEER] } as unknown as User)).toBe('VOLUNTEER');
    });
});
