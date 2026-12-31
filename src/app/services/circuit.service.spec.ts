import { TestBed } from '@angular/core/testing';
import { CircuitService } from './circuit.service';
import { TubeInformation } from '../components/tube-information';
import { File, Point } from '../files';
import { ModelService } from './model.service';

describe('services / CircuitService', () => {
    let service: CircuitService;
    let triodeTube: TubeInformation;
    let pentodeTube: TubeInformation;
    let triodeFile: File;
    let pentodeFile: File;
    let triodeModel: { name: string, model: string };
    let pentodeModel: { name: string, model: string };
    let triodeDefinition: string;
    let pentodeDefinition: string;

    beforeEach(() => {
        const modelServiceMock = jasmine.createSpyObj('ModelService', ['generateModel']);
        TestBed.configureTestingModule({
            providers: [
                CircuitService,
                { provide: ModelService, useValue: modelServiceMock }
            ]
        });
        service = TestBed.inject(CircuitService);
        triodeTube = {
            id: '1',
            name: 'ECC83',
            type: 'Triode',
            manufacturer: 'Test',
            comments: '',
            lastUpdatedOn: '2023-01-01',
            files: [],
            triodeModelParameters: {
                mu: 100,
                ex: 1.4,
                kg1: 1060,
                kp: 600,
                kvb: 300
            }
        };
        pentodeTube = {
            id: '1',
            name: 'EL34',
            type: 'Pentode',
            manufacturer: 'Test',
            comments: '',
            lastUpdatedOn: '2023-01-01',
            files: [],
            pentodeModelParameters: {
                mu: 100,
                ex: 1.4,
                kg1: 1060,
                kp: 600,
                kvb: 300,
                kg2: 4500
            }
        };
        const triodePoints: Point[] = [
            { ep: 100, ip: 10, eg: -1 },
            { ep: 150, ip: 15, eg: -1 },
            { ep: 200, ip: 20, eg: -1 }
        ];
        const pentodePoints: Point[] = [
            { ep: 100, ip: 50, eg: -1, es: 250, is: 5 },
            { ep: 200, ip: 75, eg: -1, es: 250, is: 7 },
            { ep: 300, ip: 100, eg: -1, es: 250, is: 10 }
        ];
        triodeFile = {
            name: 'test-triode.utd',
            measurementType: 'IP_VA_VG_VH',
            measurementTypeLabel: 'Plate characteristics',
            series: [
                { eg: -1.0, points: triodePoints },
                { eg: -1.5, points: triodePoints },
                { eg: -2.0, points: triodePoints }
            ],
            egOffset: 0
        };
        pentodeFile = {
            name: 'test-pentode.utd',
            measurementType: 'IPIS_VA_VG_VS_VH',
            measurementTypeLabel: 'Pentode plate characteristics',
            series: [
                { eg: -1.0, es: 250, points: pentodePoints },
                { eg: -2.0, es: 250, points: pentodePoints },
                { eg: -3.0, es: 250, points: pentodePoints }
            ],
            egOffset: 0,
            es: 250
        };
        triodeModel = {
            name: 'ECC83_TRIODE',
            model: '.subckt ECC83_TRIODE P G K\n...\n.ends'
        };
        pentodeModel = {
            name: 'EL34_PENTODE',
            model: '.subckt EL34_PENTODE P G K S\n...\n.ends'
        };
        triodeDefinition = '.model TRIODE TRIODE';
        pentodeDefinition = '.model PENTODE PENTODE';
    });

    describe('circuit model support', () => {
        it('should allow only the supported measurement types for every model when checking circuit generation', () => {
            // arrange
            const measurementTypes = [
                'IP_VA_VG_VH',
                'IP_VG_VA_VH',
                'IPIS_VA_VG_VS_VH',
                'IPIS_VG_VA_VS_VH',
                'IPIS_VS_VG_VA_VH',
                'IPIS_VG_VS_VA_VH',
                'IPIS_VA_VS_VG_VH',
                'IPIS_VG_VAVS_VH',
                'IPIS_VAVS_VG_VH',
                'UNKNOWN'
            ];
            const supportedByModel: Record<string, string[]> = {
                'norman-koren-triode': ['IP_VA_VG_VH', 'IPIS_VAVS_VG_VH'],
                'norman-koren-pentode': ['IPIS_VA_VG_VS_VH'],
                'derk-pentode': ['IPIS_VA_VG_VS_VH'],
                'derke-pentode': ['IPIS_VA_VG_VS_VH']
            };
            const results: { modelKey: string; measurementType: string; actual: boolean; expected: boolean }[] = [];
            // act
            for (const [modelKey, supported] of Object.entries(supportedByModel)) {
                for (const measurementType of measurementTypes) {
                    const file = { ...triodeFile, measurementType };
                    results.push({
                        modelKey,
                        measurementType,
                        actual: service.canGenerateCircuit(modelKey, file),
                        expected: supported.includes(measurementType)
                    });
                }
            }
            // assert
            for (const result of results) {
                expect(result.actual)
                    .withContext(`${result.modelKey} with ${result.measurementType}`)
                    .toBe(result.expected);
            }
        });

        it('should reject unknown model keys and missing files when checking circuit generation', () => {
            // arrange
            const unknownModelKey = 'unknown-model';

            // act
            const unknownResult = service.canGenerateCircuit(unknownModelKey, triodeFile);
            const missingFileResult = service.canGenerateCircuit('norman-koren-triode', null);

            // assert
            expect(unknownResult).toBe(false);
            expect(missingFileResult).toBe(false);
        });

        it('should reject inherited object property names when checking circuit generation', () => {
            // arrange
            const inheritedKeys = ['constructor', 'toString', 'hasOwnProperty', '__proto__'];

            // act
            const results = inheritedKeys.map(modelKey => service.canGenerateCircuit(modelKey, triodeFile));

            // assert
            expect(results).toEqual([false, false, false, false]);
        });
    });

    describe('generateTriodePlateCharacteristicsCircuit', () => {
        it('should generate valid SPICE circuit for triode plate characteristics', () => {
            // act
            const circuit = service.generateTriodePlateCharacteristicsCircuit(triodeTube, triodeFile, triodeModel, triodeDefinition);

            // assert
            expect(circuit).toContain('* Plate Characteristics');
            expect(circuit).toContain('V1 1 0 0');
            expect(circuit).toContain('R1 1 G 10       ; Grid coupling resistor');
            expect(circuit).toContain('R2 G 0 1Meg     ; Grid leak resistor');
            expect(circuit).toContain('R3 K 0 0.01     ; Cathode sense resistor');
            expect(circuit).toContain('V2 2 0 0');
            expect(circuit).toContain('R4 2 P 1        ; Plate series resistor');
            expect(circuit).toContain(`X1 P G K ${triodeModel.name}`);
            expect(circuit).toContain('.control');
            expect(circuit).toContain('dc V2');
            expect(circuit).toContain('.endc');
            expect(circuit).toContain('.end');
            expect(circuit).toContain(triodeModel.model);
            expect(circuit).toContain(triodeDefinition);
            expect(circuit).not.toContain('Infinity');
            expect(circuit).not.toContain('NaN');
            expect(circuit).not.toContain('undefined');
        });

        it('should accept IPIS_VAVS_VG_VH measurement type for triodes', () => {
            // arrange
            triodeFile.measurementType = 'IPIS_VAVS_VG_VH';

            // act
            const circuit = service.generateTriodePlateCharacteristicsCircuit(triodeTube, triodeFile, triodeModel, triodeDefinition);

            // assert
            expect(circuit).not.toContain('* Error');
            expect(circuit).toContain('* Plate Characteristics');
        });

        it('should reject IPIS_VA_VG_VS_VH measurement type for triodes', () => {
            // arrange
            triodeFile.measurementType = 'IPIS_VA_VG_VS_VH';

            // act
            const circuit = service.generateTriodePlateCharacteristicsCircuit(triodeTube, triodeFile, triodeModel, triodeDefinition);

            // assert
            expect(circuit).toContain('* Error: File "test-triode.utd" is not a supported plate characteristics measurement');
            expect(circuit).toContain('* Expected measurement type: IP_VA_VG_VH or IPIS_VAVS_VG_VH');
            expect(circuit).toContain('* Actual measurement type: IPIS_VA_VG_VS_VH');
            expect(circuit).not.toContain('.dc');
        });

        it('should calculate max plate voltage from file data', () => {
            // act
            const circuit = service.generateTriodePlateCharacteristicsCircuit(triodeTube, triodeFile, triodeModel, triodeDefinition);

            // assert
            expect(circuit).toContain('dc V2 0 200');
        });

        it('should extract sort and format grid voltages from series', () => {
            // act
            const circuit = service.generateTriodePlateCharacteristicsCircuit(triodeTube, triodeFile, triodeModel, triodeDefinition);

            // assert
            expect(circuit).toMatch(/dc V2 0 \d+ 1 V1 -2\.0 -1\.0 0\.5/);
        });

        it('should apply grid voltage offset', () => {
            // arrange
            triodeFile.egOffset = -0.5;

            // act
            const circuit = service.generateTriodePlateCharacteristicsCircuit(triodeTube, triodeFile, triodeModel, triodeDefinition);

            // assert
            expect(circuit).toMatch(/V1 -2\.5 -1\.5 0\.5/);
        });

        it('should fall back to a 0.5 V grid step when no positive grid spacing exists', () => {
            // arrange
            const points = triodeFile.series[0].points;
            triodeFile.series = [
                { eg: -2.0, points },
                { eg: -2.0, points }
            ];

            // act
            const circuit = service.generateTriodePlateCharacteristicsCircuit(triodeTube, triodeFile, triodeModel, triodeDefinition);

            // assert
            expect(circuit).toContain('V1 -2.0 -2.0 0.5');
            expect(circuit).not.toContain('Infinity');
        });

        it('should keep a positive formatted grid step when grid spacing is small', () => {
            // arrange
            const points = triodeFile.series[0].points;
            triodeFile.series = [
                { eg: -1.04, points },
                { eg: -1.00, points }
            ];

            // act
            const circuit = service.generateTriodePlateCharacteristicsCircuit(triodeTube, triodeFile, triodeModel, triodeDefinition);

            // assert
            expect(circuit).toContain('V1 -1.04 -1.00 0.04');
            expect(circuit).not.toContain('V1 -1.0 -1.0 0.0');
        });

        it('should return error when model is null', () => {
            // act
            const circuit = service.generateTriodePlateCharacteristicsCircuit(triodeTube, triodeFile, null!, triodeDefinition);

            // assert
            expect(circuit).toContain('* Error: No triode model parameters available for this tube');
        });

        it('should return error when model data is empty', () => {
            // arrange
            const emptyModel = { name: '', model: '' };

            // act
            const circuit = service.generateTriodePlateCharacteristicsCircuit(triodeTube, triodeFile, emptyModel, triodeDefinition);

            // assert
            expect(circuit).toContain('* Error: No triode model parameters available for this tube');
        });

        it('should return error when model definition is missing', () => {
            // act
            const circuit = service.generateTriodePlateCharacteristicsCircuit(triodeTube, triodeFile, triodeModel, '   ');

            // assert
            expect(circuit).toContain('* Error: File "test-triode.utd" cannot be used for circuit generation: missing model definition');
        });

        it('should return error when series data is empty', () => {
            // arrange
            triodeFile.series = [];

            // act
            const circuit = service.generateTriodePlateCharacteristicsCircuit(triodeTube, triodeFile, triodeModel, triodeDefinition);

            // assert
            expect(circuit).toContain('* Error: File "test-triode.utd" cannot be used for circuit generation');
            expect(circuit).not.toContain('-Infinity');
            expect(circuit).not.toContain('.dc');
        });

        it('should return error when no finite positive plate voltage exists', () => {
            // arrange
            triodeFile.series = [
                { eg: -1.0, points: [{ ep: 0, ip: 0, eg: -1 }, { ep: Number.NaN, ip: 0, eg: -1 }] }
            ];

            // act
            const circuit = service.generateTriodePlateCharacteristicsCircuit(triodeTube, triodeFile, triodeModel, triodeDefinition);

            // assert
            expect(circuit).toContain('* Error: File "test-triode.utd" cannot be used for circuit generation: no finite positive plate voltage data');
            expect(circuit).not.toContain('NaN');
            expect(circuit).not.toContain('.dc');
        });

        it('should return error when grid voltage constants are missing', () => {
            // arrange
            triodeFile.series = [
                { eg: undefined, points: triodeFile.series[0].points }
            ];

            // act
            const circuit = service.generateTriodePlateCharacteristicsCircuit(triodeTube, triodeFile, triodeModel, triodeDefinition);

            // assert
            expect(circuit).toContain('* Error: File "test-triode.utd" cannot be used for circuit generation: missing or non-finite grid voltage constants');
            expect(circuit).not.toContain('NaN');
            expect(circuit).not.toContain('undefined');
        });

        it('should return error when grid offset is not finite', () => {
            // arrange
            triodeFile.egOffset = Number.NaN;

            // act
            const circuit = service.generateTriodePlateCharacteristicsCircuit(triodeTube, triodeFile, triodeModel, triodeDefinition);

            // assert
            expect(circuit).toContain('* Error: File "test-triode.utd" cannot be used for circuit generation: missing or non-finite grid voltage constants');
            expect(circuit).not.toContain('NaN');
        });

        it('should return error when grid offset is missing', () => {
            // arrange
            triodeFile.egOffset = undefined as unknown as number;

            // act
            const circuit = service.generateTriodePlateCharacteristicsCircuit(triodeTube, triodeFile, triodeModel, triodeDefinition);

            // assert
            expect(circuit).toContain('* Error: File "test-triode.utd" cannot be used for circuit generation: missing or non-finite grid voltage constants');
            expect(circuit).not.toContain('NaN');
            expect(circuit).not.toContain('.dc');
        });

        it('should fall back to a positive grid step when grid spacing is below formatting precision', () => {
            // arrange
            const points = triodeFile.series[0].points;
            triodeFile.series = [
                { eg: -1.0000001, points },
                { eg: -1.0, points }
            ];

            // act
            const circuit = service.generateTriodePlateCharacteristicsCircuit(triodeTube, triodeFile, triodeModel, triodeDefinition);

            // assert
            expect(circuit).toContain('V1 -1.0 -1.0 0.5');
            expect(circuit).not.toContain('V1 -1.0 -1.0 0.0');
        });
    });

    describe('generatePentodePlateCharacteristicsCircuit', () => {
        it('should generate valid SPICE circuit for pentode plate characteristics', () => {
            // act
            const circuit = service.generatePentodePlateCharacteristicsCircuit(pentodeTube, pentodeFile, pentodeModel, pentodeDefinition);

            // assert
            expect(circuit).toContain('* Plate Characteristics');
            expect(circuit).toContain('V1 1 0 0');
            expect(circuit).toContain('R1 1 G 10       ; Grid coupling resistor');
            expect(circuit).toContain('R2 G 0 1Meg     ; Grid leak resistor');
            expect(circuit).toContain('R3 K 0 0.01     ; Cathode sense resistor');
            expect(circuit).toContain('V2 2 0 0');
            expect(circuit).toContain('R4 2 P 1        ; Plate series resistor');
            expect(circuit).toContain('V3 3 0 250');
            expect(circuit).toContain('R5 3 S 1        ; Screen series resistor');
            expect(circuit).toContain(`X1 P G K S ${pentodeModel.name}`);
            expect(circuit).toContain('.save v(2) v(3) v(P) v(S) i(R4) i(R5)');
            expect(circuit).toContain('.control');
            expect(circuit).toContain('    run');
            expect(circuit).toContain('    gnuplot dc v(2)-v(P) v(3)-v(S)');
            expect(circuit).toContain('.endc');
            expect(circuit).toContain('.end');
            expect(circuit).not.toContain('Infinity');
            expect(circuit).not.toContain('NaN');
            expect(circuit).not.toContain('undefined');
        });

        it('should calculate max plate voltage from file data', () => {
            // act
            const circuit = service.generatePentodePlateCharacteristicsCircuit(pentodeTube, pentodeFile, pentodeModel, pentodeDefinition);

            // assert
            expect(circuit).toContain('.dc V2 0 300');
        });

        it('should extract sort and format grid voltages from series', () => {
            // act
            const circuit = service.generatePentodePlateCharacteristicsCircuit(pentodeTube, pentodeFile, pentodeModel, pentodeDefinition);

            // assert
            expect(circuit).toMatch(/dc V2 0 \d+ 1 V1 -3\.0 -1\.0 1\.0/);
        });

        it('should return error for wrong measurement type', () => {
            // arrange
            pentodeFile.measurementType = 'IP_VA_VG_VH';

            // act
            const circuit = service.generatePentodePlateCharacteristicsCircuit(pentodeTube, pentodeFile, pentodeModel, pentodeDefinition);

            // assert
            expect(circuit).toContain('* Error: File "test-pentode.utd" is not a supported plate characteristics measurement');
            expect(circuit).toContain('* Expected measurement type: IPIS_VA_VG_VS_VH');
            expect(circuit).toContain('* Actual measurement type: IP_VA_VG_VH');
            expect(circuit).not.toContain('.dc');
        });

        it('should return error when model is null', () => {
            // act
            const circuit = service.generatePentodePlateCharacteristicsCircuit(pentodeTube, pentodeFile, null!, pentodeDefinition);

            // assert
            expect(circuit).toContain('* Error: No pentode model parameters available for this tube');
        });

        it('should return error when model data is empty', () => {
            // arrange
            const emptyModel = { name: '', model: '' };

            // act
            const circuit = service.generatePentodePlateCharacteristicsCircuit(pentodeTube, pentodeFile, emptyModel, pentodeDefinition);

            // assert
            expect(circuit).toContain('* Error: No pentode model parameters available for this tube');
        });

        it('should return error when model definition is missing', () => {
            // act
            const circuit = service.generatePentodePlateCharacteristicsCircuit(pentodeTube, pentodeFile, pentodeModel, '');

            // assert
            expect(circuit).toContain('* Error: File "test-pentode.utd" cannot be used for circuit generation: missing model definition');
        });

        it('should return error when screen voltage is missing', () => {
            // arrange
            pentodeFile.es = undefined;

            // act
            const circuit = service.generatePentodePlateCharacteristicsCircuit(pentodeTube, pentodeFile, pentodeModel, pentodeDefinition);

            // assert
            expect(circuit).toContain('* Error: File "test-pentode.utd" cannot be used for circuit generation: missing or non-finite screen voltage');
            expect(circuit).not.toContain('V3 3 0 undefined');
            expect(circuit).not.toContain('undefined');
        });

        it('should return error when screen voltage is not finite', () => {
            // arrange
            pentodeFile.es = Number.NaN;

            // act
            const circuit = service.generatePentodePlateCharacteristicsCircuit(pentodeTube, pentodeFile, pentodeModel, pentodeDefinition);

            // assert
            expect(circuit).toContain('* Error: File "test-pentode.utd" cannot be used for circuit generation: missing or non-finite screen voltage');
            expect(circuit).not.toContain('NaN');
        });

        it('should fall back to a 0.5 V grid step when no positive grid spacing exists', () => {
            // arrange
            const points = pentodeFile.series[0].points;
            pentodeFile.series = [
                { eg: -2.0, es: 250, points },
                { eg: -2.0, es: 250, points }
            ];

            // act
            const circuit = service.generatePentodePlateCharacteristicsCircuit(pentodeTube, pentodeFile, pentodeModel, pentodeDefinition);

            // assert
            expect(circuit).toContain('V1 -2.0 -2.0 0.5');
            expect(circuit).not.toContain('Infinity');
        });

        it('should return error when series data is empty', () => {
            // arrange
            pentodeFile.series = [];

            // act
            const circuit = service.generatePentodePlateCharacteristicsCircuit(pentodeTube, pentodeFile, pentodeModel, pentodeDefinition);

            // assert
            expect(circuit).toContain('* Error: File "test-pentode.utd" cannot be used for circuit generation');
            expect(circuit).not.toContain('-Infinity');
            expect(circuit).not.toContain('.dc');
        });

        it('should return error when grid voltage constants are missing', () => {
            // arrange
            pentodeFile.series = [
                { eg: undefined, es: 250, points: pentodeFile.series[0].points }
            ];

            // act
            const circuit = service.generatePentodePlateCharacteristicsCircuit(pentodeTube, pentodeFile, pentodeModel, pentodeDefinition);

            // assert
            expect(circuit).toContain('* Error: File "test-pentode.utd" cannot be used for circuit generation: missing or non-finite grid voltage constants');
            expect(circuit).not.toContain('NaN');
        });
    });
});
