import { MemberIntegrationService } from './member-integration.service';
import { User } from '../iam/entities/user.entity';

describe('MemberIntegrationService first touch', () => {
    const service = new MemberIntegrationService({} as never, {} as never);

    it('does not overwrite an existing source', () => {
        const user = {
            sourceFirstTouch: 'utm_campaign=test-2027q1;ref=TEST01',
            sourceUtmCampaign: 'test-2027q1',
            sourceRef: 'TEST01',
        } as User;

        service.applyFirstTouch(user, { utmCampaign: 'newsletter', ref: 'OTHER' });

        expect(user.sourceFirstTouch).toBe('utm_campaign=test-2027q1;ref=TEST01');
        expect(user.sourceUtmCampaign).toBe('test-2027q1');
        expect(user.sourceRef).toBe('TEST01');
    });
});
