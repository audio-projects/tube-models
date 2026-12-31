import {
    AdcData,
    Averaging,
    plateVoltageDividerV3,
    plateVoltageDividerV3p,
    screenVoltageDividerV3,
    screenVoltageDividerV3p,
    UTracerService
} from './utracer.service';
import { SerialConnectionEvent, SerialOptions, SerialPort } from './serial.types';
import { SettingsService } from './settings.service';
import { ToastService } from './toast.service';
import { TestBed } from '@angular/core/testing';

class FakeSerialPort implements SerialPort {
    readable: ReadableStream<Uint8Array> | null;
    writable: WritableStream<Uint8Array> | null;
    reader = jasmine.createSpyObj<ReadableStreamDefaultReader<Uint8Array>>('reader', ['read', 'cancel', 'releaseLock']);
    writer = jasmine.createSpyObj<WritableStreamDefaultWriter<Uint8Array>>('writer', ['write', 'releaseLock', 'abort']);
    close = jasmine.createSpy('close').and.resolveTo();
    openOptions: SerialOptions | null = null;
    echoQueue: string[] = [];
    writtenChars: string[] = [];
    response: string;

    constructor(response = '') {
        // store response
        this.response = response;
        // expose mock streams
        this.readable = { getReader: () => this.reader } as unknown as ReadableStream<Uint8Array>;
        this.writable = { getWriter: () => this.writer } as unknown as WritableStream<Uint8Array>;
        // return queued echo or response chars
        this.reader.read.and.callFake(() => {
            // take next queued char
            const next = this.echoQueue.shift();
            // return empty end when queue is exhausted
            if (next === undefined)
                return Promise.resolve({ value: new Uint8Array([]), done: true } as ReadableStreamReadResult<Uint8Array>);
            // return queued char
            return Promise.resolve({ value: new TextEncoder().encode(next), done: false } as ReadableStreamReadResult<Uint8Array>);
        });
        // echo written chars
        this.writer.write.and.callFake((chunk: Uint8Array) => {
            // decode written char
            const char = new TextDecoder().decode(chunk);
            // record command chars
            this.writtenChars.push(char);
            // queue echo
            this.echoQueue.push(char);
            // queue response after full command echo
            if (this.writtenChars.length % 18 === 0 && this.response.length > 0)
                this.echoQueue.push(...this.response);
            // resolve write
            return Promise.resolve();
        });
        // resolve cancellation
        this.reader.cancel.and.returnValue(Promise.resolve());
    }

    open(options: SerialOptions): Promise<void> {
        // store open options
        this.openOptions = options;
        // resolve open
        return Promise.resolve();
    }

    get writtenText(): string {
        // join written chars
        return this.writtenChars.join('');
    }
}

class FakeSerial extends EventTarget {
    requestPortSpy = jasmine.createSpy('requestPort');

    requestPort(): Promise<SerialPort> {
        // return configured port
        return this.requestPortSpy();
    }

    dispatchDisconnect(port: SerialPort): void {
        // create disconnect event
        const event = new Event('disconnect') as SerialConnectionEvent;
        // attach disconnected port
        Object.defineProperty(event, 'port', { value: port });
        // dispatch disconnect event
        this.dispatchEvent(event);
    }
}

describe('UTracerService', () => {

    let baseAdcData: AdcData;
    let settingsService: jasmine.SpyObj<SettingsService>;
    let service: UTracerService;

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
        settingsService = jasmine.createSpyObj<SettingsService>('SettingsService', ['get', 'set']);
        settingsService.get.and.returnValue(null);
        settingsService.set.and.stub();
        TestBed.configureTestingModule({
            providers: [
                UTracerService,
                { provide: SettingsService, useValue: settingsService }
            ]
        });
        service = TestBed.inject(UTracerService);
    });

    afterEach(() => {
        // remove fake serial API
        delete (navigator as unknown as Record<string, unknown>)['serial'];
    });

    describe('UTracerService.readAverage', () => {

        it('returns average for automatic averaging based in measured current gain', () => {
            // arrange
            const averaging: Averaging = 0x40;
            // act
            const results = [0, 1, 2, 3, 4, 5, 6, 7].map(gain => service.readAverage(gain, averaging));
            // assert
            expect(results).toEqual([1, 1, 1, 1, 2, 2, 4, 8]);
        });

        it('returns average for non automatic averaging', () => {
            // act
            const results = [0, 2, 4, 8, 16, 32].map(averaging => service.readAverage(0, averaging as Averaging));
            // assert
            expect(results).toEqual([1, 2, 4, 8, 16, 32]);
        });
    });

    describe('UTracerService.readGain', () => {

        it('returns gain for measured current', () => {
            // act
            const results = [0, 1, 2, 3, 4, 5, 6, 7, 10].map(index => service.readGain(index));
            // assert
            expect(results).toEqual([1, 2, 5, 10, 20, 50, 100, 200, 200]);
        });
    });

    describe('UTracerService.readPlateCurrent', () => {

        it('computes calibrated plate current with gain correction', () => {
            // arrange
            const adc: AdcData = {
                ...baseAdcData,
                plateCurrentValue: 512,
                plateCurrentGainValue: 3,
                plateCurrentGain: 10
            };
            // act
            const current = service.readPlateCurrent(adc, 0x40);
            // assert
            expect(current).toBeCloseTo(13.90, 2);
        });

        it('computes raw plate current without gain correction', () => {
            // arrange
            const adc: AdcData = {
                ...baseAdcData,
                plateCurrentRawValue: 512,
                plateCurrentGainValue: 3
            };
            // act
            const current = service.readPlateCurrentRaw(adc, 0x40);
            // assert
            expect(current).toBeCloseTo(139.02, 2);
        });

        it('computes calibrated screen current with gain correction', () => {
            // arrange
            const adc: AdcData = {
                ...baseAdcData,
                screenCurrentValue: 256,
                screenCurrentGainValue: 2,
                screenCurrentGain: 5
            };
            // act
            const current = service.readScreenCurrent(adc, 0x40);
            // assert
            expect(current).toBeCloseTo(13.90, 2);
        });

        it('computes raw screen current without gain correction', () => {
            // arrange
            const adc: AdcData = {
                ...baseAdcData,
                screenCurrentRawValue: 256,
                screenCurrentGainValue: 2
            };
            // act
            const current = service.readScreenCurrentRaw(adc, 0x40);
            // assert
            expect(current).toBeCloseTo(69.51, 2);
        });

        it('returns zero for raw and calibrated currents when ADC values are zero', () => {
            // arrange
            const adc: AdcData = { ...baseAdcData };
            // act
            const currents = [
                service.readPlateCurrent(adc, 0x40),
                service.readPlateCurrentRaw(adc, 0x40),
                service.readScreenCurrent(adc, 0x40),
                service.readScreenCurrentRaw(adc, 0x40)
            ];
            // assert
            expect(currents).toEqual([0, 0, 0, 0]);
        });
    });

    describe('UTracerService.readPowerSupplyVoltage', () => {

        it('returns 0 when ADC value is 0', () => {
            // arrange
            const adc: AdcData = { ...baseAdcData, positivePowerSupplyVoltageValue: 0 };
            // act
            const result = service.readPowerSupplyVoltage(adc);
            // assert
            expect(result).toBe(0);
        });

        it('returns expected max voltage for ADC=1023 using default calibration', () => {
            // arrange
            const adc: AdcData = { ...baseAdcData, positivePowerSupplyVoltageValue: 1023 };
            // act
            const result = service.readPowerSupplyVoltage(adc);
            // assert
            expect(result).toBeCloseTo(23.89, 2);
        });

        it('returns voltage for ADC=872 using default calibration', () => {
            // arrange
            const adc: AdcData = { ...baseAdcData, positivePowerSupplyVoltageValue: 872 };
            // act
            const result = service.readPowerSupplyVoltage(adc);
            // assert
            expect(result).toBeCloseTo(20.36, 2);
        });

        it('returns voltage for ADC=872 using calibration', () => {
            // arrange
            const adc: AdcData = { ...baseAdcData, positivePowerSupplyVoltageValue: 872 };
            spyOnProperty(service, 'powerSupplyVoltageGain', 'get').and.returnValue(1.1);
            // act
            const result = service.readPowerSupplyVoltage(adc);
            // assert
            expect(result).toBeCloseTo(22.40, 2);
        });
    });

    describe('UTracerService.readNegativeVoltage', () => {

        it('returns expected negative voltage for ADC=647 using default calibration', () => {
            // arrange
            const adc: AdcData = { ...baseAdcData, negativePowerSupplyVoltageValue: 647 };
            // act
            const result = service.readNegativeVoltage(adc);
            // assert
            expect(result).toBeCloseTo(-40.024, 3);
        });

        it('respects custom negativeVoltageGain', () => {
            // arrange
            const adc: AdcData = { ...baseAdcData, negativePowerSupplyVoltageValue: 647 };
            spyOnProperty(service, 'negativeVoltageGain', 'get').and.returnValue(1.1);
            // act
            const result = service.readNegativeVoltage(adc);
            // assert
            expect(result).toBeCloseTo(-44.027, 3);
        });
    });

    describe('UTracerService.negativeVoltageGain', () => {

        it('defaults to 1.0 when no calibration is stored', () => {
            // act
            const gain = service.negativeVoltageGain;
            // assert
            expect(gain).toBe(1.0);
        });

        it('persists the negative voltage gain to settings', () => {
            // act
            service.negativeVoltageGain = 1.05;
            // assert
            expect(service.negativeVoltageGain).toBe(1.05);
            expect(settingsService.set).toHaveBeenCalledWith('utracer.calibration.negativeVoltageGain', 1.05);
        });

        it('loads a persisted negative voltage gain on creation', () => {
            // arrange
            settingsService.get.and.callFake(((key: string) => key === 'utracer.calibration.negativeVoltageGain' ? 1.05 : null) as SettingsService['get']);
            TestBed.resetTestingModule();
            TestBed.configureTestingModule({
                providers: [
                    UTracerService,
                    { provide: SettingsService, useValue: settingsService }
                ]
            });
            // act
            const loadedService = TestBed.inject(UTracerService);
            // assert
            expect(loadedService.negativeVoltageGain).toBe(1.05);
        });
    });

    describe('UTracerService.hardwareVersion', () => {

        it('updates dependent voltage limits and dividers when changing version', () => {
            // arrange
            const expectedVersion = '3p';
            // act
            service.hardwareVersion = expectedVersion;
            const boostedHighVoltage = service.maximumHighVoltage;
            const boostedPlateDivider = service.plateVoltageDivider;
            const boostedScreenDivider = service.screenVoltageDivider;
            service.hardwareVersion = '3';
            // assert
            expect(settingsService.set).toHaveBeenCalledWith('utracer.version', expectedVersion);
            expect(boostedHighVoltage).toBe(400);
            expect(boostedPlateDivider).toBeCloseTo(plateVoltageDividerV3p, 6);
            expect(boostedScreenDivider).toBeCloseTo(screenVoltageDividerV3p, 6);
            expect(service.hardwareVersion).toBe('3');
            expect(service.maximumHighVoltage).toBe(300);
            expect(service.plateVoltageDivider).toBeCloseTo(plateVoltageDividerV3, 6);
            expect(service.screenVoltageDivider).toBeCloseTo(screenVoltageDividerV3, 6);
            expect(settingsService.set).toHaveBeenCalledWith('utracer.version', '3');
        });
    });

    describe('UTracerService.readPlateVoltage', () => {

        it('computes plate voltage when plate and power supply ADC are zero', () => {
            // arrange
            const adc: AdcData = { ...baseAdcData, plateVoltageValue: 0, positivePowerSupplyVoltage: 0 };
            // act
            const result = service.readPlateVoltage(adc);
            // assert
            expect(result).toBeCloseTo(-0.20, 2);
        });

        it('computes plate voltage for max plate ADC with zero power supply ADC - V3', () => {
            // arrange
            const adc: AdcData = { ...baseAdcData, plateVoltageValue: 1023, positivePowerSupplyVoltage: 0 };
            spyOnProperty(service, 'plateVoltageDivider', 'get').and.returnValue(plateVoltageDividerV3);
            // act
            const result = service.readPlateVoltage(adc);
            // assert
            expect(result).toBeCloseTo(350.39, 2);
        });

        it('computes plate voltage for max plate ADC with zero power supply ADC - V3+', () => {
            // arrange
            const adc: AdcData = { ...baseAdcData, plateVoltageValue: 1023, positivePowerSupplyVoltage: 0 };
            spyOnProperty(service, 'plateVoltageDivider', 'get').and.returnValue(plateVoltageDividerV3p);
            // act
            const result = service.readPlateVoltage(adc);
            // assert
            expect(result).toBeCloseTo(454.13, 2);
        });

        it('computes plate voltage for plate ADC=872 and power supply voltage=20V', () => {
            // arrange
            const adc: AdcData = { ...baseAdcData, plateVoltageValue: 872, positivePowerSupplyVoltage: 20.0 };
            // act
            const result = service.readPlateVoltage(adc);
            // assert
            expect(result).toBeCloseTo(278.64, 2);
        });

        it('respects custom plateVoltageGain', () => {
            // arrange
            const adc: AdcData = { ...baseAdcData, plateVoltageValue: 872, positivePowerSupplyVoltage: 20.0 };
            spyOnProperty(service, 'plateVoltageGain', 'get').and.returnValue(1.1);
            // act
            const result = service.readPlateVoltage(adc);
            // assert
            expect(result).toBeCloseTo(308.52, 2);
        });
    });

    describe('UTracerService.readScreenVoltage', () => {

        it('computes screen voltage when screen and power supply ADC are zero', () => {
            // arrange
            const adc: AdcData = { ...baseAdcData, screenVoltageValue: 0, positivePowerSupplyVoltage: 0 };
            // act
            const result = service.readScreenVoltage(adc);
            // assert
            expect(result).toBeCloseTo(-0.20, 2);
        });

        it('computes screen voltage for max screen ADC with zero power supply ADC - V3', () => {
            // arrange
            const adc: AdcData = { ...baseAdcData, screenVoltageValue: 1023, positivePowerSupplyVoltage: 0 };
            spyOnProperty(service, 'screenVoltageDivider', 'get').and.returnValue(screenVoltageDividerV3);
            // act
            const result = service.readScreenVoltage(adc);
            // assert
            expect(result).toBeCloseTo(350.39, 2);
        });

        it('computes screen voltage for max screen ADC with zero power supply ADC - V3+', () => {
            // arrange
            const adc: AdcData = { ...baseAdcData, screenVoltageValue: 1023, positivePowerSupplyVoltage: 0 };
            spyOnProperty(service, 'screenVoltageDivider', 'get').and.returnValue(screenVoltageDividerV3p);
            // act
            const result = service.readScreenVoltage(adc);
            // assert
            expect(result).toBeCloseTo(454.13, 2);
        });

        it('computes screen voltage for screen ADC=872 and power supply voltage=20V', () => {
            // arrange
            const adc: AdcData = { ...baseAdcData, screenVoltageValue: 872, positivePowerSupplyVoltage: 20.0 };
            // act
            const result = service.readScreenVoltage(adc);
            // assert
            expect(result).toBeCloseTo(278.64, 2);
        });

        it('respects custom screenVoltageGain', () => {
            // arrange
            const adc: AdcData = { ...baseAdcData, screenVoltageValue: 872, positivePowerSupplyVoltage: 20.0 };
            spyOnProperty(service, 'screenVoltageGain', 'get').and.returnValue(1.1);
            // act
            const result = service.readScreenVoltage(adc);
            // assert
            expect(result).toBeCloseTo(308.52, 2);
        });
    });

    describe('UTracerService.calculatePlateBytes', () => {

        it('computes ADC values for zero plate and power supply voltages', () => {
            // arrange
            const positivePowerSupplyVoltage = 0;
            const plateVoltage = 0;
            // act
            const result = service.calculatePlateBytes(positivePowerSupplyVoltage, plateVoltage);
            // assert
            expect(result).toEqual([0, 2]);
        });

        it('clamps negative plate voltage to zero', () => {
            // arrange
            const positivePowerSupplyVoltage = 0;
            const plateVoltage = -10;
            // act
            const result = service.calculatePlateBytes(positivePowerSupplyVoltage, plateVoltage);
            // assert
            expect(result).toEqual([0, 2]);
        });

        it('computes ADC values for max plate voltage with zero power supply voltage - V3', () => {
            // arrange
            const positivePowerSupplyVoltage = 0;
            const plateVoltage = 350.79;
            // act
            const result = service.calculatePlateBytes(positivePowerSupplyVoltage, plateVoltage);
            // assert
            expect(result).toEqual([0x03, 0xFF]);
        });

        it('computes ADC values for max plate voltage with zero power supply voltage - V3+', () => {
            // arrange
            const positivePowerSupplyVoltage = 0;
            const plateVoltage = 454.54;
            spyOnProperty(service, 'plateVoltageDivider', 'get').and.returnValue(plateVoltageDividerV3p);
            // act
            const result = service.calculatePlateBytes(positivePowerSupplyVoltage, plateVoltage);
            // assert
            expect(result).toEqual([0x03, 0xFF]);
        });

        it('computes ADC values for max plate voltage and power supply voltage=20.0 - V3', () => {
            // arrange
            const positivePowerSupplyVoltage = 20.0;
            const plateVoltage = 350.79;
            // act
            const result = service.calculatePlateBytes(positivePowerSupplyVoltage, plateVoltage);
            // assert
            expect(result).toEqual([0x03, 0xFF]);
        });

        it('computes ADC values for max plate voltage and power supply voltage=20.0 - V3+', () => {
            // arrange
            const positivePowerSupplyVoltage = 20.0;
            const plateVoltage = 454.54;
            spyOnProperty(service, 'plateVoltageDivider', 'get').and.returnValue(plateVoltageDividerV3p);
            // act
            const result = service.calculatePlateBytes(positivePowerSupplyVoltage, plateVoltage);
            // assert
            expect(result).toEqual([0x03, 0xFF]);
        });
    });

    describe('UTracerService.calculateScreenBytes', () => {

        it('computes ADC values for zero screen and power supply voltages', () => {
            // arrange
            const positivePowerSupplyVoltage = 0;
            const screenVoltage = 0;
            // act
            const result = service.calculateScreenBytes(positivePowerSupplyVoltage, screenVoltage);
            // assert
            expect(result).toEqual([0, 2]);
        });

        it('clamps negative screen voltage to zero', () => {
            // arrange
            const positivePowerSupplyVoltage = 0;
            const screenVoltage = -10;
            // act
            const result = service.calculateScreenBytes(positivePowerSupplyVoltage, screenVoltage);
            // assert
            expect(result).toEqual([0, 2]);
        });

        it('computes ADC values for max screen voltage with zero power supply voltage - V3', () => {
            // arrange
            const positivePowerSupplyVoltage = 0;
            const screenVoltage = 350.79;
            // act
            const result = service.calculateScreenBytes(positivePowerSupplyVoltage, screenVoltage);
            // assert
            expect(result).toEqual([0x03, 0xFF]);
        });

        it('computes ADC values for max screen voltage with zero power supply voltage - V3+', () => {
            // arrange
            const positivePowerSupplyVoltage = 0;
            const screenVoltage = 454.54;
            spyOnProperty(service, 'screenVoltageDivider', 'get').and.returnValue(screenVoltageDividerV3p);
            // act
            const result = service.calculateScreenBytes(positivePowerSupplyVoltage, screenVoltage);
            // assert
            expect(result).toEqual([0x03, 0xFF]);
        });

        it('computes ADC values for max screen voltage and power supply voltage=20.0', () => {
            // arrange
            const positivePowerSupplyVoltage = 20.0;
            const screenVoltage = 350.79;
            // act
            const result = service.calculateScreenBytes(positivePowerSupplyVoltage, screenVoltage);
            // assert
            expect(result).toEqual([0x03, 0xFF]);
        });

        it('computes ADC values for max screen voltage and power supply voltage=20.0 - V3+', () => {
            // arrange
            const positivePowerSupplyVoltage = 20.0;
            const screenVoltage = 454.54;
            spyOnProperty(service, 'screenVoltageDivider', 'get').and.returnValue(screenVoltageDividerV3p);
            // act
            const result = service.calculateScreenBytes(positivePowerSupplyVoltage, screenVoltage);
            // assert
            expect(result).toEqual([0x03, 0xFF]);
        });
    });

    describe('UTracerService.calculateHeaterBytes', () => {

        it('returns [0, 0] when power supply voltage is zero (division by zero protection)', () => {
            // arrange
            const positivePowerSupplyVoltage = 0;
            const heaterVoltage = 6.3;
            // act
            const result = service.calculateHeaterBytes(positivePowerSupplyVoltage, heaterVoltage);
            // assert
            expect(result).toEqual([0, 0]);
        });

        it('computes PWM value for zero heater voltage', () => {
            // arrange
            const positivePowerSupplyVoltage = 24.0;
            const heaterVoltage = 0;
            // act
            const result = service.calculateHeaterBytes(positivePowerSupplyVoltage, heaterVoltage);
            // assert
            expect(result).toEqual([0, 0]);
        });

        it('computes PWM value for full heater voltage equal to power supply (100% duty cycle)', () => {
            // arrange
            const positivePowerSupplyVoltage = 24.0;
            const heaterVoltage = 24.0;
            // act
            const result = service.calculateHeaterBytes(positivePowerSupplyVoltage, heaterVoltage);
            // assert
            expect(result).toEqual([0x03, 0xFF]);
        });

        it('computes PWM value for half heater voltage (50% duty cycle)', () => {
            // arrange
            const positivePowerSupplyVoltage = 24.0;
            const heaterVoltage = 12.0;
            // act
            const result = service.calculateHeaterBytes(positivePowerSupplyVoltage, heaterVoltage);
            // assert
            expect(result).toEqual([0, 0xFF]);
        });

        it('computes PWM value for heater voltage=6.3V with powerSupply=20.0V', () => {
            // arrange
            const positivePowerSupplyVoltage = 20.0;
            const heaterVoltage = 6.3;
            // act
            const result = service.calculateHeaterBytes(positivePowerSupplyVoltage, heaterVoltage);
            // assert
            expect(result).toEqual([0, 101]);
        });

        it('computes PWM value for heater voltage=12.6V with powerSupply=20.0V', () => {
            // arrange
            const positivePowerSupplyVoltage = 20.0;
            const heaterVoltage = 12.6;
            // act
            const result = service.calculateHeaterBytes(positivePowerSupplyVoltage, heaterVoltage);
            // assert
            expect(result).toEqual([1, 150]);
        });

        it('clamps result to max 10-bit value (1023) when voltage exceeds power supply', () => {
            // arrange
            const positivePowerSupplyVoltage = 20.0;
            const heaterVoltage = 30.0;
            // act
            const result = service.calculateHeaterBytes(positivePowerSupplyVoltage, heaterVoltage);
            // assert
            expect(result).toEqual([0x03, 0xFF]);
        });

        it('computes PWM value for low heater voltage (1V with 20V power supply)', () => {
            // arrange
            const positivePowerSupplyVoltage = 20.0;
            const heaterVoltage = 1.0;
            // act
            const result = service.calculateHeaterBytes(positivePowerSupplyVoltage, heaterVoltage);
            // assert
            expect(result).toEqual([0, 2]);
        });

        it('respects PWM scaling formula', () => {
            // arrange
            const positivePowerSupplyVoltage = 25.2;
            const heaterVoltage = 6.3;
            // act
            const result = service.calculateHeaterBytes(positivePowerSupplyVoltage, heaterVoltage);
            // assert
            expect(result).toEqual([0, 63]);
        });
    });

    describe('UTracerService.calculateGridBytes', () => {

        it('computes bytes for zero grid voltage (boundary case)', () => {
            // arrange
            const gridVoltage = 0;
            // act
            const result = service.calculateGridBytes(gridVoltage);
            // assert
            expect(result).toEqual([0, 0]);
        });

        it('returns [0, 0] for positive grid voltage (grid bias off)', () => {
            // arrange
            const gridVoltage = 0.5;
            // act
            const result = service.calculateGridBytes(gridVoltage);
            // assert
            expect(result).toEqual([0, 0]);
        });

        it('applies the default saturation offset just below 0V', () => {
            // arrange
            const gridVoltage = -0.001;
            // act
            const result = service.calculateGridBytes(gridVoltage);
            // assert
            expect(result).toEqual([0, 1]);
        });

        it('maps the default -0.08V saturation threshold to a nonzero offset code', () => {
            // arrange
            const gridVoltage = -0.08;
            // act
            const result = service.calculateGridBytes(gridVoltage);
            // assert
            expect(result).toEqual([0, 3]);
        });

        it('computes bytes for grid voltage in the first range (0 to -4V): -0.5V', () => {
            // arrange
            const gridVoltage = -0.5;
            // act
            const result = service.calculateGridBytes(gridVoltage);
            // assert
            expect(result).toEqual([0, 11]);
        });

        it('computes bytes for grid voltage at the -1V point', () => {
            // arrange
            const gridVoltage = -1;
            // act
            const result = service.calculateGridBytes(gridVoltage);
            // assert
            expect(result).toEqual([0, 21]);
        });

        it('computes bytes for grid voltage in the first range: -2V', () => {
            // arrange
            const gridVoltage = -2;
            // act
            const result = service.calculateGridBytes(gridVoltage);
            // assert
            expect(result).toEqual([0, 41]);
        });

        it('computes bytes for grid voltage in the first range: -3.5V', () => {
            // arrange
            const gridVoltage = -3.5;
            // act
            const result = service.calculateGridBytes(gridVoltage);
            // assert
            expect(result).toEqual([0, 71]);
        });

        it('computes bytes for grid voltage at the -4V boundary', () => {
            // arrange
            const gridVoltage = -4;
            // act
            const result = service.calculateGridBytes(gridVoltage);
            // assert
            expect(result).toEqual([0, 81]);
        });

        it('computes bytes just past the -4V range boundary', () => {
            // arrange
            const gridVoltage = -4.01;
            // act
            const result = service.calculateGridBytes(gridVoltage);
            // assert
            expect(result).toEqual([0, 82]);
        });

        it('computes bytes for grid voltage in the second range (-4 to -40V): -10V', () => {
            // arrange
            const gridVoltage = -10;
            // act
            const result = service.calculateGridBytes(gridVoltage);
            // assert
            expect(result).toEqual([0, 204]);
        });

        it('computes bytes for grid voltage in the second range: -20V', () => {
            // arrange
            const gridVoltage = -20;
            // act
            const result = service.calculateGridBytes(gridVoltage);
            // assert
            expect(result).toEqual([1, 153]);
        });

        it('computes bytes for grid voltage near maximum: -40V', () => {
            // arrange
            const gridVoltage = -40;
            // act
            const result = service.calculateGridBytes(gridVoltage);
            // assert
            expect(result).toEqual([3, 50]);
        });

        it('respects custom grid4VoltVoltageGain for the first range', () => {
            // arrange
            const gridVoltage = -2;
            spyOnProperty(service, 'grid4VoltVoltageGain', 'get').and.returnValue(1.2);
            // act
            const result = service.calculateGridBytes(gridVoltage);
            // assert
            expect(result).toEqual([0, 50]);
        });

        it('applies custom gains at the default saturation threshold', () => {
            // arrange
            const gridVoltage = -0.08;
            spyOnProperty(service, 'grid4VoltVoltageGain', 'get').and.returnValue(1.2);
            spyOnProperty(service, 'grid40VoltVoltageGain', 'get').and.returnValue(1.1);
            // act
            const result = service.calculateGridBytes(gridVoltage);
            // assert
            expect(result).toEqual([0, 4]);
        });

        it('applies custom gains at the -4V range boundary', () => {
            // arrange
            const gridVoltage = -4;
            spyOnProperty(service, 'grid4VoltVoltageGain', 'get').and.returnValue(1.2);
            spyOnProperty(service, 'grid40VoltVoltageGain', 'get').and.returnValue(1.1);
            // act
            const result = service.calculateGridBytes(gridVoltage);
            // assert
            expect(result).toEqual([0, 108]);
        });

        it('respects custom grid40VoltVoltageGain for the second range', () => {
            // arrange
            const gridVoltage = -10;
            spyOnProperty(service, 'grid40VoltVoltageGain', 'get').and.returnValue(1.1);
            // act
            const result = service.calculateGridBytes(gridVoltage);
            // assert
            expect(result).toEqual([0, 225]);
        });

        it('applies custom grid40VoltVoltageGain at the -40V limit', () => {
            // arrange
            const gridVoltage = -40;
            spyOnProperty(service, 'grid40VoltVoltageGain', 'get').and.returnValue(1.1);
            // act
            const result = service.calculateGridBytes(gridVoltage);
            // assert
            expect(result).toEqual([3, 132]);
        });

        it('respects the grid saturation voltage offset', () => {
            // arrange
            const gridVoltage = -0.5;
            spyOnProperty(service, 'gridSaturationVoltage', 'get').and.returnValue(0.1);
            // act
            const result = service.calculateGridBytes(gridVoltage);
            // assert
            expect(result).toEqual([0, 8]);
        });

        it('returns [0, 0] below a positive saturation offset', () => {
            // arrange
            const gridVoltage = -0.08;
            spyOnProperty(service, 'gridSaturationVoltage', 'get').and.returnValue(0.1);
            // act
            const result = service.calculateGridBytes(gridVoltage);
            // assert
            expect(result).toEqual([0, 0]);
        });

        it('applies a custom negative saturation offset near 0V', () => {
            // arrange
            const gridVoltage = -0.08;
            spyOnProperty(service, 'gridSaturationVoltage', 'get').and.returnValue(-0.2);
            // act
            const result = service.calculateGridBytes(gridVoltage);
            // assert
            expect(result).toEqual([0, 5]);
        });

        it('clamps the first range to the max 10-bit value', () => {
            // arrange
            const gridVoltage = -2;
            spyOnProperty(service, 'grid4VoltVoltageGain', 'get').and.returnValue(100.0);
            // act
            const result = service.calculateGridBytes(gridVoltage);
            // assert
            expect(result).toEqual([0x03, 0xFF]);
        });

        it('clamps the second range to the max 10-bit value', () => {
            // arrange
            const gridVoltage = -20;
            spyOnProperty(service, 'grid40VoltVoltageGain', 'get').and.returnValue(100.0);
            // act
            const result = service.calculateGridBytes(gridVoltage);
            // assert
            expect(result).toEqual([0x03, 0xFF]);
        });
    });

    describe('UTracerService.debugLogging', () => {

        it('defaults serial logging to disabled', async () => {
            // arrange
            const port = new FakeSerialPort('000102030405060708090A0B0C0D0E0F101112');
            (service as unknown as { port: SerialPort | null }).port = port;
            const logSpy = spyOn(console, 'log');
            // act
            await service.ping();
            // assert
            expect(service.debugLogging).toBeFalse();
            expect(logSpy).not.toHaveBeenCalled();
        });

        it('enables serial logging and persists the setting', async () => {
            // arrange
            const port = new FakeSerialPort('000102030405060708090A0B0C0D0E0F101112');
            (service as unknown as { port: SerialPort | null }).port = port;
            service.debugLogging = true;
            const logSpy = spyOn(console, 'log');
            // act
            await service.ping();
            // assert
            expect(settingsService.set).toHaveBeenCalledWith('utracer.debug', true);
            expect(logSpy).toHaveBeenCalledWith('uTracer => 500000000000000000');
        });
    });

    describe('UTracerService serial protocol', () => {

        it('frames a command and decodes a 19-byte response', async () => {
            // arrange
            const port = new FakeSerialPort('000102030405060708090A0B0C0D0E0F101112');
            (service as unknown as { port: SerialPort | null }).port = port;
            // act
            const result = await service.ping();
            // assert
            expect(port.writtenText).toBe('500000000000000000');
            expect(result.status).toBe(0);
            expect(result.plateCurrentValue).toBe(258);
            expect(result.plateCurrentRawValue).toBe(772);
            expect(result.screenCurrentValue).toBe(262);
            expect(result.screenCurrentRawValue).toBe(776);
            expect(result.plateVoltageValue).toBe(266);
            expect(result.screenVoltageValue).toBe(266 + 514);
            expect(result.positivePowerSupplyVoltageValue).toBe(270);
            expect(result.negativePowerSupplyVoltageValue).toBe(784);
            expect(result.plateCurrentGainValue).toBe(0x11);
            expect(result.screenCurrentGainValue).toBe(0x12);
            expect(result.plateCurrentGain).toBe(200);
            expect(port.reader.releaseLock).toHaveBeenCalled();
            expect(port.writer.releaseLock).toHaveBeenCalled();
        });

        it('applies the negative voltage gain when decoding a response', async () => {
            // arrange
            const port = new FakeSerialPort('000102030405060708090A0B0C0D0E0F101112');
            (service as unknown as { port: SerialPort | null }).port = port;
            service.negativeVoltageGain = 1.1;
            // act
            const result = await service.ping();
            // assert
            expect(result.negativePowerSupplyVoltageValue).toBe(784);
            expect(result.negativePowerSupplyVoltage).toBeCloseTo(-25.981, 3);
        });

        it('rejects echo mismatch when response does not match the command', async () => {
            // arrange
            const port = new FakeSerialPort();
            (service as unknown as { port: SerialPort | null }).port = port;
            port.reader.read.and.callFake(() => Promise.resolve({ value: new TextEncoder().encode('F'), done: false } as ReadableStreamReadResult<Uint8Array>));
            // act
            const promise = service.end();
            // assert
            await expectAsync(promise).toBeRejectedWithError(/uTracer echo validation failed/);
            expect(port.reader.releaseLock).toHaveBeenCalled();
            expect(port.writer.releaseLock).toHaveBeenCalled();
        });

        it('rejects non-hex response with a clear error', async () => {
            // arrange
            const port = new FakeSerialPort('000102030405060708090A0B0C0D0E0F10111G');
            (service as unknown as { port: SerialPort | null }).port = port;
            // act
            const promise = service.ping();
            // assert
            await expectAsync(promise).toBeRejectedWithError(/uTracer response invalid. Expected 38 hexadecimal characters/);
            expect(port.reader.releaseLock).toHaveBeenCalled();
            expect(port.writer.releaseLock).toHaveBeenCalled();
        });

        it('rejects odd-length response with a clear error', async () => {
            // arrange
            const port = new FakeSerialPort();
            (service as unknown as { port: SerialPort | null }).port = port;
            port.reader.read.and.callFake(() => {
                const echo = port.echoQueue.shift();
                if (echo !== undefined)
                    return Promise.resolve({ value: new TextEncoder().encode(echo), done: false } as ReadableStreamReadResult<Uint8Array>);
                return Promise.resolve({ value: new TextEncoder().encode('000102030405060708090A0B0C0D0E0F101112A'), done: false } as ReadableStreamReadResult<Uint8Array>);
            });
            // act
            const promise = service.ping();
            // assert
            await expectAsync(promise).toBeRejectedWithError(/Expected 38 hexadecimal characters, Received 39 characters/);
        });

        it('cancels a timed-out read without leaving the lock held', async () => {
            // arrange
            const port = new FakeSerialPort();
            (service as unknown as { port: SerialPort | null }).port = port;
            port.reader.read.and.callFake(() => new Promise<ReadableStreamReadResult<Uint8Array>>(() => undefined));
            const command = new Uint8Array([0x50, 0, 0, 0, 0, 0, 0, 0, 0]);
            // act
            const promise = (service as unknown as { sendCommandWithResponse: (value: Uint8Array, averaging: Averaging, timeout: number) => Promise<AdcData> }).sendCommandWithResponse(command, 0x40, 20);
            // assert
            await expectAsync(promise).toBeRejectedWithError(/Read timeout/);
            expect(port.reader.cancel).toHaveBeenCalled();
            expect(port.reader.releaseLock).toHaveBeenCalled();
            expect(port.writer.releaseLock).toHaveBeenCalled();
        });

        it('enforces an overall deadline when response bytes trickle in', async () => {
            // arrange
            const port = new FakeSerialPort();
            (service as unknown as { port: SerialPort | null }).port = port;
            let responseStarted = false;
            port.reader.read.and.callFake(() => {
                const echo = port.echoQueue.shift();
                if (echo !== undefined)
                    return Promise.resolve({ value: new TextEncoder().encode(echo), done: false } as ReadableStreamReadResult<Uint8Array>);
                responseStarted = true;
                return new Promise(resolve => setTimeout(() => resolve({ value: new Uint8Array([0x30]), done: false } as ReadableStreamReadResult<Uint8Array>), 5));
            });
            const command = new Uint8Array([0x50, 0, 0, 0, 0, 0, 0, 0, 0]);
            // act
            const promise = (service as unknown as { sendCommandWithResponse: (value: Uint8Array, averaging: Averaging, timeout: number) => Promise<AdcData> }).sendCommandWithResponse(command, 0x40, 30);
            // assert
            await expectAsync(promise).toBeRejectedWithError(/timeout/i);
            expect(responseStarted).toBeTrue();
        });

        it('rejects a closed stream and releases locks', async () => {
            // arrange
            const port = new FakeSerialPort();
            (service as unknown as { port: SerialPort | null }).port = port;
            port.reader.read.and.resolveTo({ value: undefined, done: true } as ReadableStreamReadResult<Uint8Array>);
            // act
            const promise = service.end();
            // assert
            await expectAsync(promise).toBeRejectedWithError(/Serial stream closed/);
            expect(port.reader.releaseLock).toHaveBeenCalled();
            expect(port.writer.releaseLock).toHaveBeenCalled();
        });

        it('enforces an overall deadline when echo bytes trickle in', async () => {
            // arrange
            const port = new FakeSerialPort();
            (service as unknown as { port: SerialPort | null }).port = port;
            port.reader.read.and.callFake(() => new Promise(resolve => setTimeout(() => {
                const echo = port.echoQueue.shift() ?? '';
                resolve({ value: new TextEncoder().encode(echo), done: false } as ReadableStreamReadResult<Uint8Array>);
            }, 5)));
            // act
            const promise = (service as unknown as { sendCommand: (command: Uint8Array, timeout: number) => Promise<void> }).sendCommand(new Uint8Array([0x30, 0, 0, 0, 0, 0, 0, 0, 0]), 20);
            // assert
            await expectAsync(promise).toBeRejectedWithError(/timeout/i);
            expect(port.reader.releaseLock).toHaveBeenCalled();
            expect(port.writer.releaseLock).toHaveBeenCalled();
        });

        it('opens the selected serial port with uTracer communication settings', async () => {
            // arrange
            const port = new FakeSerialPort();
            const serial = new FakeSerial();
            serial.requestPortSpy.and.resolveTo(port);
            Object.defineProperty(navigator, 'serial', { configurable: true, value: serial });
            const states: boolean[] = [];
            service.connectionState$.subscribe(state => states.push(state));
            // act
            await service.connect();
            // assert
            expect(port.openOptions).toEqual({ baudRate: 9600, dataBits: 8, stopBits: 1, parity: 'none', bufferSize: 255, flowControl: 'none' });
            expect(service.isConnected()).toBeTrue();
            expect(states).toEqual([false, true]);
            // act
            await service.disconnect();
            // assert
            expect(service.isConnected()).toBeFalse();
            expect(states).toEqual([false, true, false]);
        });

        it('reports disconnected when the readable stream is missing', () => {
            // arrange
            const port = new FakeSerialPort();
            (service as unknown as { port: SerialPort | null }).port = port;
            port.readable = null;
            // act
            const connected = service.isConnected();
            // assert
            expect(connected).toBeFalse();
        });

        it('reports disconnected when the writable stream is missing', () => {
            // arrange
            const port = new FakeSerialPort();
            (service as unknown as { port: SerialPort | null }).port = port;
            port.writable = null;
            // act
            const connected = service.isConnected();
            // assert
            expect(connected).toBeFalse();
        });

        it('resets connection state and notifies when the active port disconnects', async () => {
            // arrange
            const port = new FakeSerialPort();
            const serial = new FakeSerial();
            serial.requestPortSpy.and.resolveTo(port);
            Object.defineProperty(navigator, 'serial', { configurable: true, value: serial });
            const toastService = TestBed.inject(ToastService);
            const warningSpy = spyOn(toastService, 'warning');
            await service.connect();
            const states: boolean[] = [];
            service.connectionState$.subscribe(state => states.push(state));
            // act
            serial.dispatchDisconnect(port);
            // assert
            expect(service.isConnected()).toBeFalse();
            expect(states[states.length - 1]).toBeFalse();
            expect(warningSpy).toHaveBeenCalledWith('uTracer disconnected. Check the USB cable and reconnect.', 'uTracer Disconnected');
            await expectAsync(service.ping()).toBeRejectedWithError(/Serial port is not connected/);
        });

        it('ignores disconnect events for a different port', async () => {
            // arrange
            const port = new FakeSerialPort();
            const otherPort = new FakeSerialPort();
            const serial = new FakeSerial();
            serial.requestPortSpy.and.resolveTo(port);
            Object.defineProperty(navigator, 'serial', { configurable: true, value: serial });
            const toastService = TestBed.inject(ToastService);
            const warningSpy = spyOn(toastService, 'warning');
            await service.connect();
            // act
            serial.dispatchDisconnect(otherPort);
            // assert
            expect(service.isConnected()).toBeTrue();
            expect(warningSpy).not.toHaveBeenCalled();
        });

        it('cancels a pending read and closes the port when the active port disconnects', async () => {
            // arrange
            const port = new FakeSerialPort();
            const serial = new FakeSerial();
            serial.requestPortSpy.and.resolveTo(port);
            Object.defineProperty(navigator, 'serial', { configurable: true, value: serial });
            await service.connect();
            let markReadStarted!: () => void;
            const readStarted = new Promise<void>(resolve => markReadStarted = resolve);
            let resolveRead!: (result: ReadableStreamReadResult<Uint8Array>) => void;
            port.reader.read.and.callFake(() => {
                markReadStarted();
                return new Promise<ReadableStreamReadResult<Uint8Array>>(resolve => resolveRead = resolve);
            });
            port.reader.cancel.and.callFake(() => {
                resolveRead({ value: undefined, done: true } as ReadableStreamReadResult<Uint8Array>);
                return Promise.resolve();
            });
            const pingPromise = service.ping();
            const pingAssertion = expectAsync(pingPromise).toBeRejectedWithError(/Serial stream closed/);
            await readStarted;
            // act
            serial.dispatchDisconnect(port);
            // assert
            await pingAssertion;
            await new Promise(resolve => setTimeout(resolve, 0));
            expect(port.reader.cancel).toHaveBeenCalled();
            expect(port.reader.releaseLock).toHaveBeenCalled();
            expect(port.close).toHaveBeenCalled();
            expect(service.isConnected()).toBeFalse();
        });

        it('reconnects with a new port after a disconnect event', async () => {
            // arrange
            const firstPort = new FakeSerialPort();
            const secondPort = new FakeSerialPort('000102030405060708090A0B0C0D0E0F101112');
            const serial = new FakeSerial();
            const addListenerSpy = spyOn(serial, 'addEventListener').and.callThrough();
            serial.requestPortSpy.and.resolveTo(firstPort);
            Object.defineProperty(navigator, 'serial', { configurable: true, value: serial });
            await service.connect();
            serial.dispatchDisconnect(firstPort);
            serial.requestPortSpy.and.resolveTo(secondPort);
            // act
            await service.connect();
            const result = await service.ping();
            serial.dispatchDisconnect(firstPort);
            // assert
            expect(service.isConnected()).toBeTrue();
            expect(result.status).toBe(0);
            expect(secondPort.writtenText).toBe('500000000000000000');
            expect(addListenerSpy).toHaveBeenCalledTimes(1);
            expect(addListenerSpy).toHaveBeenCalledWith('disconnect', jasmine.any(Function));
        });

        it('rejects a queued command from before a disconnect after reconnecting', async () => {
            // arrange
            const firstPort = new FakeSerialPort();
            const secondPort = new FakeSerialPort('000102030405060708090A0B0C0D0E0F101112');
            const serial = new FakeSerial();
            serial.requestPortSpy.and.resolveTo(firstPort);
            Object.defineProperty(navigator, 'serial', { configurable: true, value: serial });
            await service.connect();
            let markWriteStarted!: () => void;
            const writeStarted = new Promise<void>(resolve => markWriteStarted = resolve);
            let rejectWrite!: (error: Error) => void;
            firstPort.writer.write.and.callFake(() => {
                markWriteStarted();
                return new Promise<void>((_resolve, reject) => rejectWrite = reject);
            });
            firstPort.writer.abort.and.callFake(() => {
                rejectWrite(new Error('write aborted'));
                return Promise.resolve();
            });
            const firstPing = service.ping();
            const firstPingAssertion = expectAsync(firstPing).toBeRejected();
            await writeStarted;
            const queuedEnd = service.end();
            const queuedEndAssertion = expectAsync(queuedEnd).toBeRejectedWithError(/Serial connection changed/);
            // act
            serial.dispatchDisconnect(firstPort);
            serial.requestPortSpy.and.resolveTo(secondPort);
            await service.connect();
            // assert
            await firstPingAssertion;
            await queuedEndAssertion;
            expect(service.isConnected()).toBeTrue();
            expect(secondPort.writtenText).toBe('');
        });

        it('completes disconnect cleanly when the port has already been lost', async () => {
            // arrange
            const port = new FakeSerialPort();
            const serial = new FakeSerial();
            serial.requestPortSpy.and.resolveTo(port);
            Object.defineProperty(navigator, 'serial', { configurable: true, value: serial });
            const toastService = TestBed.inject(ToastService);
            const warningSpy = spyOn(toastService, 'warning');
            await service.connect();
            const states: boolean[] = [];
            service.connectionState$.subscribe(state => states.push(state));
            port.readable = null;
            port.writable = null;
            port.close.and.rejectWith(new Error('already closed'));
            // act
            await expectAsync(service.disconnect()).toBeResolved();
            // assert
            expect(service.isConnected()).toBeFalse();
            expect(states[states.length - 1]).toBeFalse();
            expect(warningSpy).not.toHaveBeenCalled();
        });

        it('suppresses the disconnect warning during an intentional disconnect', async () => {
            // arrange
            const port = new FakeSerialPort();
            const serial = new FakeSerial();
            serial.requestPortSpy.and.resolveTo(port);
            Object.defineProperty(navigator, 'serial', { configurable: true, value: serial });
            const toastService = TestBed.inject(ToastService);
            const warningSpy = spyOn(toastService, 'warning');
            await service.connect();
            spyOn(service, 'setHeaterVoltage').and.callFake(() => {
                serial.dispatchDisconnect(port);
                return Promise.resolve();
            });
            spyOn(service, 'end').and.resolveTo();
            // act
            await expectAsync(service.disconnect()).toBeResolved();
            // assert
            expect(service.isConnected()).toBeFalse();
            expect(warningSpy).not.toHaveBeenCalled();
        });

        it('cancels an active read when disconnect is called on a port with missing streams', async () => {
            // arrange
            const port = new FakeSerialPort();
            const serial = new FakeSerial();
            serial.requestPortSpy.and.resolveTo(port);
            Object.defineProperty(navigator, 'serial', { configurable: true, value: serial });
            await service.connect();
            let markReadStarted!: () => void;
            const readStarted = new Promise<void>(resolve => markReadStarted = resolve);
            let resolveRead!: (result: ReadableStreamReadResult<Uint8Array>) => void;
            port.reader.read.and.callFake(() => {
                markReadStarted();
                return new Promise<ReadableStreamReadResult<Uint8Array>>(resolve => resolveRead = resolve);
            });
            port.reader.cancel.and.callFake(() => {
                resolveRead({ value: undefined, done: true } as ReadableStreamReadResult<Uint8Array>);
                return Promise.resolve();
            });
            const pingPromise = service.ping();
            const pingAssertion = expectAsync(pingPromise).toBeRejectedWithError(/Serial stream closed/);
            await readStarted;
            port.readable = null;
            port.writable = null;
            const toastService = TestBed.inject(ToastService);
            const warningSpy = spyOn(toastService, 'warning');
            // act
            await expectAsync(service.disconnect()).toBeResolved();
            // assert
            await pingAssertion;
            expect(port.reader.cancel).toHaveBeenCalled();
            expect(port.close).toHaveBeenCalled();
            expect(warningSpy).not.toHaveBeenCalled();
            expect(service.isConnected()).toBeFalse();
        });

        it('performs a bounded safe shutdown before closing on disconnect', async () => {
            // arrange
            const port = new FakeSerialPort();
            (service as unknown as { port: SerialPort | null }).port = port;
            // act
            await service.disconnect();
            // assert
            expect(port.writtenText).toContain('400000000000000000');
            expect(port.writtenText).toContain('300000000000000000');
            expect(port.close).toHaveBeenCalled();
            expect(service.isConnected()).toBeFalse();
        });

        it('runs heater-off, end and close in order on disconnect', async () => {
            // arrange
            const port = new FakeSerialPort();
            (service as unknown as { port: SerialPort | null }).port = port;
            const order: string[] = [];
            spyOn(service, 'setHeaterVoltage').and.callFake(() => {
                order.push('heater-off');
                return Promise.resolve();
            });
            spyOn(service, 'end').and.callFake(() => {
                order.push('end');
                return Promise.resolve();
            });
            port.close.and.callFake(() => {
                order.push('close');
                return Promise.resolve();
            });
            // act
            await service.disconnect();
            // assert
            expect(order).toEqual(['heater-off', 'end', 'close']);
        });

        it('cancels a pending read and releases locks before closing on disconnect', async () => {
            // arrange
            const port = new FakeSerialPort();
            (service as unknown as { port: SerialPort | null }).port = port;
            let markReadStarted!: () => void;
            const readStarted = new Promise<void>(resolve => markReadStarted = resolve);
            let resolveRead!: (result: ReadableStreamReadResult<Uint8Array>) => void;
            port.reader.read.and.callFake(() => {
                markReadStarted();
                return new Promise<ReadableStreamReadResult<Uint8Array>>(resolve => resolveRead = resolve);
            });
            port.reader.cancel.and.callFake(() => {
                resolveRead({ value: undefined, done: true } as ReadableStreamReadResult<Uint8Array>);
                return Promise.resolve();
            });
            let lockReleased = false;
            let releasedBeforeClose = false;
            port.reader.releaseLock.and.callFake(() => {
                lockReleased = true;
            });
            port.close.and.callFake(() => {
                releasedBeforeClose = lockReleased;
                return Promise.resolve();
            });
            const pingPromise = service.ping();
            const pingAssertion = expectAsync(pingPromise).toBeRejectedWithError(/Serial stream closed/);
            await readStarted;
            // act
            const disconnectPromise = service.disconnect();
            await expectAsync(disconnectPromise).toBeResolved();
            // assert
            await pingAssertion;
            expect(port.reader.cancel).toHaveBeenCalled();
            expect(releasedBeforeClose).toBeTrue();
            expect(port.close).toHaveBeenCalled();
        });

        it('serializes concurrent commands on the same serial port', async () => {
            // arrange
            const port = new FakeSerialPort('000102030405060708090A0B0C0D0E0F101112');
            (service as unknown as { port: SerialPort | null }).port = port;
            // act
            const results = await Promise.all([service.ping(), service.end()]);
            // assert
            expect(results[0].status).toBe(0);
            expect(port.writtenText).toBe('500000000000000000300000000000000000');
            expect(port.reader.releaseLock).toHaveBeenCalledTimes(2);
            expect(port.writer.releaseLock).toHaveBeenCalledTimes(2);
        });

        it('bounds shutdown and reports failure when an active command cannot be cancelled', async () => {
            // arrange
            const port = new FakeSerialPort();
            (service as unknown as { port: SerialPort | null }).port = port;
            let markWriteStarted!: () => void;
            const writeStarted = new Promise<void>(resolve => markWriteStarted = resolve);
            port.writer.write.and.callFake(() => {
                markWriteStarted();
                return new Promise<void>(() => undefined);
            });
            jasmine.clock().install();
            const pendingPing = service.ping();
            pendingPing.catch(() => undefined);
            await writeStarted;
            // act
            const shutdownPromise = service.shutdown();
            jasmine.clock().tick(1000);
            const completed = await shutdownPromise;
            // assert
            expect(completed).toBeFalse();
            jasmine.clock().uninstall();
        });

        it('aborts a stuck active writer during disconnect and releases locks before close', async () => {
            // arrange
            const port = new FakeSerialPort();
            (service as unknown as { port: SerialPort | null }).port = port;
            let firstWrite = true;
            let rejectWrite!: (error: Error) => void;
            let markWriteStarted!: () => void;
            const writeStarted = new Promise<void>(resolve => markWriteStarted = resolve);
            port.writer.write.and.callFake((chunk: Uint8Array) => {
                if (firstWrite) {
                    firstWrite = false;
                    markWriteStarted();
                    return new Promise<void>((_resolve, reject) => rejectWrite = reject);
                }
                const char = new TextDecoder().decode(chunk);
                port.writtenChars.push(char);
                port.echoQueue.push(char);
                if (port.writtenChars.length % 18 === 0)
                    port.echoQueue.push(...port.response);
                return Promise.resolve();
            });
            port.writer.abort.and.callFake(() => {
                rejectWrite(new Error('write aborted'));
                return Promise.resolve();
            });
            let lockReleased = false;
            let releasedBeforeClose = false;
            port.writer.releaseLock.and.callFake(() => {
                lockReleased = true;
            });
            port.close.and.callFake(() => {
                releasedBeforeClose = lockReleased;
                return Promise.resolve();
            });
            const pendingPing = service.ping();
            const pingAssertion = expectAsync(pendingPing).toBeRejected();
            await writeStarted;
            // act
            await service.disconnect();
            // assert
            await pingAssertion;
            expect(port.writer.abort).toHaveBeenCalled();
            expect(releasedBeforeClose).toBeTrue();
            expect(port.close).toHaveBeenCalled();
        });

        it('resolves disconnect within the timeout when an active command cannot be cancelled', async () => {
            // arrange
            const port = new FakeSerialPort();
            (service as unknown as { port: SerialPort | null }).port = port;
            let markWriteStarted!: () => void;
            const writeStarted = new Promise<void>(resolve => markWriteStarted = resolve);
            port.writer.write.and.callFake(() => {
                markWriteStarted();
                return new Promise<void>(() => undefined);
            });
            jasmine.clock().install();
            const pendingPing = service.ping();
            pendingPing.catch(() => undefined);
            await writeStarted;
            // act
            const disconnectPromise = service.disconnect();
            jasmine.clock().tick(1000);
            await expectAsync(disconnectPromise).toBeResolved();
            // assert
            expect(port.close).toHaveBeenCalled();
            expect(service.isConnected()).toBeFalse();
            jasmine.clock().uninstall();
        });

        it('closes the port when safe shutdown exceeds the short timeout', async () => {
            // arrange
            const port = new FakeSerialPort();
            (service as unknown as { port: SerialPort | null }).port = port;
            const heaterSpy = spyOn(service, 'setHeaterVoltage').and.returnValue(new Promise<void>(() => undefined));
            spyOn(service, 'end').and.resolveTo();
            jasmine.clock().install();
            // act
            const disconnectPromise = service.disconnect();
            jasmine.clock().tick(1000);
            await expectAsync(disconnectPromise).toBeResolved();
            // assert
            expect(heaterSpy).toHaveBeenCalledWith(0, 0);
            expect(port.close).toHaveBeenCalled();
            expect(service.isConnected()).toBeFalse();
            jasmine.clock().uninstall();
        });

        it('rejects disconnect when closing the port fails', async () => {
            // arrange
            const port = new FakeSerialPort();
            (service as unknown as { port: SerialPort | null }).port = port;
            port.close.and.returnValue(Promise.reject(new Error('close failed')));
            // act
            const promise = service.disconnect();
            // assert
            await expectAsync(promise).toBeRejectedWithError(/Failed to disconnect/);
            expect(service.isConnected()).toBeTrue();
        });
    });

    describe('UTracerService command framing', () => {

        it('frames a start command with compliance and gain settings', async () => {
            // arrange
            const port = new FakeSerialPort();
            (service as unknown as { port: SerialPort | null }).port = port;
            // act
            await service.start(150, 4, 0x03, 0x04);
            // assert
            expect(port.writtenText).toBe('000000000096040403');
            expect(port.reader.releaseLock).toHaveBeenCalled();
            expect(port.writer.releaseLock).toHaveBeenCalled();
        });

        it('frames a heater voltage command using the heater PWM calculation', async () => {
            // arrange
            const port = new FakeSerialPort();
            (service as unknown as { port: SerialPort | null }).port = port;
            // act
            await service.setHeaterVoltage(20, 6.3);
            // assert
            expect(port.writtenText).toBe('400000000000000065');
        });

        it('frames a set command with calculated voltage bytes', async () => {
            // arrange
            const port = new FakeSerialPort();
            (service as unknown as { port: SerialPort | null }).port = port;
            // act
            await service.set(20, 100, 50, -2, 6.3);
            // assert
            expect(port.writtenText).toBe('20016100CF00290065');
        });

        it('frames a measure command and decodes the response with selected averaging', async () => {
            // arrange
            const port = new FakeSerialPort('000102030405060708090A0B0C0D0E0F101112');
            (service as unknown as { port: SerialPort | null }).port = port;
            // act
            const result = await service.measure(20, 4, 100, 50, -2, 6.3);
            // assert
            expect(port.writtenText).toBe('10016100CF00290065');
            expect(result.status).toBe(0);
            expect(result.plateCurrentValue).toBe(258);
            expect(result.plateCurrentAverage).toBe(4);
            expect(result.screenCurrentAverage).toBe(4);
        });

        it('sends an abort command', async () => {
            // arrange
            const port = new FakeSerialPort();
            (service as unknown as { port: SerialPort | null }).port = port;
            // act
            await service.abort();
            // assert
            expect(port.writtenText).toBe('000000000000000000');
            expect(port.reader.releaseLock).toHaveBeenCalled();
            expect(port.writer.releaseLock).toHaveBeenCalled();
        });
    });

    describe('UTracerService command validation', () => {

        it('rejects a command when no serial port is connected', async () => {
            // act
            const promise = service.end();
            // assert
            await expectAsync(promise).toBeRejectedWithError('Serial port is not connected');
        });

        it('rejects commands that are not nine bytes long', async () => {
            // arrange
            const port = new FakeSerialPort();
            (service as unknown as { port: SerialPort | null }).port = port;
            // act
            const commandResult = (service as unknown as { sendCommand: (command: Uint8Array) => Promise<void> }).sendCommand(new Uint8Array([0x30, 0x00]));
            const responseResult = (service as unknown as { sendCommandWithResponse: (command: Uint8Array, averaging: Averaging) => Promise<AdcData> }).sendCommandWithResponse(new Uint8Array([0x50, 0x00]), 0x40);
            // assert
            await expectAsync(commandResult).toBeRejectedWithError('uTracer command must be 9 bytes long. Received: 2 bytes.');
            await expectAsync(responseResult).toBeRejectedWithError('uTracer command must be 9 bytes long. Received: 2 bytes.');
        });

        it('rejects expired commands and responses before touching the streams', async () => {
            // arrange
            const port = new FakeSerialPort();
            (service as unknown as { port: SerialPort | null }).port = port;
            // act
            const commandResult = (service as unknown as { sendCommand: (command: Uint8Array, timeout: number) => Promise<void> }).sendCommand(new Uint8Array([0x30, 0, 0, 0, 0, 0, 0, 0, 0]), 0);
            const responseResult = (service as unknown as { sendCommandWithResponse: (command: Uint8Array, averaging: Averaging, timeout: number) => Promise<AdcData> }).sendCommandWithResponse(new Uint8Array([0x50, 0, 0, 0, 0, 0, 0, 0, 0]), 0x40, 0);
            // assert
            await expectAsync(commandResult).toBeRejectedWithError('uTracer command timeout');
            await expectAsync(responseResult).toBeRejectedWithError('uTracer command response timeout');
        });

        it('rejects commands while the serial port is disconnecting', async () => {
            // arrange
            const port = new FakeSerialPort();
            (service as unknown as { port: SerialPort | null }).port = port;
            (service as unknown as { disconnecting: boolean }).disconnecting = true;
            // act
            const commandResult = service.end();
            const responseResult = service.ping();
            // assert
            await expectAsync(commandResult).toBeRejectedWithError('Serial port is disconnecting');
            await expectAsync(responseResult).toBeRejectedWithError('Serial port is disconnecting');
        });

        it('rejects commands when the serial port streams are unavailable', async () => {
            // arrange
            const port = new FakeSerialPort();
            port.readable = { getReader: () => null } as unknown as ReadableStream<Uint8Array>;
            (service as unknown as { port: SerialPort | null }).port = port;
            // act
            const commandResult = service.end();
            const responseResult = service.ping();
            // assert
            await expectAsync(commandResult).toBeRejectedWithError('Serial port streams are not available');
            await expectAsync(responseResult).toBeRejectedWithError('Serial port streams are not available');
        });
    });

    describe('UTracerService connection errors', () => {

        it('rejects connect when Web Serial API is not supported', async () => {
            // arrange
            const supportedSpy = spyOn(service, 'isSupported').and.returnValue(false);
            // act
            const promise = service.connect();
            // assert
            await expectAsync(promise).toBeRejectedWithError('Web Serial API is not supported in this browser');
            expect(supportedSpy).toHaveBeenCalled();
            expect(service.isConnected()).toBeFalse();
        });

        it('rejects a second connect while already connected', async () => {
            // arrange
            const port = new FakeSerialPort();
            const serial = new FakeSerial();
            serial.requestPortSpy.and.resolveTo(port);
            Object.defineProperty(navigator, 'serial', { configurable: true, value: serial });
            await service.connect();
            // act
            const promise = service.connect();
            // assert
            await expectAsync(promise).toBeRejectedWithError('A serial port is already connected. Disconnect first.');
            expect(service.isConnected()).toBeTrue();
        });

        it('rejects connect when port selection fails', async () => {
            // arrange
            const serial = new FakeSerial();
            serial.requestPortSpy.and.rejectWith(new Error('selection cancelled'));
            Object.defineProperty(navigator, 'serial', { configurable: true, value: serial });
            const states: boolean[] = [];
            service.connectionState$.subscribe(state => states.push(state));
            // act
            const promise = service.connect();
            // assert
            await expectAsync(promise).toBeRejectedWithError(/Failed to connect to serial port: Error: selection cancelled/);
            expect(service.isConnected()).toBeFalse();
            expect(states).toEqual([false]);
        });

        it('rejects connect when opening the port fails', async () => {
            // arrange
            const port = new FakeSerialPort();
            spyOn(port, 'open').and.rejectWith(new Error('open failed'));
            const serial = new FakeSerial();
            serial.requestPortSpy.and.resolveTo(port);
            Object.defineProperty(navigator, 'serial', { configurable: true, value: serial });
            const states: boolean[] = [];
            service.connectionState$.subscribe(state => states.push(state));
            // act
            const promise = service.connect();
            // assert
            await expectAsync(promise).toBeRejectedWithError(/Failed to connect to serial port: Error: open failed/);
            expect(service.isConnected()).toBeFalse();
            expect(states).toEqual([false]);
        });

        it('resolves disconnect when no serial port is connected', async () => {
            // act
            await expectAsync(service.disconnect()).toBeResolved();
            // assert
            expect(service.isConnected()).toBeFalse();
        });

        it('clears a stale disconnected port before reconnecting', async () => {
            // arrange
            const stalePort = new FakeSerialPort();
            (service as unknown as { port: SerialPort | null }).port = stalePort;
            stalePort.readable = null;
            const freshPort = new FakeSerialPort();
            const serial = new FakeSerial();
            serial.requestPortSpy.and.resolveTo(freshPort);
            Object.defineProperty(navigator, 'serial', { configurable: true, value: serial });
            // act
            await service.connect();
            // assert
            expect(stalePort.close).toHaveBeenCalled();
            expect(service.isConnected()).toBeTrue();
        });
    });
});
