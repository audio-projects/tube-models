import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AdcData, UTracerService } from '../services/utracer.service';
import { UTracerReaderService } from '../services/utracer-reader.service';
import { SettingsService } from '../services/settings.service';
import { ToastService } from '../services/toast.service';
import { UTracerSetupComponent } from './utracer-setup.component';

describe('UTracerSetupComponent', () => {

    let baseAdcData: AdcData;
    let component: UTracerSetupComponent;
    let fixture: ComponentFixture<UTracerSetupComponent>;
    let uTracerService: UTracerService;
    let readerService: UTracerReaderService;
    let settingsService: jasmine.SpyObj<SettingsService>;
    let toastService: jasmine.SpyObj<ToastService>;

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
        spyOn(globalThis, 'setTimeout').and.returnValue(0 as unknown as ReturnType<typeof setTimeout>);
        toastService = jasmine.createSpyObj<ToastService>('ToastService', ['success', 'error', 'info', 'warning']);
        settingsService = jasmine.createSpyObj<SettingsService>('SettingsService', ['get', 'set']);
        settingsService.get.and.returnValue(null);
        settingsService.set.and.stub();
        TestBed.configureTestingModule({
            imports: [UTracerSetupComponent],
            providers: [
                UTracerReaderService,
                { provide: ToastService, useValue: toastService },
                { provide: SettingsService, useValue: settingsService }
            ]
        });
        fixture = TestBed.createComponent(UTracerSetupComponent);
        component = fixture.componentInstance;
        uTracerService = TestBed.inject(UTracerService);
        readerService = TestBed.inject(UTracerReaderService);
    });

    describe('creation and calibration reset', () => {

        it('creates with the shared reader service', () => {
            // act
            fixture.detectChanges();
            // assert
            expect(component).toBeTruthy();
            expect(component.uTracerReaderService).toBe(readerService);
        });

        it('restores all calibration values and persists them on reset', () => {
            // arrange
            fixture.detectChanges();
            component.powerSupplyVoltageGain = 0.91;
            component.plateVoltageGain = 0.92;
            component.plateSaturationVoltage = 0.12;
            component.screenVoltageGain = 0.93;
            component.screenSaturationVoltage = 0.23;
            component.plateCurrentGain = 0.94;
            component.screenCurrentGain = 0.95;
            component.gridSaturationVoltage = 0.02;
            component.grid4VoltVoltageGain = 0.96;
            component.grid40VoltVoltageGain = 0.97;
            component.onPowerSupplyVoltageGainChange();
            component.onPlateVoltageGainChange();
            component.onPlateSaturationVoltageChange();
            component.onScreenVoltageGainChange();
            component.onScreenSaturationVoltageChange();
            component.onPlateCurrentGainChange();
            component.onScreenCurrentGainChange();
            component.onGridSaturationVoltageChange();
            component.onGrid4VoltVoltageGainChange();
            component.onGrid40VoltVoltageGainChange();
            settingsService.set.calls.reset();
            // act
            component.onReset();
            // assert
            expect(component.powerSupplyVoltageGain).toBe(1.0);
            expect(component.plateVoltageGain).toBe(1.0);
            expect(component.plateSaturationVoltage).toBe(-0.2);
            expect(component.screenVoltageGain).toBe(1.0);
            expect(component.screenSaturationVoltage).toBe(-0.2);
            expect(component.plateCurrentGain).toBe(1.0);
            expect(component.screenCurrentGain).toBe(1.0);
            expect(component.gridSaturationVoltage).toBe(-0.08);
            expect(component.grid4VoltVoltageGain).toBe(1.0);
            expect(component.grid40VoltVoltageGain).toBe(1.0);
            expect(uTracerService.powerSupplyVoltageGain).toBe(1.0);
            expect(uTracerService.plateVoltageGain).toBe(1.0);
            expect(uTracerService.plateSaturationVoltage).toBe(-0.2);
            expect(uTracerService.screenVoltageGain).toBe(1.0);
            expect(uTracerService.screenSaturationVoltage).toBe(-0.2);
            expect(uTracerService.plateCurrentGain).toBe(1.0);
            expect(uTracerService.screenCurrentGain).toBe(1.0);
            expect(uTracerService.gridSaturationVoltage).toBe(-0.08);
            expect(uTracerService.grid4VoltVoltageGain).toBe(1.0);
            expect(uTracerService.grid40VoltVoltageGain).toBe(1.0);
            expect(settingsService.set).toHaveBeenCalledWith('utracer.calibration.screenSaturationVoltage', -0.2);
        });

        it('restores screen saturation to the value loaded when initialized', () => {
            // arrange
            uTracerService.screenSaturationVoltage = -0.15;
            fixture.detectChanges();
            component.screenSaturationVoltage = 0.23;
            component.onScreenSaturationVoltageChange();
            settingsService.set.calls.reset();
            // act
            component.onReset();
            // assert
            expect(component.screenSaturationVoltage).toBe(-0.15);
            expect(uTracerService.screenSaturationVoltage).toBe(-0.15);
            expect(settingsService.set).toHaveBeenCalledWith('utracer.calibration.screenSaturationVoltage', -0.15);
        });

        it('renders the negative voltage gain slider with the configured calibration', () => {
            // arrange
            uTracerService.negativeVoltageGain = 1.05;
            // act
            fixture.detectChanges();
            const input = fixture.nativeElement.querySelector('#negative-voltage-gain') as HTMLInputElement;
            // assert
            expect(input).not.toBeNull();
            expect(input.min).toBe('0.9');
            expect(input.max).toBe('1.1');
            expect(input.step).toBe('0.0001');
            expect(fixture.nativeElement.textContent).toContain('Negative Voltage Gain');
            expect(fixture.nativeElement.textContent).toContain('1.0500');
        });

        it('restores the initial negative voltage gain on reset', () => {
            // arrange
            uTracerService.negativeVoltageGain = 1.05;
            fixture.detectChanges();
            component.negativeVoltageGain = 0.9;
            // act
            component.onReset();
            // assert
            expect(component.negativeVoltageGain).toBe(1.05);
            expect(uTracerService.negativeVoltageGain).toBe(1.05);
        });

        it('updates the service when the negative voltage gain changes', () => {
            // arrange
            fixture.detectChanges();
            component.negativeVoltageGain = 1.05;
            // act
            component.onNegativeVoltageGainChange();
            // assert
            expect(uTracerService.negativeVoltageGain).toBe(1.05);
        });
    });

    describe('read and measure flow', () => {

        it('reads live ADC data when no test voltages are set', async () => {
            // arrange
            const adcData: AdcData = { ...baseAdcData, positivePowerSupplyVoltage: 20 };
            spyOn(uTracerService, 'ping').and.resolveTo(adcData);
            // act
            await component.onRead();
            // assert
            expect(uTracerService.ping).toHaveBeenCalled();
            expect(component.adcData).toEqual(adcData);
        });

        it('starts and measures when test voltages are set', async () => {
            // arrange
            const adcData: AdcData = { ...baseAdcData, positivePowerSupplyVoltage: 20 };
            component.testGridVoltage = -2;
            component.testPlateVoltage = 100;
            component.testScreenVoltage = 0;
            component.testHeaterVoltage = 0;
            spyOn(uTracerService, 'ping').and.resolveTo(adcData);
            const startSpy = spyOn(uTracerService, 'start').and.resolveTo();
            const measureSpy = spyOn(uTracerService, 'measure').and.resolveTo(adcData);
            // act
            await component.onRead();
            // assert
            expect(startSpy).toHaveBeenCalledWith(0, 0x40, 0x08, 0x08);
            expect(measureSpy).toHaveBeenCalledWith(20, 0x40, 100, 0, -2, 0);
            expect(component.adcData).toEqual(adcData);
        });

        it('heats then reads live ADC data when only the heater voltage is set', async () => {
            // arrange
            const adcData: AdcData = { ...baseAdcData, positivePowerSupplyVoltage: 20 };
            component.testHeaterVoltage = 6.3;
            (globalThis.setTimeout as jasmine.Spy).and.callFake(((handler: TimerHandler) => {
                if (typeof handler === 'function')
                    handler();
                return 0;
            }) as typeof setTimeout);
            const pingSpy = spyOn(uTracerService, 'ping').and.resolveTo(adcData);
            spyOn(uTracerService, 'setHeaterVoltage').and.resolveTo();
            spyOn(uTracerService, 'start').and.resolveTo();
            // act
            await component.onRead();
            // assert
            expect(uTracerService.start).toHaveBeenCalledWith(0, 0x40, 0x08, 0x08);
            expect(pingSpy).toHaveBeenCalledTimes(2);
            expect(component.adcData).toEqual(adcData);
            expect(readerService.state).toBe('ready');
        });

        it('aborts an in-flight start and reports cancellation', async () => {
            // arrange
            component.testGridVoltage = -2;
            component.testHeaterVoltage = 6.3;
            const startSpy = spyOn(readerService, 'start').and.callFake((signal: AbortSignal) => new Promise<void>(resolve => signal.addEventListener('abort', () => resolve())));
            toastService.info.calls.reset();
            // act
            const readPromise = component.onRead();
            component.onAbort();
            await readPromise;
            // assert
            const signal = startSpy.calls.mostRecent().args[0];
            expect(signal.aborted).toBeTrue();
            expect(toastService.info).toHaveBeenCalledWith('Measurement cancelled by user');
            expect(component.adcData).toBeNull();
        });
    });

    describe('initialization and calibration controls', () => {

        it('schedules reader initialization with an abort signal', async () => {
            // arrange
            (globalThis.setTimeout as jasmine.Spy).and.callFake(((handler: TimerHandler) => {
                if (typeof handler === 'function')
                    handler();
                return 0;
            }) as typeof setTimeout);
            const initializeSpy = spyOn(readerService, 'initialize').and.resolveTo();
            // act
            fixture.detectChanges();
            for (let i = 0; i < 6; i++)
                await Promise.resolve();
            // assert
            expect(globalThis.setTimeout).toHaveBeenCalledWith(jasmine.any(Function), 100);
            expect(initializeSpy).toHaveBeenCalledTimes(1);
            expect(initializeSpy.calls.mostRecent().args[0] instanceof AbortSignal).toBeTrue();
        });

        it('updates hardware version and resets test voltages on version change', () => {
            // arrange
            fixture.detectChanges();
            component.uTracerVersion = '3+';
            component.testPlateVoltage = 200;
            component.testScreenVoltage = 100;
            component.testGridVoltage = -2;
            component.testHeaterVoltage = 6.3;
            component.heatingProgress = 50;
            // act
            component.onVersionChange();
            // assert
            expect(uTracerService.hardwareVersion).toBe('3+');
            expect(uTracerService.maximumHighVoltage).toBe(400);
            expect(component.testPlateVoltage).toBe(0);
            expect(component.testScreenVoltage).toBe(0);
            expect(component.testGridVoltage).toBe(0);
            expect(component.testHeaterVoltage).toBe(0);
            expect(component.heatingProgress).toBe(0);
        });

        it('clamps grid voltage to the negative supply range', () => {
            // arrange
            component.adcData = { ...baseAdcData, negativePowerSupplyVoltage: -40.5 };
            // act
            component.testGridVoltage = 5;
            component.validateGridVoltage();
            const positiveVoltage = component.testGridVoltage;
            component.testGridVoltage = -45;
            component.validateGridVoltage();
            const clampedNegativeVoltage = component.testGridVoltage;
            component.adcData = null;
            component.testGridVoltage = -10;
            component.validateGridVoltage();
            // assert
            expect(positiveVoltage).toBe(0);
            expect(clampedNegativeVoltage).toBe(-40);
            expect(component.testGridVoltage).toBe(0);
        });

        it('clamps plate and screen voltages to the maximum high voltage', () => {
            // arrange
            const maximum = uTracerService.maximumHighVoltage;
            // act
            component.testPlateVoltage = -5;
            component.validatePlateVoltage();
            const negativePlate = component.testPlateVoltage;
            component.testPlateVoltage = maximum + 50;
            component.validatePlateVoltage();
            component.testScreenVoltage = -5;
            component.validateScreenVoltage();
            const negativeScreen = component.testScreenVoltage;
            component.testScreenVoltage = maximum + 50;
            component.validateScreenVoltage();
            // assert
            expect(negativePlate).toBe(0);
            expect(component.testPlateVoltage).toBe(Math.floor(maximum));
            expect(negativeScreen).toBe(0);
            expect(component.testScreenVoltage).toBe(Math.floor(maximum));
        });

        it('clamps heater voltage to the power supply voltage', () => {
            // arrange
            component.adcData = { ...baseAdcData, positivePowerSupplyVoltage: 20.5 };
            // act
            component.testHeaterVoltage = -1;
            component.validateHeaterVoltage();
            const negativeHeater = component.testHeaterVoltage;
            component.testHeaterVoltage = 30;
            component.validateHeaterVoltage();
            const clampedHeater = component.testHeaterVoltage;
            component.adcData = null;
            component.testHeaterVoltage = 6.3;
            component.validateHeaterVoltage();
            // assert
            expect(negativeHeater).toBe(0);
            expect(clampedHeater).toBe(20.5);
            expect(component.testHeaterVoltage).toBe(0);
        });

        it('shows reader errors through the toast service', () => {
            // arrange
            fixture.detectChanges();
            spyOn(console, 'error');
            const reader = readerService as unknown as { emitError: (error: Error) => void };
            // act
            reader.emitError(new Error('reader failure'));
            reader.emitError(new Error(''));
            // assert
            expect(console.error).toHaveBeenCalled();
            expect(toastService.error).toHaveBeenCalledWith('reader failure');
            expect(toastService.error).toHaveBeenCalledWith('An unknown error occurred in the uTracer Reader Service');
        });
    });

    describe('OnPush progress updates', () => {
        it('should render heater status progress while heating', () => {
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
            expect(fixture.nativeElement.textContent).toContain('heating');
            expect(fixture.nativeElement.textContent).toContain('0.63V (6.7%)');
            // cleanup
            reader._state = 'idle';
        });

        it('should render ADC data after the reader emits a reading', async () => {
            // arrange
            fixture.detectChanges();
            const adcData: AdcData = {
                ...baseAdcData,
                positivePowerSupplyVoltage: 20,
                plateVoltage: 100.5
            };
            spyOn(uTracerService, 'ping').and.resolveTo(adcData);
            // act
            await readerService.read();
            fixture.detectChanges();
            // assert
            expect(fixture.nativeElement.textContent).toContain('100.500');
            expect(fixture.nativeElement.textContent).toContain('20.000');
        });
    });

    describe('shutdown paths', () => {

        it('stops reader and emits closed on close', async () => {
            // arrange
            const stopSpy = spyOn(readerService, 'stop').and.resolveTo();
            const closedSpy = spyOn(component.closed, 'emit');
            // act
            await component.onClose();
            // assert
            expect(stopSpy).toHaveBeenCalled();
            expect(closedSpy).toHaveBeenCalled();
        });

        it('shuts down a heated shared reader when setup closes', async () => {
            // arrange
            const adcData: AdcData = { ...baseAdcData, positivePowerSupplyVoltage: 20 };
            (globalThis.setTimeout as jasmine.Spy).and.callFake(((handler: TimerHandler) => {
                if (typeof handler === 'function')
                    handler();
                return 0;
            }) as typeof setTimeout);
            spyOn(uTracerService, 'ping').and.resolveTo(adcData);
            spyOn(uTracerService, 'setHeaterVoltage').and.resolveTo();
            spyOn(uTracerService, 'start').and.resolveTo();
            const endSpy = spyOn(uTracerService, 'end').and.resolveTo();
            spyOn(uTracerService, 'isConnected').and.returnValue(true);
            await readerService.start(new AbortController().signal, 0, 0x40, 0x08, 0x08, 6.3);
            // act
            await component.onClose();
            // assert
            expect(uTracerService.setHeaterVoltage).toHaveBeenCalledWith(0, 0);
            expect(endSpy).toHaveBeenCalled();
            expect(readerService.state).toBe('idle');
        });

        it('aborts active operation and stops reader on destroy', () => {
            // arrange
            const controller = new AbortController();
            (component as unknown as { abortController: AbortController | null }).abortController = controller;
            const abortSpy = spyOn(controller, 'abort');
            const stopSpy = spyOn(readerService, 'stop').and.resolveTo();
            // act
            component.ngOnDestroy();
            // assert
            expect(abortSpy).toHaveBeenCalled();
            expect(stopSpy).toHaveBeenCalled();
        });

        it('clears scheduled initialization timer on destroy', () => {
            // arrange
            fixture.detectChanges();
            const clearSpy = spyOn(globalThis, 'clearTimeout');
            // act
            component.ngOnDestroy();
            // assert
            expect(clearSpy).toHaveBeenCalledWith(0);
        });

        it('stops shared reader and aborts operation on pagehide and beforeunload', () => {
            // arrange
            const controller = new AbortController();
            (component as unknown as { abortController: AbortController | null }).abortController = controller;
            const abortSpy = spyOn(controller, 'abort');
            const stopSpy = spyOn(readerService, 'stop').and.resolveTo();
            // act
            component.onPageHide();
            component.onBeforeUnload();
            // assert
            expect(abortSpy).toHaveBeenCalledTimes(2);
            expect(stopSpy).toHaveBeenCalledTimes(2);
        });
    });
});
