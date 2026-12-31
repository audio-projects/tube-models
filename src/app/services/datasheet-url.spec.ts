import { getSafeDatasheetUrl } from './datasheet-url';

describe('datasheet-url / getSafeDatasheetUrl', () => {
    it('should accept https urls', () => {
        // act
        const result = getSafeDatasheetUrl('https://example.com/datasheets/ecc83.pdf');
        // assert
        expect(result).toBe('https://example.com/datasheets/ecc83.pdf');
    });

    it('should reject http urls', () => {
        // act
        const result = getSafeDatasheetUrl('http://example.com/datasheets/ecc83.pdf');
        // assert
        expect(result).toBeNull();
    });

    it('should trim surrounding whitespace from valid urls', () => {
        // act
        const result = getSafeDatasheetUrl('  https://example.com/datasheet.pdf  ');
        // assert
        expect(result).toBe('https://example.com/datasheet.pdf');
    });

    it('should reject javascript urls', () => {
        // act
        const result = getSafeDatasheetUrl('javascript:alert(1)');
        // assert
        expect(result).toBeNull();
    });

    it('should reject data urls', () => {
        // act
        const result = getSafeDatasheetUrl('data:text/html,<script>alert(1)</script>');
        // assert
        expect(result).toBeNull();
    });

    it('should reject relative urls', () => {
        // act
        const relativePath = getSafeDatasheetUrl('/datasheets/ecc83.pdf');
        const relativeWithoutSlash = getSafeDatasheetUrl('datasheets/ecc83.pdf');
        // assert
        expect(relativePath).toBeNull();
        expect(relativeWithoutSlash).toBeNull();
    });

    it('should reject non-http schemes', () => {
        // act
        const ftpResult = getSafeDatasheetUrl('ftp://example.com/datasheet.pdf');
        const mailtoResult = getSafeDatasheetUrl('mailto:support@example.com');
        // assert
        expect(ftpResult).toBeNull();
        expect(mailtoResult).toBeNull();
    });

    it('should reject malformed urls', () => {
        // act
        const result = getSafeDatasheetUrl('http://');
        // assert
        expect(result).toBeNull();
    });

    it('should reject urls with an uppercase scheme', () => {
        // act
        const result = getSafeDatasheetUrl('HTTPS://example.com/datasheet.pdf');
        // assert
        expect(result).toBeNull();
    });

    it('should reject urls with an internal space', () => {
        // act
        const result = getSafeDatasheetUrl('https://example.com/ecc83 datasheet.pdf');
        // assert
        expect(result).toBeNull();
    });

    it('should reject urls missing the double slash', () => {
        // act
        const result = getSafeDatasheetUrl('https:example.com/datasheet.pdf');
        // assert
        expect(result).toBeNull();
    });

    it('should return null when datasheet url is undefined', () => {
        // act
        const result = getSafeDatasheetUrl(undefined);
        // assert
        expect(result).toBeNull();
    });

    it('should return null when datasheet url is blank', () => {
        // act
        const emptyResult = getSafeDatasheetUrl('');
        const whitespaceResult = getSafeDatasheetUrl('   ');
        // assert
        expect(emptyResult).toBeNull();
        expect(whitespaceResult).toBeNull();
    });
});
