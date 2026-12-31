import { buildSourceFirstTouch, hasStoredSource, normalizeSourceAttribution } from './source-attribution.util';

describe('source attribution', () => {
    it('builds a first-touch string from campaign params', () => {
        const source = normalizeSourceAttribution({ utm_campaign: 'test-2027q1', ref: 'TEST01' });
        expect(buildSourceFirstTouch(source)).toBe('utm_campaign=test-2027q1;ref=TEST01');
    });

    it('treats an existing source as first-touch already stored', () => {
        expect(hasStoredSource({ sourceFirstTouch: 'direct' })).toBe(true);
        expect(hasStoredSource({})).toBe(false);
    });
});
