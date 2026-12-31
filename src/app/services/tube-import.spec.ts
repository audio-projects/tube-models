import { TubeInformation } from '../components/tube-information';
import { parseImportedTube } from './tube-import';

describe('tube-import / parseImportedTube', () => {
    const exportedTube: TubeInformation = {
        id: 'stored-id',
        name: 'ECC83',
        manufacturer: 'Mullard',
        comments: 'Audio triode',
        lastUpdatedOn: '2026-12-30',
        type: 'Triode',
        owner: 'original-owner',
        datasheetUrl: 'https://example.com/ecc83.pdf',
        maximumPlateVoltage: 300,
        maximumPlateDissipation: 1.2,
        ccg1: 1.6,
        files: [
            {
                name: 'ecc83.utd',
                measurementType: 'IP_VA_VG_VH',
                measurementTypeLabel: 'Ia(Va, Vg)',
                egOffset: 0,
                series: [
                    {
                        eg: -1,
                        points: [{ index: 1, ip: 1.2, eg: -1, ep: 100, es: 0, is: 0, eh: 6.3 }]
                    }
                ]
            }
        ],
        triodeModelParameters: { mu: 100, ex: 1.4, kg1: 1060, kp: 600, kvb: 300, calculatedOn: '2026-12-30T12:00:00.000Z', rmse: 0.5 }
    };

    it('should round-trip an exported tube json as a new tube owned by the current user', () => {
        // arrange
        const content = JSON.stringify(exportedTube, null, 2);
        // act
        const result = parseImportedTube(content, 'current-user');
        // assert
        expect(result.error).toBeUndefined();
        expect(result.tube).toBeTruthy();
        expect(result.tube?.name).toBe(exportedTube.name);
        expect(result.tube?.manufacturer).toBe(exportedTube.manufacturer);
        expect(result.tube?.comments).toBe(exportedTube.comments);
        expect(result.tube?.lastUpdatedOn).toBe(exportedTube.lastUpdatedOn);
        expect(result.tube?.type).toBe(exportedTube.type);
        expect(result.tube?.owner).toBe('current-user');
        expect(result.tube?.datasheetUrl).toBe(exportedTube.datasheetUrl);
        expect(result.tube?.maximumPlateVoltage).toBe(300);
        expect(result.tube?.maximumPlateDissipation).toBe(1.2);
        expect(result.tube?.ccg1).toBe(1.6);
        expect(result.tube?.files).toEqual(exportedTube.files);
        expect(result.tube?.triodeModelParameters).toEqual(exportedTube.triodeModelParameters);
    });

    it('should strip the stored id and replace the imported owner', () => {
        // arrange
        const content = JSON.stringify({ ...exportedTube, id: 'old-document', owner: 'other-user' });
        // act
        const result = parseImportedTube(content, 'current-user');
        // assert
        expect(result.tube?.owner).toBe('current-user');
        expect(result.tube && 'id' in result.tube).toBeFalse();
        expect(result.error).toBeUndefined();
    });

    it('should reject malformed json syntax', () => {
        // arrange
        const content = '{"name":';
        // act
        const result = parseImportedTube(content, 'current-user');
        // assert
        expect(result.error).toBe('Invalid JSON file. Please select a tube JSON export.');
        expect(result.tube).toBeUndefined();
    });

    it('should reject non-object json roots', () => {
        // arrange
        const arrayContent = '[]';
        const nullContent = 'null';
        const stringContent = '"tube"';
        // act
        const arrayResult = parseImportedTube(arrayContent, 'current-user');
        const nullResult = parseImportedTube(nullContent, 'current-user');
        const stringResult = parseImportedTube(stringContent, 'current-user');
        // assert
        expect(arrayResult.error).toBe('Tube JSON must contain a single tube object.');
        expect(nullResult.error).toBe('Tube JSON must contain a single tube object.');
        expect(stringResult.error).toBe('Tube JSON must contain a single tube object.');
    });

    it('should reject a blank tube name', () => {
        // arrange
        const content = JSON.stringify({ ...exportedTube, name: '   ' });
        // act
        const result = parseImportedTube(content, 'current-user');
        // assert
        expect(result.error).toBe('Tube name is required');
        expect(result.tube).toBeUndefined();
    });

    it('should reject an unsupported tube type', () => {
        // arrange
        const content = JSON.stringify({ ...exportedTube, type: 'Diode' } as unknown as TubeInformation);
        // act
        const result = parseImportedTube(content, 'current-user');
        // assert
        expect(result.error).toBe('Tube type must be Triode, Pentode, or Tetrode.');
        expect(result.tube).toBeUndefined();
    });

    it('should reject invalid files data', () => {
        // arrange
        const content = JSON.stringify({ ...exportedTube, files: 'invalid' } as unknown as TubeInformation);
        // act
        const result = parseImportedTube(content, 'current-user');
        // assert
        expect(result.error).toBe('Tube files must be a list.');
        expect(result.tube).toBeUndefined();
    });

    it('should reject invalid model parameters', () => {
        // arrange
        const content = JSON.stringify({ ...exportedTube, triodeModelParameters: { mu: '100' } } as unknown as TubeInformation);
        // act
        const result = parseImportedTube(content, 'current-user');
        // assert
        expect(result.error).toBe('Triode model parameters contain invalid values.');
        expect(result.tube).toBeUndefined();
    });

    it('should reject an unsupported top-level field', () => {
        // arrange
        const content = JSON.stringify({ ...exportedTube, unexpected: true } as unknown as TubeInformation);
        // act
        const result = parseImportedTube(content, 'current-user');
        // assert
        expect(result.error).toBe('Tube contains an unsupported field "unexpected".');
        expect(result.tube).toBeUndefined();
    });

    it('should reject a non-https datasheet url', () => {
        // arrange
        const content = JSON.stringify({ ...exportedTube, datasheetUrl: 'http://example.com/ecc83.pdf' });
        // act
        const result = parseImportedTube(content, 'current-user');
        // assert
        expect(result.error).toBe('Datasheet URL must use https://.');
        expect(result.tube).toBeUndefined();
    });

    it('should reject an oversized tube payload', () => {
        // arrange
        const points = Array.from({ length: 16000 }, (_, index) => ({ index, ip: 0, eg: 0, ep: 0, es: 0, is: 0, eh: 0 }));
        const content = JSON.stringify({
            ...exportedTube,
            files: [
                {
                    name: 'oversized.utd',
                    measurementType: 'IP_VA_VG_VH',
                    measurementTypeLabel: 'Ia(Va, Vg)',
                    egOffset: 0,
                    series: [{ points }]
                }
            ]
        });
        // act
        const result = parseImportedTube(content, 'current-user');
        // assert
        expect(result.error).toBe('Tube data is too large to save (maximum 900000 bytes).');
        expect(result.tube).toBeUndefined();
    });

    it('should reject an empty owner uid', () => {
        // arrange
        const content = JSON.stringify(exportedTube);
        // act
        const result = parseImportedTube(content, '   ');
        // assert
        expect(result.error).toBe('A signed-in user is required to import tubes.');
        expect(result.tube).toBeUndefined();
    });

    it('should default absent optional metadata when importing minimal valid json', () => {
        // arrange
        const content = JSON.stringify({ name: 'ECC83', type: 'Triode', files: [] });
        // act
        const result = parseImportedTube(content, 'current-user');
        // assert
        expect(result.error).toBeUndefined();
        expect(result.tube?.owner).toBe('current-user');
        expect(result.tube?.manufacturer).toBe('');
        expect(result.tube?.comments).toBe('');
        expect(result.tube?.lastUpdatedOn).toBe('');
    });

    it('should accept an exported tube json with a utf-8 byte order mark', () => {
        // arrange
        const content = `\uFEFF${JSON.stringify(exportedTube)}`;
        // act
        const result = parseImportedTube(content, 'current-user');
        // assert
        expect(result.error).toBeUndefined();
        expect(result.tube?.name).toBe('ECC83');
        expect(result.tube?.owner).toBe('current-user');
    });

    it('should reject a prototype-polluting top-level key', () => {
        // arrange
        const content = '{"name":"ECC83","type":"Triode","files":[],"__proto__":{"owner":"attacker"}}';
        // act
        const result = parseImportedTube(content, 'current-user');
        // assert
        expect(result.error).toBe('Tube contains an unsupported field "__proto__".');
        expect(result.tube).toBeUndefined();
    });

    it('should reject unknown nested file fields', () => {
        // arrange
        const content = JSON.stringify({
            ...exportedTube,
            files: [{ ...exportedTube.files[0], unexpected: true }]
        });
        // act
        const result = parseImportedTube(content, 'current-user');
        // assert
        expect(result.error).toBe('Tube files contain invalid data.');
        expect(result.tube).toBeUndefined();
    });
});
