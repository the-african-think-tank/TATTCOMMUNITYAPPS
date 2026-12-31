import { normalizePhoneToE164 } from './phone.util';

describe('phone E.164', () => {
    it('accepts E.164 numbers and rejects invalid values', () => {
        expect(normalizePhoneToE164('+1 214 555 0123')).toBe('+12145550123');
        expect(normalizePhoneToE164('2145550123')).toBeNull();
        expect(normalizePhoneToE164('')).toBeNull();
    });
});
