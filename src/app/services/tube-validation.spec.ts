import { fileParserService } from './file-parser-service';
import { TubeValidationInput, validateTubeForSave } from './tube-validation';

describe('tube-validation / validateTubeForSave', () => {
    it('should accept a valid tube with files, specifications, and model parameters', () => {
        // arrange
        const tube: TubeValidationInput = {
            name: 'ECC83',
            manufacturer: 'Mullard',
            comments: 'Audio triode',
            lastUpdatedOn: '2026-12-30',
            type: 'Triode',
            owner: 'alice',
            datasheetUrl: 'https://example.com/ecc83.pdf',
            maximumPlateVoltage: 300,
            maximumPlateDissipation: 1.2,
            ccg1: 1.6,
            heaterCurrent: 0.3,
            files: [
                {
                    name: 'ecc83.utd',
                    measurementType: 'IP_VA_VG_VH',
                    measurementTypeLabel: 'Ia(Va, Vg) with Vh≈6.3V',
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
        // act
        const result = validateTubeForSave(tube);
        // assert
        expect(result).toBeNull();
    });

    it('should accept a tube with an empty datasheet url', () => {
        // arrange
        const tube: TubeValidationInput = {
            name: 'ECC83',
            manufacturer: '',
            comments: '',
            lastUpdatedOn: '2026-12-30',
            type: 'Triode',
            files: [],
            datasheetUrl: ''
        };
        // act
        const result = validateTubeForSave(tube);
        // assert
        expect(result).toBeNull();
    });

    it('should reject a whitespace-only name', () => {
        // arrange
        const tube: TubeValidationInput = {
            name: '   ',
            manufacturer: '',
            comments: '',
            lastUpdatedOn: '2026-12-30',
            type: 'Triode',
            files: []
        };
        // act
        const result = validateTubeForSave(tube);
        // assert
        expect(result).toBe('Tube name is required');
    });

    it('should reject a name longer than the limit', () => {
        // arrange
        const tube: TubeValidationInput = {
            name: 'a'.repeat(201),
            manufacturer: '',
            comments: '',
            lastUpdatedOn: '2026-12-30',
            type: 'Triode',
            files: []
        };
        // act
        const result = validateTubeForSave(tube);
        // assert
        expect(result).toBe('Tube name must be 200 characters or fewer.');
    });

    it('should reject an unsupported tube type', () => {
        // arrange
        const tube = {
            name: 'ECC83',
            manufacturer: '',
            comments: '',
            lastUpdatedOn: '2026-12-30',
            type: 'Diode',
            files: []
        } as unknown as TubeValidationInput;
        // act
        const result = validateTubeForSave(tube);
        // assert
        expect(result).toBe('Tube type must be Triode, Pentode, or Tetrode.');
    });

    it('should reject a non-numeric electrical specification', () => {
        // arrange
        const tube = {
            name: 'ECC83',
            manufacturer: '',
            comments: '',
            lastUpdatedOn: '2026-12-30',
            type: 'Triode',
            files: [],
            maximumPlateVoltage: '300'
        } as unknown as TubeValidationInput;
        // act
        const result = validateTubeForSave(tube);
        // assert
        expect(result).toBe('Invalid numeric value for maximumPlateVoltage.');
    });

    it('should reject a non-https datasheet url', () => {
        // arrange
        const tube: TubeValidationInput = {
            name: 'ECC83',
            manufacturer: '',
            comments: '',
            lastUpdatedOn: '2026-12-30',
            type: 'Triode',
            files: [],
            datasheetUrl: 'http://example.com/ecc83.pdf'
        };
        // act
        const result = validateTubeForSave(tube);
        // assert
        expect(result).toBe('Datasheet URL must use https://.');
    });

    it('should reject a datasheet url with surrounding whitespace', () => {
        // arrange
        const tube: TubeValidationInput = {
            name: 'ECC83',
            manufacturer: '',
            comments: '',
            lastUpdatedOn: '2026-12-30',
            type: 'Triode',
            files: [],
            datasheetUrl: ' https://example.com/ecc83.pdf '
        };
        // act
        const result = validateTubeForSave(tube);
        // assert
        expect(result).toBe('Datasheet URL must use https://.');
    });

    it('should reject a datasheet url with an uppercase scheme', () => {
        // arrange
        const tube: TubeValidationInput = {
            name: 'ECC83',
            manufacturer: '',
            comments: '',
            lastUpdatedOn: '2026-12-30',
            type: 'Triode',
            files: [],
            datasheetUrl: 'HTTPS://example.com/ecc83.pdf'
        };
        // act
        const result = validateTubeForSave(tube);
        // assert
        expect(result).toBe('Datasheet URL must use https://.');
    });

    it('should reject a datasheet url with an internal space', () => {
        // arrange
        const tube: TubeValidationInput = {
            name: 'ECC83',
            manufacturer: '',
            comments: '',
            lastUpdatedOn: '2026-12-30',
            type: 'Triode',
            files: [],
            datasheetUrl: 'https://example.com/ecc83 datasheet.pdf'
        };
        // act
        const result = validateTubeForSave(tube);
        // assert
        expect(result).toBe('Datasheet URL must use https://.');
    });

    it('should reject a datasheet url missing the double slash', () => {
        // arrange
        const tube: TubeValidationInput = {
            name: 'ECC83',
            manufacturer: '',
            comments: '',
            lastUpdatedOn: '2026-12-30',
            type: 'Triode',
            files: [],
            datasheetUrl: 'https:example.com/ecc83.pdf'
        };
        // act
        const result = validateTubeForSave(tube);
        // assert
        expect(result).toBe('Datasheet URL must use https://.');
    });

    it('should reject a datasheet url over the length limit', () => {
        // arrange
        const tube: TubeValidationInput = {
            name: 'ECC83',
            manufacturer: '',
            comments: '',
            lastUpdatedOn: '2026-12-30',
            type: 'Triode',
            files: [],
            datasheetUrl: `https://example.com/${'a'.repeat(2030)}`
        };
        // act
        const result = validateTubeForSave(tube);
        // assert
        expect(result).toBe('Datasheet URL must be 2048 characters or fewer.');
    });

    it('should reject an unsupported top-level field', () => {
        // arrange
        const tube = {
            name: 'ECC83',
            manufacturer: '',
            comments: '',
            lastUpdatedOn: '2026-12-30',
            type: 'Triode',
            files: [],
            unexpected: 'value'
        } as unknown as TubeValidationInput;
        // act
        const result = validateTubeForSave(tube);
        // assert
        expect(result).toBe('Tube contains an unsupported field "unexpected".');
    });

    it('should reject invalid model parameter values', () => {
        // arrange
        const tube = {
            name: 'ECC83',
            manufacturer: '',
            comments: '',
            lastUpdatedOn: '2026-12-30',
            type: 'Triode',
            files: [],
            triodeModelParameters: { mu: '100' }
        } as unknown as TubeValidationInput;
        // act
        const result = validateTubeForSave(tube);
        // assert
        expect(result).toBe('Triode model parameters contain invalid values.');
    });

    it('should reject a files field that is not a list', () => {
        // arrange
        const tube = {
            name: 'ECC83',
            manufacturer: '',
            comments: '',
            lastUpdatedOn: '2026-12-30',
            type: 'Triode',
            files: 'invalid'
        } as unknown as TubeValidationInput;
        // act
        const result = validateTubeForSave(tube);
        // assert
        expect(result).toBe('Tube files must be a list.');
    });

    it('should reject a tube with more than the maximum number of files', () => {
        // arrange
        const files = Array.from({ length: 21 }, (_, index) => ({
            name: `file-${index}.utd`,
            measurementType: 'UNKNOWN',
            measurementTypeLabel: 'Unknown',
            egOffset: 0,
            series: []
        }));
        const tube: TubeValidationInput = {
            name: 'ECC83',
            manufacturer: '',
            comments: '',
            lastUpdatedOn: '2026-12-30',
            type: 'Triode',
            files
        };
        // act
        const result = validateTubeForSave(tube);
        // assert
        expect(result).toBe('Tube can have at most 20 files.');
    });

    it('should reject invalid measurement point data', () => {
        // arrange
        const tube = {
            name: 'ECC83',
            manufacturer: '',
            comments: '',
            lastUpdatedOn: '2026-12-30',
            type: 'Triode',
            files: [
                {
                    name: 'ecc83.utd',
                    measurementType: 'IP_VA_VG_VH',
                    measurementTypeLabel: 'Ia(Va, Vg) with Vh≈6.3V',
                    egOffset: 0,
                    series: [
                        {
                            points: [{ index: 1, ip: 0.5, eg: -1, ep: '100' }]
                        }
                    ]
                }
            ]
        } as unknown as TubeValidationInput;
        // act
        const result = validateTubeForSave(tube);
        // assert
        expect(result).toBe('Tube files contain invalid data.');
    });

    it('should reject a tube with more than the maximum number of points', () => {
        // arrange
        const points = Array.from({ length: 20001 }, (_, index) => ({ index, ip: 0, eg: 0, ep: 0 }));
        const tube: TubeValidationInput = {
            name: 'ECC83',
            manufacturer: '',
            comments: '',
            lastUpdatedOn: '2026-12-30',
            type: 'Triode',
            files: [
                {
                    name: 'ecc83.utd',
                    measurementType: 'IP_VA_VG_VH',
                    measurementTypeLabel: 'Ia(Va, Vg) with Vh≈6.3V',
                    egOffset: 0,
                    series: [{ points }]
                }
            ]
        };
        // act
        const result = validateTubeForSave(tube);
        // assert
        expect(result).toBe('Tube has too many measurement points (maximum 20000).');
    });

    it('should reject a tube payload over the serialized size limit', () => {
        // arrange
        const points = Array.from({ length: 16000 }, (_, index) => ({ index, ip: 0, eg: 0, ep: 0, es: 0, is: 0, eh: 0 }));
        const tube: TubeValidationInput = {
            name: 'ECC83',
            manufacturer: '',
            comments: '',
            lastUpdatedOn: '2026-12-30',
            type: 'Triode',
            files: [
                {
                    name: 'ecc83.utd',
                    measurementType: 'IP_VA_VG_VH',
                    measurementTypeLabel: 'Ia(Va, Vg) with Vh≈6.3V',
                    egOffset: 0,
                    series: [{ points }]
                }
            ]
        };
        // act
        const result = validateTubeForSave(tube);
        // assert
        expect(result).toBe('Tube data is too large to save (maximum 900000 bytes).');
    });

    it('should accept a tube with the maximum number of files', () => {
        // arrange
        const files = Array.from({ length: 20 }, (_, index) => ({
            name: `file-${index}.utd`,
            measurementType: 'UNKNOWN',
            measurementTypeLabel: 'Unknown',
            egOffset: 0,
            series: []
        }));
        const tube: TubeValidationInput = {
            name: 'ECC83',
            manufacturer: '',
            comments: '',
            lastUpdatedOn: '2026-12-30',
            type: 'Triode',
            files
        };
        // act
        const result = validateTubeForSave(tube);
        // assert
        expect(result).toBeNull();
    });

    it('should accept a tube at the maximum point count below the size limit', () => {
        // arrange
        const points = Array.from({ length: 20000 }, () => ({ ip: 0, eg: 0, ep: 0 }));
        const tube: TubeValidationInput = {
            name: 'ECC83',
            manufacturer: '',
            comments: '',
            lastUpdatedOn: '2026-12-30',
            type: 'Triode',
            files: [
                {
                    name: 'ecc83.utd',
                    measurementType: 'IP_VA_VG_VH',
                    measurementTypeLabel: 'Ia(Va, Vg) with Vh≈6.3V',
                    egOffset: 0,
                    series: [{ points }]
                }
            ]
        };
        // act
        const result = validateTubeForSave(tube);
        // assert
        expect(result).toBeNull();
    });

    it('should reject unknown file fields', () => {
        // arrange
        const tube = {
            name: 'ECC83',
            manufacturer: '',
            comments: '',
            lastUpdatedOn: '2026-12-30',
            type: 'Triode',
            files: [
                {
                    name: 'ecc83.utd',
                    measurementType: 'IP_VA_VG_VH',
                    measurementTypeLabel: 'Ia(Va, Vg) with Vh≈6.3V',
                    egOffset: 0,
                    series: [],
                    unexpected: true
                }
            ]
        } as unknown as TubeValidationInput;
        // act
        const result = validateTubeForSave(tube);
        // assert
        expect(result).toBe('Tube files contain invalid data.');
    });

    it('should reject unknown series fields', () => {
        // arrange
        const tube = {
            name: 'ECC83',
            manufacturer: '',
            comments: '',
            lastUpdatedOn: '2026-12-30',
            type: 'Triode',
            files: [
                {
                    name: 'ecc83.utd',
                    measurementType: 'IP_VA_VG_VH',
                    measurementTypeLabel: 'Ia(Va, Vg) with Vh≈6.3V',
                    egOffset: 0,
                    series: [{ points: [], unexpected: true }]
                }
            ]
        } as unknown as TubeValidationInput;
        // act
        const result = validateTubeForSave(tube);
        // assert
        expect(result).toBe('Tube files contain invalid data.');
    });

    it('should reject unknown point fields', () => {
        // arrange
        const tube = {
            name: 'ECC83',
            manufacturer: '',
            comments: '',
            lastUpdatedOn: '2026-12-30',
            type: 'Triode',
            files: [
                {
                    name: 'ecc83.utd',
                    measurementType: 'IP_VA_VG_VH',
                    measurementTypeLabel: 'Ia(Va, Vg) with Vh≈6.3V',
                    egOffset: 0,
                    series: [{ points: [{ ip: 0, eg: 0, ep: 0, unexpected: true }] }]
                }
            ]
        } as unknown as TubeValidationInput;
        // act
        const result = validateTubeForSave(tube);
        // assert
        expect(result).toBe('Tube files contain invalid data.');
    });

    it('should accept a parsed measurement file from the checked-in assets', async () => {
        // arrange
        const response = await fetch('/test-assets/ECC83.utd');
        const content = await response.text();
        const parsedFile = fileParserService('ECC83.utd', content);
        const tube: TubeValidationInput = {
            name: 'ECC83',
            manufacturer: '',
            comments: '',
            lastUpdatedOn: '2026-12-30',
            type: 'Triode',
            files: [parsedFile!]
        };
        // act
        const result = validateTubeForSave(tube);
        // assert
        expect(result).toBeNull();
    });
});
