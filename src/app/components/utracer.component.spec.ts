import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Chart } from 'chart.js';
import { File as TubeFile } from '../files';
import { AdcData, Averaging, UTracerService } from '../services/utracer.service';
import { UTracerReaderService } from '../services/utracer-reader.service';
import { CircuitService } from '../services/circuit.service';
import { ModelService } from '../services/model.service';
import { SettingsService } from '../services/settings.service';
import { ToastService } from '../services/toast.service';
import { TubeInformation } from './tube-information';
import { UTracerComponent } from './utracer.component';
import { UTracerSetupComponent } from './utracer-setup.component';

describe('UTracerComponent', () => {

    let baseAdcData: AdcData;
    let pentodeTube: TubeInformation;
    let triodeTube: TubeInformation;
    let component: UTracerComponent;
    let fixture: ComponentFixture<UTracerComponent>;
    let uTracerService: UTracerService;
    let toastService: jasmine.SpyObj<ToastService>;
    let readerService: UTracerReaderService;

    beforeEach(() => {
        baseAdcData = {
            status: 0,
            plateCurrentBytes: [0, 0],
            plateCurrentValue: 0,
            plateCurrent: 0,
            plateCurrentRawBytes: [0, 0],
            plateCurrentRawValue: 0,
            plateCurrentRaw: 0,
            screenCurrentBytes: [0, 0],
            screenCurrentValue: 0,
            screenCurrent: 0,
            screenCurrentRawBytes: [0, 0],
            screenCurrentRawValue: 0,
            screenCurrentRaw: 0,
            plateVoltageBytes: [0, 0],
            plateVoltageValue: 0,
            plateVoltage: 0,
            screenVoltageBytes: [0, 0],
            screenVoltageValue: 0,
            screenVoltage: 0,
            positivePowerSupplyVoltageBytes: [0, 0],
            positivePowerSupplyVoltageValue: 0,
            positivePowerSupplyVoltage: 0,
            negativePowerSupplyVoltageBytes: [0, 0],
            negativePowerSupplyVoltageValue: 0,
            negativePowerSupplyVoltage: 0,
            plateCurrentGainValue: 0,
            plateCurrentGain: 0,
            screenCurrentGainValue: 0,
            screenCurrentGain: 0,
            plateCurrentAverage: 0,
            screenCurrentAverage: 0
        };
        pentodeTube = {
            id: 'pentode-1',
            name: 'EL84',
            manufacturer: 'Test',
            comments: '',
            lastUpdatedOn: '2023-01-01',
            type: 'Pentode',
            files: [],
            maximumPlateVoltage: 300,
            maximumGrid2Voltage: 300,
            minimumHeaterVoltage: 6.3,
            maximumHeaterVoltage: 6.3
        };
        triodeTube = {
            id: 'triode-1',
            name: 'ECC83',
            manufacturer: 'Test',
            comments: '',
            lastUpdatedOn: '2023-01-01',
            type: 'Triode',
            files: [],
            maximumPlateVoltage: 300,
            minimumHeaterVoltage: 6.3,
            maximumHeaterVoltage: 6.3
        };
        toastService = jasmine.createSpyObj<ToastService>('ToastService', ['success', 'error', 'info', 'warning']);
        const settingsService = jasmine.createSpyObj<SettingsService>('SettingsService', ['get', 'set']);
        settingsService.get.and.returnValue(null);
        settingsService.set.and.stub();
        const modelService = jasmine.createSpyObj<ModelService>('ModelService', ['getTriodeModelDefinition', 'getPentodeModelDefinition', 'getDerkModelDefinition', 'getDerkEModelDefinition', 'getTriodeModel', 'getPentodeModel', 'getDerkModel', 'getDerkEModel']);
        TestBed.configureTestingModule({
            imports: [UTracerComponent],
            providers: [
                { provide: ToastService, useValue: toastService },
                { provide: SettingsService, useValue: settingsService },
                { provide: ModelService, useValue: modelService }
            ]
        });
        fixture = TestBed.createComponent(UTracerComponent);
        component = fixture.componentInstance;
        uTracerService = TestBed.inject(UTracerService);
        readerService = fixture.debugElement.injector.get(UTracerReaderService);
    });

    describe('startMeasurement settings propagation', () => {

        it('passes selected compliance, averaging and current gains to reader start', async () => {
            // arrange
            component.tube = triodeTube;
            component.selectedMeasurementType = 'IP_VA_VG_VH';
            component.onMeasurementTypeChange();
            component.compliance = 150;
            component.averaging = 4;
            component.plateCurrentGain = 0x03;
            component.screenCurrentGain = 0x04;
            const startSpy = spyOn(readerService, 'start').and.resolveTo();
            // act
            await component.startMeasurement();
            // assert
            expect(startSpy).toHaveBeenCalled();
            const args = startSpy.calls.mostRecent().args;
            expect(args[0] instanceof AbortSignal).toBeTrue();
            expect(args[1]).toBe(150);
            expect(args[2]).toBe(4);
            expect(args[3]).toBe(0x03);
            expect(args[4]).toBe(0x04);
            expect(args[5]).toBe(6.3);
        });

        it('ignores startMeasurement when no config is selected or the reader is busy', async () => {
            // arrange
            const startSpy = spyOn(readerService, 'start').and.resolveTo();
            const reader = readerService as unknown as { _state: string };
            // act
            await component.startMeasurement();
            component.tube = triodeTube;
            component.selectedMeasurementType = 'IP_VA_VG_VH';
            component.onMeasurementTypeChange();
            reader._state = 'ready';
            await component.startMeasurement();
            // assert
            expect(startSpy).not.toHaveBeenCalled();
            // cleanup
            reader._state = 'idle';
        });

        it('warns when shutdown fails after starting a measurement', async () => {
            // arrange
            component.tube = triodeTube;
            component.selectedMeasurementType = 'IP_VA_VG_VH';
            component.onMeasurementTypeChange();
            component.constantValues['eh'] = 6.3;
            spyOn(readerService, 'start').and.resolveTo();
            spyOn(readerService, 'stop').and.rejectWith(new Error('stop failed'));
            // act
            await component.startMeasurement();
            // assert
            expect(toastService.warning).toHaveBeenCalledWith('Stopped');
            expect(component.abortController).toBeNull();
        });
    });

    describe('OnPush progress updates', () => {
        it('should render heating progress when the reader reports heater status', () => {
            // arrange
            fixture.detectChanges();
            const reader = readerService as unknown as {
                _state: string;
                emitHeaterStatus: (voltage: number, percentage: number) => void;
            };
            // act
            reader._state = 'heating';
            reader.emitHeaterStatus(0.63, 6.6667);
            fixture.detectChanges();
            // assert
            expect(fixture.nativeElement.querySelector('.heating-progress')).toBeTruthy();
            expect(fixture.nativeElement.textContent).toContain('7% (0.6V)');
            // cleanup
            reader._state = 'idle';
        });

        it('should render ADC data after the reader emits a reading', async () => {
            // arrange
            fixture.detectChanges();
            const adcData: AdcData = {
                ...baseAdcData,
                positivePowerSupplyVoltage: 20,
                plateVoltage: 123.4,
                plateCurrent: 5.67
            };
            spyOn(uTracerService, 'ping').and.resolveTo(adcData);
            // act
            await readerService.read();
            fixture.detectChanges();
            // assert
            expect(component.adcData).toEqual(adcData);
            const debugTable = fixture.nativeElement.querySelector('app-utracer-debug table');
            expect(debugTable).toBeTruthy();
            expect(debugTable.textContent).toContain('123.400');
            expect(debugTable.textContent).toContain('5.670');
        });
    });

    describe('sweep generation', () => {

        it('measures inclusive linear sweep endpoints and uses selected averaging', async () => {
            // arrange
            component.tube = pentodeTube;
            component.selectedMeasurementType = 'IPIS_VA_VG_VS_VH';
            component.onMeasurementTypeChange();
            component.discreteValuesArray = [-2];
            component.sweptMin = 2;
            component.sweptMax = 300;
            component.sweptSteps = 5;
            component.sweptLogarithmic = false;
            component.averaging = 4;
            component.constantValues['eh'] = 6.3;
            component.constantValues['es'] = 100;
            spyOn(uTracerService, 'ping').and.resolveTo({ ...baseAdcData, positivePowerSupplyVoltage: 20 });
            spyOn(uTracerService, 'start').and.resolveTo();
            await readerService.start(new AbortController().signal);
            spyOn(uTracerService, 'measure').and.callFake((psu: number, _averaging: Averaging, plateVoltage: number, screenVoltage: number) => Promise.resolve({
                ...baseAdcData,
                positivePowerSupplyVoltage: psu,
                plateVoltage,
                screenVoltage,
                plateCurrent: 12.34,
                screenCurrent: 5.67,
                plateCurrentRaw: 99,
                screenCurrentRaw: 88
            }));
            let emitted: TubeFile | null = null;
            component.fileImported.subscribe(file => emitted = file);
            // act
            await component.measureData();
            // assert
            const calls = (uTracerService.measure as jasmine.Spy).calls.allArgs();
            expect(calls.length).toBe(6);
            const plateSetpoints = calls.map(call => call[2] as number);
            expect(plateSetpoints[0]).toBe(2);
            expect(plateSetpoints[1]).toBeCloseTo(61.6, 5);
            expect(plateSetpoints[2]).toBeCloseTo(121.2, 5);
            expect(plateSetpoints[3]).toBeCloseTo(180.8, 5);
            expect(plateSetpoints[4]).toBeCloseTo(240.4, 5);
            expect(plateSetpoints[5]).toBe(300);
            expect(calls.every(call => call[1] === 4)).toBeTrue();
            expect(emitted).not.toBeNull();
            expect(emitted!.series[0].points.length).toBe(6);
            expect(readerService.state).toBe('idle');
        });

        it('reaches logarithmic maximum without duplicating minimum', async () => {
            // arrange
            component.tube = triodeTube;
            component.selectedMeasurementType = 'IP_VA_VG_VH';
            component.onMeasurementTypeChange();
            component.discreteValuesArray = [-2];
            component.sweptMin = 2;
            component.sweptMax = 300;
            component.sweptSteps = 10;
            component.sweptLogarithmic = true;
            component.constantValues['eh'] = 6.3;
            spyOn(uTracerService, 'ping').and.resolveTo({ ...baseAdcData, positivePowerSupplyVoltage: 20 });
            spyOn(uTracerService, 'start').and.resolveTo();
            await readerService.start(new AbortController().signal);
            spyOn(uTracerService, 'measure').and.callFake((psu: number, _averaging: Averaging, plateVoltage: number, screenVoltage: number) => Promise.resolve({
                ...baseAdcData,
                positivePowerSupplyVoltage: psu,
                plateVoltage,
                screenVoltage,
                plateCurrent: 10
            }));
            // act
            await component.measureData();
            // assert
            const plateSetpoints = (uTracerService.measure as jasmine.Spy).calls.allArgs().map(call => call[2] as number);
            expect(plateSetpoints.length).toBe(11);
            expect(plateSetpoints[0]).toBe(2);
            expect(plateSetpoints[plateSetpoints.length - 1]).toBe(300);
            expect(plateSetpoints.filter(value => value === 2).length).toBe(1);
            expect(new Set(plateSetpoints).size).toBe(11);
        });

        it('rejects zero swept steps without measuring', async () => {
            // arrange
            component.tube = triodeTube;
            component.selectedMeasurementType = 'IP_VA_VG_VH';
            component.onMeasurementTypeChange();
            component.sweptSteps = 0;
            const measureSpy = spyOn(uTracerService, 'measure');
            // act
            await component.measureData();
            // assert
            expect(measureSpy).not.toHaveBeenCalled();
            expect(toastService.error).toHaveBeenCalledWith('Sweep steps must be a whole number of at least 1');
        });

        it('rejects maximum below minimum without measuring', async () => {
            // arrange
            component.tube = triodeTube;
            component.selectedMeasurementType = 'IP_VA_VG_VH';
            component.onMeasurementTypeChange();
            component.sweptMin = 10;
            component.sweptMax = 2;
            const measureSpy = spyOn(uTracerService, 'measure');
            // act
            await component.measureData();
            // assert
            expect(measureSpy).not.toHaveBeenCalled();
            expect(toastService.error).toHaveBeenCalledWith('Sweep maximum must be greater than or equal to minimum');
        });

        it('rejects logarithmic sweep with non-positive maximum', async () => {
            // arrange
            component.tube = triodeTube;
            component.selectedMeasurementType = 'IP_VA_VG_VH';
            component.onMeasurementTypeChange();
            component.sweptMin = 0;
            component.sweptMax = 0;
            component.sweptLogarithmic = true;
            const measureSpy = spyOn(uTracerService, 'measure');
            // act
            await component.measureData();
            // assert
            expect(measureSpy).not.toHaveBeenCalled();
            expect(toastService.error).toHaveBeenCalledWith('Logarithmic sweep maximum must be greater than 0');
        });

        it('rejects negative and non-integer swept steps', async () => {
            // arrange
            component.tube = triodeTube;
            component.selectedMeasurementType = 'IP_VA_VG_VH';
            component.onMeasurementTypeChange();
            const measureSpy = spyOn(uTracerService, 'measure');
            component.sweptSteps = -1;
            // act
            await component.measureData();
            // assert
            expect(measureSpy).not.toHaveBeenCalled();
            expect(toastService.error).toHaveBeenCalledWith('Sweep steps must be a whole number of at least 1');
            // act
            component.sweptSteps = 2.5;
            await component.measureData();
            // assert
            expect(measureSpy).not.toHaveBeenCalled();
        });

        it('does not measure when the reader is not ready or ADC data is missing', async () => {
            // arrange
            component.tube = triodeTube;
            component.selectedMeasurementType = 'IP_VA_VG_VH';
            component.onMeasurementTypeChange();
            const measureSpy = spyOn(uTracerService, 'measure');
            const reader = readerService as unknown as { _state: string };
            // act
            await component.measureData();
            reader._state = 'ready';
            component.adcData = null;
            await component.measureData();
            // assert
            expect(measureSpy).not.toHaveBeenCalled();
            // cleanup
            reader._state = 'idle';
        });
    });

    describe('measurement points and analysis', () => {

        it('stores calibrated currents for a triode and zero screen current', async () => {
            // arrange
            component.tube = triodeTube;
            component.selectedMeasurementType = 'IP_VA_VG_VH';
            component.onMeasurementTypeChange();
            component.discreteValuesArray = [-2];
            component.sweptMin = 2;
            component.sweptMax = 2;
            component.sweptSteps = 1;
            component.sweptLogarithmic = false;
            component.constantValues['eh'] = 6.3;
            spyOn(uTracerService, 'ping').and.resolveTo({ ...baseAdcData, positivePowerSupplyVoltage: 20 });
            spyOn(uTracerService, 'start').and.resolveTo();
            await readerService.start(new AbortController().signal);
            spyOn(uTracerService, 'measure').and.resolveTo({
                ...baseAdcData,
                positivePowerSupplyVoltage: 20,
                plateVoltage: 2,
                plateCurrent: 12.34,
                screenCurrent: 5.67,
                plateCurrentRaw: 99,
                screenCurrentRaw: 88
            });
            let emitted: TubeFile | null = null;
            component.fileImported.subscribe(file => emitted = file);
            // act
            await component.measureData();
            // assert
            const point = emitted!.series[0].points[0];
            expect(point.ip).toBe(12.34);
            expect(point.is).toBe(0);
        });

        it('stores calibrated pentode currents and analyzed file fields for circuit export', async () => {
            // arrange
            component.tube = pentodeTube;
            component.selectedMeasurementType = 'IPIS_VA_VG_VS_VH';
            component.onMeasurementTypeChange();
            component.discreteValuesArray = [-2, -4];
            component.sweptMin = 2;
            component.sweptMax = 300;
            component.sweptSteps = 2;
            component.sweptLogarithmic = false;
            component.constantValues['eh'] = 6.3;
            component.constantValues['es'] = 100;
            spyOn(uTracerService, 'ping').and.resolveTo({ ...baseAdcData, positivePowerSupplyVoltage: 20 });
            spyOn(uTracerService, 'start').and.resolveTo();
            await readerService.start(new AbortController().signal);
            spyOn(uTracerService, 'measure').and.callFake((psu: number, _averaging: Averaging, plateVoltage: number, screenVoltage: number) => Promise.resolve({
                ...baseAdcData,
                positivePowerSupplyVoltage: psu,
                plateVoltage,
                screenVoltage: screenVoltage - 3,
                plateCurrent: 12.34,
                screenCurrent: 5.67,
                plateCurrentRaw: 99,
                screenCurrentRaw: 88
            }));
            let emitted: TubeFile | null = null;
            component.fileImported.subscribe(file => emitted = file);
            // act
            await component.measureData();
            // assert
            expect(emitted).not.toBeNull();
            expect(emitted!.measurementType).toBe('IPIS_VA_VG_VS_VH');
            expect(emitted!.measurementTypeLabel).toContain('Vs≈97.0V');
            expect(emitted!.es).toBeCloseTo(97, 2);
            expect(emitted!.eh).toBeCloseTo(6.3, 2);
            const point = emitted!.series[0].points[0];
            expect(point.ip).toBe(12.34);
            expect(point.is).toBe(5.67);
            const circuitService = TestBed.inject(CircuitService);
            const circuit = circuitService.generatePentodePlateCharacteristicsCircuit(pentodeTube, emitted!, { name: 'PENTODE', model: '.subckt PENTODE P G K S\n.ends' }, '.model TEST');
            expect(circuit).toContain('V3 3 0 97');
        });

        it('falls back to configured constants for a single-series pentode sweep', async () => {
            // arrange
            component.tube = pentodeTube;
            component.selectedMeasurementType = 'IPIS_VA_VG_VS_VH';
            component.onMeasurementTypeChange();
            component.discreteValuesArray = [-2];
            component.sweptMin = 2;
            component.sweptMax = 2;
            component.sweptSteps = 1;
            component.sweptLogarithmic = false;
            component.constantValues['eh'] = 6.3;
            component.constantValues['es'] = 100;
            spyOn(uTracerService, 'ping').and.resolveTo({ ...baseAdcData, positivePowerSupplyVoltage: 20 });
            spyOn(uTracerService, 'start').and.resolveTo();
            await readerService.start(new AbortController().signal);
            spyOn(uTracerService, 'measure').and.resolveTo({
                ...baseAdcData,
                positivePowerSupplyVoltage: 20,
                plateVoltage: 2,
                screenVoltage: 100,
                plateCurrent: 12.34,
                screenCurrent: 5.67
            });
            let emitted: TubeFile | null = null;
            component.fileImported.subscribe(file => emitted = file);
            // act
            await component.measureData();
            // assert
            expect(emitted).not.toBeNull();
            expect(emitted!.measurementType).toBe('IPIS_VA_VG_VS_VH');
            expect(emitted!.es).toBe(100);
            expect(emitted!.eh).toBe(6.3);
            const circuitService = TestBed.inject(CircuitService);
            const circuit = circuitService.generatePentodePlateCharacteristicsCircuit(pentodeTube, emitted!, { name: 'PENTODE', model: '.subckt PENTODE P G K S\n.ends' }, '.model TEST');
            expect(circuit).toContain('V3 3 0 100');
        });

        it('populates constant plate voltage for screen sweep measurements', async () => {
            // arrange
            component.tube = pentodeTube;
            component.selectedMeasurementType = 'IPIS_VS_VG_VA_VH';
            component.onMeasurementTypeChange();
            component.discreteValuesArray = [-2, -4];
            component.sweptMin = 2;
            component.sweptMax = 300;
            component.sweptSteps = 2;
            component.sweptLogarithmic = false;
            component.constantValues['eh'] = 6.3;
            component.constantValues['ep'] = 200;
            spyOn(uTracerService, 'ping').and.resolveTo({ ...baseAdcData, positivePowerSupplyVoltage: 20 });
            spyOn(uTracerService, 'start').and.resolveTo();
            await readerService.start(new AbortController().signal);
            spyOn(uTracerService, 'measure').and.callFake((psu: number, _averaging: Averaging, _plateVoltage: number, screenVoltage: number) => Promise.resolve({
                ...baseAdcData,
                positivePowerSupplyVoltage: psu,
                plateVoltage: 200,
                screenVoltage,
                plateCurrent: 12.34,
                screenCurrent: 5.67
            }));
            let emitted: TubeFile | null = null;
            component.fileImported.subscribe(file => emitted = file);
            // act
            await component.measureData();
            // assert
            expect(emitted).not.toBeNull();
            expect(emitted!.measurementType).toBe('IPIS_VS_VG_VA_VH');
            expect(emitted!.ep).toBeCloseTo(200, 2);
            expect(emitted!.eh).toBeCloseTo(6.3, 2);
        });

        it('populates constant grid voltage for plate/screen sweep measurements', async () => {
            // arrange
            component.tube = pentodeTube;
            component.selectedMeasurementType = 'IPIS_VA_VS_VG_VH';
            component.onMeasurementTypeChange();
            component.discreteValuesArray = [100, 150];
            component.sweptMin = 2;
            component.sweptMax = 300;
            component.sweptSteps = 2;
            component.sweptLogarithmic = false;
            component.constantValues['eh'] = 6.3;
            component.constantValues['eg'] = -2;
            spyOn(uTracerService, 'ping').and.resolveTo({ ...baseAdcData, positivePowerSupplyVoltage: 20 });
            spyOn(uTracerService, 'start').and.resolveTo();
            await readerService.start(new AbortController().signal);
            spyOn(uTracerService, 'measure').and.callFake((psu: number, _averaging: Averaging, plateVoltage: number, screenVoltage: number) => Promise.resolve({
                ...baseAdcData,
                positivePowerSupplyVoltage: psu,
                plateVoltage,
                screenVoltage,
                plateCurrent: 12.34,
                screenCurrent: 5.67
            }));
            let emitted: TubeFile | null = null;
            component.fileImported.subscribe(file => emitted = file);
            // act
            await component.measureData();
            // assert
            expect(emitted).not.toBeNull();
            expect(emitted!.measurementType).toBe('IPIS_VA_VS_VG_VH');
            expect(emitted!.eg).toBeCloseTo(-2, 2);
            expect(emitted!.eh).toBeCloseTo(6.3, 2);
        });

        it('handles user abort during measurement and shuts down reader', async () => {
            // arrange
            component.tube = triodeTube;
            component.selectedMeasurementType = 'IP_VA_VG_VH';
            component.onMeasurementTypeChange();
            component.discreteValuesArray = [-2];
            component.sweptMin = 2;
            component.sweptMax = 2;
            component.sweptSteps = 1;
            component.sweptLogarithmic = false;
            component.constantValues['eh'] = 6.3;
            spyOn(globalThis, 'setTimeout').and.callFake(((handler: TimerHandler) => {
                if (typeof handler === 'function')
                    handler();
                return 0;
            }) as typeof setTimeout);
            spyOn(uTracerService, 'ping').and.resolveTo({ ...baseAdcData, positivePowerSupplyVoltage: 20 });
            const heaterSpy = spyOn(uTracerService, 'setHeaterVoltage').and.resolveTo();
            spyOn(uTracerService, 'start').and.resolveTo();
            spyOn(uTracerService, 'isConnected').and.returnValue(true);
            spyOn(uTracerService, 'end').and.resolveTo();
            await readerService.start(new AbortController().signal, 0, 0x40, 0x08, 0x08, 6.3);
            heaterSpy.calls.reset();
            let resolveMeasure!: (value: AdcData) => void;
            const measurePromise = new Promise<AdcData>(resolve => resolveMeasure = resolve);
            const measureSpy = spyOn(uTracerService, 'measure').and.returnValue(measurePromise);
            const emitSpy = spyOn(component.fileImported, 'emit');
            // act
            const measurementPromise = component.measureData();
            component.abortMeasurement();
            for (let i = 0; i < 10; i++)
                await Promise.resolve();
            const heaterOffIssued = heaterSpy.calls.allArgs().some(args => args[0] === 0 && args[1] === 0);
            const stateAfterAbort = readerService.state;
            resolveMeasure({ ...baseAdcData, positivePowerSupplyVoltage: 20, plateVoltage: 2, plateCurrent: 12.34 });
            await measurementPromise;
            // assert
            expect(heaterOffIssued).toBeTrue();
            expect(stateAfterAbort).toBe('idle');
            expect(measureSpy).toHaveBeenCalled();
            expect(toastService.info).toHaveBeenCalledWith('Measurement cancelled by user');
            expect(emitSpy).not.toHaveBeenCalled();
            expect(readerService.state).toBe('idle');
        });
    });

    describe('configuration and UI state', () => {

        it('configures defaults for every measurement type', () => {
            // arrange
            component.tube = pentodeTube;
            const types = ['IP_VA_VG_VH', 'IP_VG_VA_VH', 'IPIS_VA_VG_VS_VH', 'IPIS_VG_VA_VS_VH', 'IPIS_VS_VG_VA_VH', 'IPIS_VG_VS_VA_VH', 'IPIS_VA_VS_VG_VH', 'IPIS_VG_VAVS_VH', 'IPIS_VAVS_VG_VH'];
            component.setDefaultRanges();
            let allConfigured = true;
            let allHaveValues = true;
            // act
            for (const type of types) {
                component.selectedMeasurementType = type;
                component.onMeasurementTypeChange();
                if (!component.currentConfig)
                    allConfigured = false;
                if (component.discreteValuesArray.length === 0)
                    allHaveValues = false;
            }
            // assert
            expect(allConfigured).toBeTrue();
            expect(allHaveValues).toBeTrue();
        });

        it('calculates heater defaults and parses discrete values', () => {
            // arrange
            component.selectedMeasurementType = 'IP_VA_VG_VH';
            const heaterValues: number[] = [];
            // act
            component.tube = null;
            component.constantValues = {};
            component.onMeasurementTypeChange();
            heaterValues.push(component.constantValues['eh']);
            component.tube = { ...triodeTube, maximumHeaterVoltage: undefined };
            component.constantValues = {};
            component.onMeasurementTypeChange();
            heaterValues.push(component.constantValues['eh']);
            component.tube = { ...triodeTube, minimumHeaterVoltage: undefined, maximumHeaterVoltage: 12.6 };
            component.constantValues = {};
            component.onMeasurementTypeChange();
            heaterValues.push(component.constantValues['eh']);
            component.constantValues = { eh: 5 };
            component.onMeasurementTypeChange();
            heaterValues.push(component.constantValues['eh']);
            component.discreteValues = '1, 2, invalid';
            component.onDiscreteValuesChange();
            // assert
            expect(heaterValues).toEqual([0, 6.3, 12.6, 5]);
            expect(component.discreteValuesArray).toEqual([1, 2]);
        });

        it('validates form inputs and toggles setup modal', () => {
            // arrange
            component.tube = triodeTube;
            component.selectedMeasurementType = 'IP_VA_VG_VH';
            component.onMeasurementTypeChange();
            // act
            const valid = component.isFormValid();
            component.sweptSteps = 0;
            const invalidSteps = component.isFormValid();
            component.sweptSteps = 2;
            component.constantValues = {};
            const missingHeater = component.isFormValid();
            component.constantValues['eh'] = 6.3;
            component.currentConfig = null;
            const missingConfig = component.isFormValid();
            component.showSetup();
            const opened = component.showSetupModal;
            component.closeSetup();
            const closed = component.showSetupModal;
            // assert
            expect(valid).toBeTrue();
            expect(invalidSteps).toBeFalse();
            expect(missingHeater).toBeFalse();
            expect(missingConfig).toBeFalse();
            expect(opened).toBeTrue();
            expect(closed).toBeFalse();
        });

        it('closes only in idle state and emits closed when idle', async () => {
            // arrange
            const emitSpy = spyOn(component.closed, 'emit');
            // act
            component.close();
            const idleCalls = emitSpy.calls.count();
            spyOn(uTracerService, 'ping').and.resolveTo({ ...baseAdcData, positivePowerSupplyVoltage: 20 });
            spyOn(uTracerService, 'start').and.resolveTo();
            await readerService.start(new AbortController().signal);
            component.close();
            // assert
            expect(idleCalls).toBe(1);
            expect(emitSpy).toHaveBeenCalledTimes(1);
        });

        it('cancels only when ready and reports stop errors', async () => {
            // arrange
            const stopSpy = spyOn(readerService, 'stop').and.resolveTo();
            // act
            await component.cancel();
            const idleCalls = stopSpy.calls.count();
            spyOn(uTracerService, 'ping').and.resolveTo({ ...baseAdcData, positivePowerSupplyVoltage: 20 });
            spyOn(uTracerService, 'start').and.resolveTo();
            await readerService.start(new AbortController().signal);
            stopSpy.and.rejectWith(new Error('stop failed'));
            await component.cancel();
            // assert
            expect(idleCalls).toBe(0);
            expect(stopSpy).toHaveBeenCalled();
            expect(toastService.error).toHaveBeenCalledWith('Failed to shut down heater after cancel');
        });

        it('destroys chart and reports failure when measurement throws', async () => {
            // arrange
            component.tube = triodeTube;
            component.selectedMeasurementType = 'IP_VA_VG_VH';
            component.onMeasurementTypeChange();
            component.discreteValuesArray = [-2];
            component.sweptMin = 2;
            component.sweptMax = 2;
            component.sweptSteps = 1;
            component.sweptLogarithmic = false;
            component.constantValues['eh'] = 6.3;
            spyOn(uTracerService, 'ping').and.resolveTo({ ...baseAdcData, positivePowerSupplyVoltage: 20 });
            spyOn(uTracerService, 'start').and.resolveTo();
            await readerService.start(new AbortController().signal);
            const measureSpy = spyOn(uTracerService, 'measure').and.rejectWith(new Error('measure failed'));
            const chart = jasmine.createSpyObj<Chart>('Chart', ['destroy', 'update']);
            chart.data = { datasets: [] };
            component.chart = chart;
            // act
            await component.measureData();
            // assert
            expect(measureSpy).toHaveBeenCalled();
            expect(chart.destroy).toHaveBeenCalled();
            expect(component.chart).toBeNull();
            expect(toastService.error).toHaveBeenCalledWith('Measurement failed');
        });

        it('does not emit a file when measurement returns null mid-sweep', async () => {
            // arrange
            component.tube = triodeTube;
            component.selectedMeasurementType = 'IP_VA_VG_VH';
            component.onMeasurementTypeChange();
            component.discreteValuesArray = [-2];
            component.sweptMin = 2;
            component.sweptMax = 300;
            component.sweptSteps = 2;
            component.sweptLogarithmic = false;
            component.constantValues['eh'] = 6.3;
            spyOn(uTracerService, 'ping').and.resolveTo({ ...baseAdcData, positivePowerSupplyVoltage: 20 });
            spyOn(uTracerService, 'start').and.resolveTo();
            await readerService.start(new AbortController().signal);
            const readerMeasureSpy = spyOn(readerService, 'measure').and.callFake(() => {
                if (readerMeasureSpy.calls.count() === 1)
                    return Promise.resolve({ ...baseAdcData, positivePowerSupplyVoltage: 20, plateVoltage: 2, plateCurrent: 10 });
                return Promise.resolve(null);
            });
            const emitSpy = spyOn(component.fileImported, 'emit');
            const chart = jasmine.createSpyObj<Chart>('Chart', ['destroy', 'update']);
            chart.data = { datasets: [] };
            component.chart = chart;
            // act
            await component.measureData();
            // assert
            expect(readerMeasureSpy).toHaveBeenCalledTimes(2);
            expect(emitSpy).not.toHaveBeenCalled();
            expect(chart.destroy).toHaveBeenCalled();
            expect(toastService.error).toHaveBeenCalledWith('Measurement failed');
            expect(readerService.state).toBe('idle');
        });

        it('reports unexpected shutdown failure after measurement', async () => {
            // arrange
            component.tube = triodeTube;
            component.selectedMeasurementType = 'IP_VA_VG_VH';
            component.onMeasurementTypeChange();
            component.discreteValuesArray = [-2];
            component.sweptMin = 2;
            component.sweptMax = 2;
            component.sweptSteps = 1;
            component.sweptLogarithmic = false;
            component.constantValues['eh'] = 6.3;
            spyOn(uTracerService, 'ping').and.resolveTo({ ...baseAdcData, positivePowerSupplyVoltage: 20 });
            spyOn(uTracerService, 'start').and.resolveTo();
            await readerService.start(new AbortController().signal);
            spyOn(uTracerService, 'measure').and.resolveTo({ ...baseAdcData, positivePowerSupplyVoltage: 20, plateVoltage: 2, plateCurrent: 10 });
            spyOn(readerService, 'stop').and.rejectWith(new Error('stop failed'));
            // act
            await component.measureData();
            // assert
            expect(toastService.warning).toHaveBeenCalledWith('Stopped');
        });
    });

    describe('shutdown and shared service', () => {

        it('aborts measurement, stops reader and destroys chart on destroy', () => {
            // arrange
            const controller = new AbortController();
            component.abortController = controller;
            const abortSpy = spyOn(controller, 'abort');
            const stopSpy = spyOn(readerService, 'stop').and.resolveTo();
            const chart = jasmine.createSpyObj<Chart>('Chart', ['destroy']);
            component.chart = chart;
            // act
            component.ngOnDestroy();
            // assert
            expect(abortSpy).toHaveBeenCalled();
            expect(stopSpy).toHaveBeenCalled();
            expect(chart.destroy).toHaveBeenCalled();
            expect(component.chart).toBeNull();
        });

        it('stops reader and aborts measurement on pagehide and beforeunload', () => {
            // arrange
            const controller = new AbortController();
            component.abortController = controller;
            const abortSpy = spyOn(controller, 'abort');
            const stopSpy = spyOn(readerService, 'stop').and.resolveTo();
            // act
            component.onPageHide();
            component.onBeforeUnload();
            // assert
            expect(abortSpy).toHaveBeenCalledTimes(2);
            expect(stopSpy).toHaveBeenCalledTimes(2);
        });

        it('aborts heating and shuts down heater from measurement start', async () => {
            // arrange
            component.tube = triodeTube;
            component.selectedMeasurementType = 'IP_VA_VG_VH';
            component.onMeasurementTypeChange();
            component.constantValues['eh'] = 6.3;
            spyOn(globalThis, 'setTimeout').and.callFake(((handler: TimerHandler) => {
                if (typeof handler === 'function')
                    handler();
                return 0;
            }) as typeof setTimeout);
            spyOn(uTracerService, 'ping').and.resolveTo({ ...baseAdcData, positivePowerSupplyVoltage: 20 });
            let resolveRamp!: () => void;
            const rampPromise = new Promise<void>(resolve => resolveRamp = resolve);
            const heaterSpy = spyOn(uTracerService, 'setHeaterVoltage').and.callFake((_positivePowerSupplyVoltage: number, voltage: number) => {
                if (voltage === 0)
                    return Promise.resolve();
                return rampPromise;
            });
            spyOn(uTracerService, 'start').and.resolveTo();
            spyOn(uTracerService, 'isConnected').and.returnValue(true);
            const endSpy = spyOn(uTracerService, 'end').and.resolveTo();
            const startPromise = component.startMeasurement();
            for (let i = 0; i < 6; i++)
                await Promise.resolve();
            // act
            component.abortMeasurement();
            for (let i = 0; i < 10; i++)
                await Promise.resolve();
            const offIssued = heaterSpy.calls.allArgs().some(args => args[0] === 0 && args[1] === 0);
            const stateAfterAbort = readerService.state;
            resolveRamp();
            await startPromise;
            // assert
            expect(offIssued).toBeTrue();
            expect(stateAfterAbort).toBe('idle');
            expect(endSpy).toHaveBeenCalled();
            expect(readerService.state).toBe('idle');
        });

        it('keeps the abort button enabled until heating abort cleanup completes', async () => {
            // arrange
            component.tube = triodeTube;
            component.selectedMeasurementType = 'IP_VA_VG_VH';
            component.onMeasurementTypeChange();
            component.constantValues['eh'] = 6.3;
            const reader = readerService as unknown as { _state: string };
            let resolveCleanup!: () => void;
            const cleanupPromise = new Promise<void>(resolve => resolveCleanup = resolve);
            spyOn(readerService, 'start').and.callFake((signal: AbortSignal) => {
                reader._state = 'heating';
                return new Promise<void>(resolve => signal.addEventListener('abort', () => resolve()));
            });
            const stopSpy = spyOn(readerService, 'stop').and.returnValue(cleanupPromise);
            const startPromise = component.startMeasurement();
            // act
            component.abortMeasurement();
            for (let i = 0; i < 6; i++)
                await Promise.resolve();
            fixture.detectChanges();
            // assert
            const abortButton = fixture.nativeElement.querySelector('.modal-footer .btn-danger') as HTMLButtonElement | null;
            expect(stopSpy).toHaveBeenCalled();
            expect(abortButton).not.toBeNull();
            expect(abortButton!.disabled).toBeFalse();
            expect(component.abortController).not.toBeNull();
            resolveCleanup();
            await startPromise;
            reader._state = 'idle';
            fixture.detectChanges();
            expect(component.abortController).toBeNull();
        });

        it('keeps the abort button enabled until measurement abort cleanup completes', async () => {
            // arrange
            component.tube = triodeTube;
            component.selectedMeasurementType = 'IP_VA_VG_VH';
            component.onMeasurementTypeChange();
            component.discreteValuesArray = [-2];
            component.sweptMin = 2;
            component.sweptMax = 2;
            component.sweptSteps = 1;
            component.constantValues['eh'] = 6.3;
            const reader = readerService as unknown as { _state: string };
            reader._state = 'ready';
            component.adcData = { ...baseAdcData, positivePowerSupplyVoltage: 20 };
            let resolveMeasure!: (value: AdcData | null) => void;
            const measurePromise = new Promise<AdcData | null>(resolve => resolveMeasure = resolve);
            spyOn(readerService, 'measure').and.callFake(() => {
                reader._state = 'reading';
                return measurePromise;
            });
            let resolveCleanup!: () => void;
            const cleanupPromise = new Promise<void>(resolve => resolveCleanup = resolve);
            const stopSpy = spyOn(readerService, 'stop').and.returnValue(cleanupPromise);
            const measurementPromise = component.measureData();
            for (let i = 0; i < 4; i++)
                await Promise.resolve();
            // act
            component.abortMeasurement();
            resolveMeasure(null);
            for (let i = 0; i < 4; i++)
                await Promise.resolve();
            fixture.detectChanges();
            // assert
            const abortButton = fixture.nativeElement.querySelector('.modal-footer .btn-danger') as HTMLButtonElement | null;
            expect(stopSpy).toHaveBeenCalled();
            expect(abortButton).not.toBeNull();
            expect(abortButton!.disabled).toBeFalse();
            expect(component.abortController).not.toBeNull();
            resolveCleanup();
            await measurementPromise;
            reader._state = 'idle';
            fixture.detectChanges();
            expect(component.abortController).toBeNull();
        });

        it('turns off the heater and ends the sequence when destroyed while heated', async () => {
            // arrange
            component.tube = triodeTube;
            component.selectedMeasurementType = 'IP_VA_VG_VH';
            component.onMeasurementTypeChange();
            component.constantValues['eh'] = 6.3;
            spyOn(globalThis, 'setTimeout').and.callFake(((handler: TimerHandler) => {
                if (typeof handler === 'function')
                    handler();
                return 0;
            }) as typeof setTimeout);
            spyOn(uTracerService, 'ping').and.resolveTo({ ...baseAdcData, positivePowerSupplyVoltage: 20 });
            const heaterSpy = spyOn(uTracerService, 'setHeaterVoltage').and.resolveTo();
            spyOn(uTracerService, 'start').and.resolveTo();
            spyOn(uTracerService, 'isConnected').and.returnValue(true);
            const endSpy = spyOn(uTracerService, 'end').and.resolveTo();
            await readerService.start(new AbortController().signal, 200, 0x40, 0x08, 0x08, 6.3);
            heaterSpy.calls.reset();
            // act
            component.ngOnDestroy();
            for (let i = 0; i < 10; i++)
                await Promise.resolve();
            // assert
            expect(heaterSpy).toHaveBeenCalledWith(0, 0);
            expect(endSpy).toHaveBeenCalled();
            expect(readerService.state).toBe('idle');
        });

        it('shares one reader service between measurement screen and setup modal', async () => {
            // arrange
            spyOn(globalThis, 'setTimeout').and.returnValue(0 as unknown as ReturnType<typeof setTimeout>);
            component.showSetupModal = true;
            fixture.detectChanges();
            const setupDebugElement = fixture.debugElement.query(By.directive(UTracerSetupComponent));
            const setupComponent = setupDebugElement.componentInstance as UTracerSetupComponent;
            spyOn(uTracerService, 'ping').and.resolveTo({ ...baseAdcData, positivePowerSupplyVoltage: 20 });
            spyOn(uTracerService, 'start').and.resolveTo();
            // act
            await readerService.start(new AbortController().signal);
            // assert
            expect(setupComponent.uTracerReaderService).toBe(readerService);
            expect(setupComponent.uTracerReaderService.state).toBe('ready');
            fixture.destroy();
        });
    });
});
