import { TestBed } from '@angular/core/testing';
import { AdcData, UTracerService } from './utracer.service';
import { UTracerReaderService } from './utracer-reader.service';

describe('UTracerReaderService', () => {

    let baseAdcData: AdcData;
    let uTracerService: jasmine.SpyObj<UTracerService>;
    let service: UTracerReaderService;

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
        uTracerService = jasmine.createSpyObj<UTracerService>('UTracerService', ['start', 'ping', 'setHeaterVoltage', 'measure', 'end', 'isConnected', 'cancelActiveCommand']);
        uTracerService.isConnected.and.returnValue(true);
        uTracerService.cancelActiveCommand.and.resolveTo();
        TestBed.configureTestingModule({
            providers: [
                UTracerReaderService,
                { provide: UTracerService, useValue: uTracerService }
            ]
        });
        service = TestBed.inject(UTracerReaderService);
    });

    describe('initialize', () => {

        it('initializes the uTracer and emits initial ADC data', async () => {
            // arrange
            const adcData: AdcData = { ...baseAdcData, positivePowerSupplyVoltage: 20 };
            uTracerService.start.and.resolveTo();
            uTracerService.ping.and.resolveTo(adcData);
            const values: AdcData[] = [];
            service.adcData$.subscribe(value => values.push(value));
            // act
            await service.initialize(new AbortController().signal);
            // assert
            expect(uTracerService.start).toHaveBeenCalledWith(0, 0x40, 0x08, 0x08);
            expect(uTracerService.ping).toHaveBeenCalled();
            expect(values).toEqual([adcData]);
            expect(service.state).toBe('idle');
        });

        it('reports an aborted initialization without entering error state', async () => {
            // arrange
            const controller = new AbortController();
            controller.abort();
            uTracerService.start.and.resolveTo();
            uTracerService.ping.and.resolveTo({ ...baseAdcData, positivePowerSupplyVoltage: 20 });
            const errors: Error[] = [];
            service.error$.subscribe(error => errors.push(error));
            // act
            await service.initialize(controller.signal);
            // assert
            expect(errors.length).toBe(1);
            expect(errors[0].message).toContain('initialization aborted');
            expect(service.state).toBe('idle');
        });

        it('enters error state when initialization fails', async () => {
            // arrange
            uTracerService.start.and.resolveTo();
            uTracerService.ping.and.rejectWith(new Error('ping failed'));
            const errors: Error[] = [];
            service.error$.subscribe(error => errors.push(error));
            // act
            await service.initialize(new AbortController().signal);
            // assert
            expect(errors.length).toBe(1);
            expect(errors[0].message).toContain('Failed to initialize uTracer reader');
            expect(service.state).toBe('error');
        });

        it('ignores initialization when not idle', async () => {
            // arrange
            uTracerService.ping.and.resolveTo({ ...baseAdcData, positivePowerSupplyVoltage: 20 });
            uTracerService.start.and.resolveTo();
            await service.start(new AbortController().signal);
            uTracerService.ping.calls.reset();
            // act
            await service.initialize(new AbortController().signal);
            // assert
            expect(uTracerService.ping).not.toHaveBeenCalled();
            expect(service.state).toBe('ready');
        });
    });

    describe('start', () => {

        it('propagates measurement settings and becomes ready without heating', async () => {
            // arrange
            const adcData: AdcData = { ...baseAdcData, positivePowerSupplyVoltage: 20 };
            uTracerService.ping.and.resolveTo(adcData);
            uTracerService.start.and.resolveTo();
            const values: AdcData[] = [];
            service.adcData$.subscribe(value => values.push(value));
            // act
            await service.start(new AbortController().signal, 200, 0x40, 0x03, 0x04, 0);
            // assert
            expect(uTracerService.start).toHaveBeenCalledWith(200, 0x40, 0x03, 0x04);
            expect(uTracerService.setHeaterVoltage).not.toHaveBeenCalled();
            expect(values).toEqual([adcData]);
            expect(service.state).toBe('ready');
        });

        it('ramps the heater and reports progress before starting measurement', async () => {
            // arrange
            const adcData: AdcData = { ...baseAdcData, positivePowerSupplyVoltage: 20 };
            uTracerService.ping.and.resolveTo(adcData);
            uTracerService.setHeaterVoltage.and.resolveTo();
            uTracerService.start.and.resolveTo();
            spyOn(globalThis, 'setTimeout').and.callFake(((handler: TimerHandler) => {
                if (typeof handler === 'function')
                    handler();
                return 0;
            }) as typeof setTimeout);
            const statuses: { voltage: number; percentage: number }[] = [];
            service.heater$.subscribe(status => statuses.push(status));
            // act
            await service.start(new AbortController().signal, 200, 0x40, 0x03, 0x04, 6.3);
            // assert
            expect(uTracerService.setHeaterVoltage).toHaveBeenCalledTimes(15);
            expect(uTracerService.setHeaterVoltage).toHaveBeenCalledWith(20, 0.63);
            expect(uTracerService.setHeaterVoltage).toHaveBeenCalledWith(20, 6.3);
            expect(uTracerService.start).toHaveBeenCalledWith(200, 0x40, 0x03, 0x04);
            expect(statuses[0]).toEqual({ voltage: 0, percentage: 0 });
            expect(statuses[statuses.length - 1]).toEqual({ voltage: 6.3, percentage: 100 });
            expect(service.state).toBe('ready');
        });

        it('rejects heater voltage above power supply voltage', async () => {
            // arrange
            const adcData: AdcData = { ...baseAdcData, positivePowerSupplyVoltage: 20 };
            uTracerService.ping.and.resolveTo(adcData);
            const errors: Error[] = [];
            service.error$.subscribe(error => errors.push(error));
            // act
            await service.start(new AbortController().signal, 200, 0x40, 0x08, 0x08, 30);
            // assert
            expect(errors.length).toBe(1);
            expect(errors[0].message).toContain('exceeds power supply voltage');
            expect(uTracerService.setHeaterVoltage).not.toHaveBeenCalled();
            expect(service.state).toBe('idle');
        });

        it('turns the heater off when heating is aborted', async () => {
            // arrange
            const adcData: AdcData = { ...baseAdcData, positivePowerSupplyVoltage: 20 };
            const controller = new AbortController();
            uTracerService.ping.and.resolveTo(adcData);
            uTracerService.setHeaterVoltage.and.callFake((_positivePowerSupplyVoltage: number, voltage: number) => {
                if (voltage > 0)
                    controller.abort();
                return Promise.resolve();
            });
            const statuses: { voltage: number; percentage: number }[] = [];
            service.heater$.subscribe(status => statuses.push(status));
            // act
            await service.start(controller.signal, 200, 0x40, 0x08, 0x08, 6.3);
            // assert
            expect(uTracerService.setHeaterVoltage).toHaveBeenCalledWith(20, 0.63);
            expect(uTracerService.setHeaterVoltage).toHaveBeenCalledWith(0, 0);
            expect(statuses[statuses.length - 1]).toEqual({ voltage: 0, percentage: 0 });
            expect(uTracerService.start).not.toHaveBeenCalled();
            expect(service.state).toBe('idle');
        });

        it('emits an error and resets state when start fails', async () => {
            // arrange
            const adcData: AdcData = { ...baseAdcData, positivePowerSupplyVoltage: 20 };
            uTracerService.ping.and.resolveTo(adcData);
            uTracerService.start.and.rejectWith(new Error('start failed'));
            const errors: Error[] = [];
            service.error$.subscribe(error => errors.push(error));
            // act
            await service.start(new AbortController().signal, 200, 0x40, 0x08, 0x08, 0);
            // assert
            expect(errors.length).toBe(1);
            expect(errors[0].message).toContain('Failed to start uTracer reading');
            expect(service.state).toBe('idle');
        });

        it('ignores start when not idle', async () => {
            // arrange
            uTracerService.ping.and.resolveTo({ ...baseAdcData, positivePowerSupplyVoltage: 20 });
            uTracerService.start.and.resolveTo();
            await service.start(new AbortController().signal);
            uTracerService.ping.calls.reset();
            // act
            await service.start(new AbortController().signal, 200, 0x40, 0x08, 0x08, 0);
            // assert
            expect(uTracerService.ping).not.toHaveBeenCalled();
            expect(service.state).toBe('ready');
        });
    });

    describe('measure', () => {

        it('returns null and emits error when measurement fails', async () => {
            // arrange
            uTracerService.ping.and.resolveTo({ ...baseAdcData, positivePowerSupplyVoltage: 20 });
            uTracerService.start.and.resolveTo();
            await service.start(new AbortController().signal);
            uTracerService.measure.and.rejectWith(new Error('measure failed'));
            const errors: Error[] = [];
            service.error$.subscribe(error => errors.push(error));
            // act
            const result = await service.measure(20, 0x40, 100, 0, -2, 6.3);
            // assert
            expect(result).toBeNull();
            expect(errors.length).toBe(1);
            expect(errors[0].message).toContain('Failed to read measurement from uTracer');
            expect(service.state).toBe('ready');
        });

        it('performs measurement when ready and emits ADC data', async () => {
            // arrange
            const adcData: AdcData = { ...baseAdcData, positivePowerSupplyVoltage: 20, plateCurrent: 5.5 };
            uTracerService.ping.and.resolveTo(adcData);
            uTracerService.start.and.resolveTo();
            await service.start(new AbortController().signal);
            uTracerService.measure.and.resolveTo(adcData);
            const values: AdcData[] = [];
            service.adcData$.subscribe(value => values.push(value));
            // act
            const result = await service.measure(20, 4, 100, 0, -2, 6.3);
            // assert
            expect(uTracerService.measure).toHaveBeenCalledWith(20, 4, 100, 0, -2, 6.3);
            expect(result).toEqual(adcData);
            expect(values[values.length - 1]).toEqual(adcData);
            expect(service.state).toBe('ready');
        });

        it('returns null when not ready', async () => {
            // act
            const result = await service.measure(20, 0x40, 100, 0, -2, 6.3);
            // assert
            expect(result).toBeNull();
            expect(uTracerService.measure).not.toHaveBeenCalled();
        });
    });

    describe('read', () => {

        it('reads ADC data from idle state and returns to idle', async () => {
            // arrange
            const adcData: AdcData = { ...baseAdcData, positivePowerSupplyVoltage: 20 };
            uTracerService.ping.and.resolveTo(adcData);
            const values: AdcData[] = [];
            service.adcData$.subscribe(value => values.push(value));
            // act
            await service.read();
            // assert
            expect(values).toEqual([adcData]);
            expect(service.state).toBe('idle');
        });

        it('keeps ready state after reading when ready', async () => {
            // arrange
            const adcData: AdcData = { ...baseAdcData, positivePowerSupplyVoltage: 20 };
            uTracerService.ping.and.resolveTo(adcData);
            uTracerService.start.and.resolveTo();
            await service.start(new AbortController().signal);
            // act
            await service.read();
            // assert
            expect(service.state).toBe('ready');
        });

        it('emits error when read fails', async () => {
            // arrange
            uTracerService.ping.and.rejectWith(new Error('read failed'));
            const errors: Error[] = [];
            service.error$.subscribe(error => errors.push(error));
            // act
            await service.read();
            // assert
            expect(errors.length).toBe(1);
            expect(errors[0].message).toContain('Failed to read from uTracer');
            expect(service.state).toBe('idle');
        });
    });

    describe('stop', () => {

        it('turns heater off and ends the sequence from ready state', async () => {
            // arrange
            const adcData: AdcData = { ...baseAdcData, positivePowerSupplyVoltage: 20 };
            uTracerService.ping.and.resolveTo(adcData);
            uTracerService.setHeaterVoltage.and.resolveTo();
            uTracerService.start.and.resolveTo();
            uTracerService.end.and.resolveTo();
            spyOn(globalThis, 'setTimeout').and.callFake(((handler: TimerHandler) => {
                if (typeof handler === 'function')
                    handler();
                return 0;
            }) as typeof setTimeout);
            await service.start(new AbortController().signal, 200, 0x40, 0x08, 0x08, 6.3);
            uTracerService.setHeaterVoltage.calls.reset();
            const statuses: { voltage: number; percentage: number }[] = [];
            service.heater$.subscribe(status => statuses.push(status));
            // act
            await service.stop();
            // assert
            expect(uTracerService.setHeaterVoltage).toHaveBeenCalledWith(0, 0);
            expect(uTracerService.end).toHaveBeenCalled();
            expect(statuses[statuses.length - 1]).toEqual({ voltage: 0, percentage: 0 });
            expect(service.state).toBe('idle');
        });

        it('turns heater off from heating state when stopped before ready', async () => {
            // arrange
            const adcData: AdcData = { ...baseAdcData, positivePowerSupplyVoltage: 20 };
            let resolveRamp!: () => void;
            const rampPromise = new Promise<void>(resolve => resolveRamp = resolve);
            uTracerService.ping.and.resolveTo(adcData);
            uTracerService.end.and.resolveTo();
            uTracerService.setHeaterVoltage.and.callFake((_positivePowerSupplyVoltage: number, voltage: number) => {
                if (voltage === 0)
                    return Promise.resolve();
                return rampPromise;
            });
            const startPromise = service.start(new AbortController().signal, 200, 0x40, 0x08, 0x08, 6.3);
            for (let i = 0; i < 4; i++)
                await Promise.resolve();
            expect(service.state).toBe('heating');
            // act
            await service.stop();
            // assert
            expect(uTracerService.setHeaterVoltage).toHaveBeenCalledWith(0, 0);
            expect(service.state).toBe('idle');
            resolveRamp();
            await startPromise;
        });

        it('does nothing when idle with no active heater', async () => {
            // act
            await service.stop();
            // assert
            expect(uTracerService.setHeaterVoltage).not.toHaveBeenCalled();
            expect(uTracerService.end).not.toHaveBeenCalled();
            expect(service.state).toBe('idle');
        });

        it('reports error but resets state when end fails', async () => {
            // arrange
            uTracerService.ping.and.resolveTo({ ...baseAdcData, positivePowerSupplyVoltage: 20 });
            uTracerService.start.and.resolveTo();
            uTracerService.end.and.rejectWith(new Error('end failed'));
            await service.start(new AbortController().signal);
            const errors: Error[] = [];
            service.error$.subscribe(error => errors.push(error));
            // act
            await service.stop();
            // assert
            expect(errors.length).toBe(1);
            expect(errors[0].message).toContain('Failed to stop uTracer');
            expect(service.state).toBe('idle');
        });

        it('cancels active command before heater-off and end while measuring', async () => {
            // arrange
            const adcData: AdcData = { ...baseAdcData, positivePowerSupplyVoltage: 20 };
            const order: string[] = [];
            uTracerService.ping.and.resolveTo(adcData);
            uTracerService.setHeaterVoltage.and.callFake((_positivePowerSupplyVoltage: number, voltage: number) => {
                if (voltage === 0)
                    order.push('heater-off');
                return Promise.resolve();
            });
            uTracerService.start.and.resolveTo();
            uTracerService.end.and.callFake(() => {
                order.push('end');
                return Promise.resolve();
            });
            uTracerService.cancelActiveCommand.and.callFake(() => {
                order.push('cancel');
                return Promise.resolve();
            });
            spyOn(globalThis, 'setTimeout').and.callFake(((handler: TimerHandler) => {
                if (typeof handler === 'function')
                    handler();
                return 0;
            }) as typeof setTimeout);
            await service.start(new AbortController().signal, 0, 0x40, 0x08, 0x08, 6.3);
            order.length = 0;
            let resolveMeasure!: (adcData: AdcData) => void;
            const measurePromise = new Promise<AdcData>(resolve => resolveMeasure = resolve);
            uTracerService.measure.and.returnValue(measurePromise);
            const errors: Error[] = [];
            service.error$.subscribe(error => errors.push(error));
            const pendingMeasure = service.measure(20, 0x40, 100, 0, -2, 6.3);
            // act
            await service.stop();
            const stopState = service.state;
            resolveMeasure(adcData);
            const result = await pendingMeasure;
            // assert
            expect(order).toEqual(['cancel', 'heater-off', 'end']);
            expect(stopState).toBe('idle');
            expect(result).toBeNull();
            expect(errors.length).toBe(0);
            expect(service.state).toBe('idle');
        });

        it('keeps error state and retries heater-off on next stop', async () => {
            // arrange
            const adcData: AdcData = { ...baseAdcData, positivePowerSupplyVoltage: 20 };
            uTracerService.ping.and.resolveTo(adcData);
            uTracerService.setHeaterVoltage.and.resolveTo();
            uTracerService.start.and.resolveTo();
            uTracerService.end.and.resolveTo();
            spyOn(globalThis, 'setTimeout').and.callFake(((handler: TimerHandler) => {
                if (typeof handler === 'function')
                    handler();
                return 0;
            }) as typeof setTimeout);
            await service.start(new AbortController().signal, 0, 0x40, 0x08, 0x08, 6.3);
            uTracerService.setHeaterVoltage.and.rejectWith(new Error('off failed'));
            const errors: Error[] = [];
            service.error$.subscribe(error => errors.push(error));
            // act
            await service.stop();
            const errorState = service.state;
            uTracerService.setHeaterVoltage.and.resolveTo();
            await service.stop();
            // assert
            expect(errors.length).toBe(1);
            expect(errorState).toBe('error');
            expect(uTracerService.setHeaterVoltage).toHaveBeenCalledWith(0, 0);
            expect(uTracerService.end).toHaveBeenCalled();
            expect(service.state).toBe('idle');
        });
        it('keeps error state after heater-off fails during active heating', async () => {
            // arrange
            const adcData: AdcData = { ...baseAdcData, positivePowerSupplyVoltage: 20 };
            let resolveRamp!: () => void;
            const rampPromise = new Promise<void>(resolve => resolveRamp = resolve);
            uTracerService.ping.and.resolveTo(adcData);
            uTracerService.end.and.resolveTo();
            uTracerService.setHeaterVoltage.and.callFake((_positivePowerSupplyVoltage: number, voltage: number) => {
                if (voltage === 0)
                    return Promise.reject(new Error('off failed'));
                return rampPromise;
            });
            spyOn(console, 'error');
            const errors: Error[] = [];
            service.error$.subscribe(error => errors.push(error));
            const startPromise = service.start(new AbortController().signal, 0, 0x40, 0x08, 0x08, 6.3);
            for (let i = 0; i < 4; i++)
                await Promise.resolve();
            // act
            await service.stop();
            const stateAfterStop = service.state;
            resolveRamp();
            await startPromise;
            // assert
            expect(errors.length).toBe(1);
            expect(stateAfterStop).toBe('error');
            expect(uTracerService.setHeaterVoltage).toHaveBeenCalledWith(0, 0);
            expect(service.state).toBe('error');
        });
        it('reports error when centralized shutdown returns failure', async () => {
            // arrange
            const adcData: AdcData = { ...baseAdcData, positivePowerSupplyVoltage: 20 };
            uTracerService.ping.and.resolveTo(adcData);
            uTracerService.setHeaterVoltage.and.resolveTo();
            uTracerService.start.and.resolveTo();
            spyOn(globalThis, 'setTimeout').and.callFake(((handler: TimerHandler) => {
                if (typeof handler === 'function')
                    handler();
                return 0;
            }) as typeof setTimeout);
            await service.start(new AbortController().signal, 0, 0x40, 0x08, 0x08, 6.3);
            const errors: Error[] = [];
            service.error$.subscribe(error => errors.push(error));
            const shutdownSpy = jasmine.createSpy('shutdown').and.resolveTo(false);
            Object.defineProperty(uTracerService, 'shutdown', { configurable: true, value: shutdownSpy });
            // act
            await service.stop();
            // assert
            expect(shutdownSpy).toHaveBeenCalled();
            expect(errors.length).toBe(1);
            expect(errors[0].message).toContain('Failed to stop uTracer');
            expect(service.state).toBe('error');
        });
    });

    describe('ngOnDestroy', () => {

        it('aborts active heating and shuts down the heater', async () => {
            // arrange
            const adcData: AdcData = { ...baseAdcData, positivePowerSupplyVoltage: 20 };
            let resolveRamp!: () => void;
            const rampPromise = new Promise<void>(resolve => resolveRamp = resolve);
            uTracerService.ping.and.resolveTo(adcData);
            uTracerService.end.and.resolveTo();
            uTracerService.setHeaterVoltage.and.callFake((_positivePowerSupplyVoltage: number, voltage: number) => {
                if (voltage === 0)
                    return Promise.resolve();
                return rampPromise;
            });
            const startPromise = service.start(new AbortController().signal, 200, 0x40, 0x08, 0x08, 6.3);
            for (let i = 0; i < 4; i++)
                await Promise.resolve();
            // act
            service.ngOnDestroy();
            for (let i = 0; i < 10; i++)
                await Promise.resolve();
            // assert
            expect(uTracerService.setHeaterVoltage).toHaveBeenCalledWith(0, 0);
            expect(service.state).toBe('idle');
            resolveRamp();
            await startPromise;
        });
    });

    describe('state transitions', () => {

        it('exposes initializing and reading states while initialization is pending', async () => {
            // arrange
            let resolveStart!: () => void;
            const startPromise = new Promise<void>(resolve => resolveStart = resolve);
            uTracerService.start.and.returnValue(startPromise);
            let resolvePing!: (value: AdcData) => void;
            uTracerService.ping.and.returnValue(new Promise<AdcData>(resolve => resolvePing = resolve));
            // act
            const initPromise = service.initialize(new AbortController().signal);
            const stateWhileStarting = service.state;
            resolveStart();
            for (let i = 0; i < 4; i++)
                await Promise.resolve();
            const stateWhilePinging = service.state;
            resolvePing({ ...baseAdcData, positivePowerSupplyVoltage: 20 });
            await initPromise;
            // assert
            expect(stateWhileStarting).toBe('initializing');
            expect(stateWhilePinging).toBe('reading');
            expect(service.state).toBe('idle');
        });

        it('exposes reading and heating states while starting with heater voltage', async () => {
            // arrange
            const adcData: AdcData = { ...baseAdcData, positivePowerSupplyVoltage: 20 };
            let resolvePing!: (value: AdcData) => void;
            uTracerService.ping.and.returnValue(new Promise<AdcData>(resolve => resolvePing = resolve));
            let heaterCalls = 0;
            let resolveHeater!: () => void;
            const heaterPromise = new Promise<void>(resolve => resolveHeater = resolve);
            uTracerService.setHeaterVoltage.and.callFake(() => {
                heaterCalls++;
                if (heaterCalls === 1)
                    return heaterPromise;
                return Promise.resolve();
            });
            let stateWhenStartCalled: string | undefined;
            uTracerService.start.and.callFake(() => {
                stateWhenStartCalled = service.state;
                return Promise.resolve();
            });
            spyOn(globalThis, 'setTimeout').and.callFake(((handler: TimerHandler) => {
                if (typeof handler === 'function')
                    handler();
                return 0;
            }) as typeof setTimeout);
            // act
            const startPromise = service.start(new AbortController().signal, 200, 0x40, 0x08, 0x08, 6.3);
            const stateWhilePinging = service.state;
            resolvePing(adcData);
            for (let i = 0; i < 6; i++)
                await Promise.resolve();
            const stateWhileHeating = service.state;
            resolveHeater();
            await startPromise;
            // assert
            expect(stateWhilePinging).toBe('reading');
            expect(stateWhileHeating).toBe('heating');
            expect(stateWhenStartCalled).toBe('heating');
            expect(service.state).toBe('ready');
        });

        it('exposes reading while a measurement is pending and returns to ready', async () => {
            // arrange
            uTracerService.ping.and.resolveTo({ ...baseAdcData, positivePowerSupplyVoltage: 20 });
            uTracerService.start.and.resolveTo();
            await service.start(new AbortController().signal);
            let resolveMeasure!: (value: AdcData) => void;
            uTracerService.measure.and.returnValue(new Promise<AdcData>(resolve => resolveMeasure = resolve));
            // act
            const pending = service.measure(20, 0x40, 100, 0, -2, 6.3);
            const stateWhileMeasuring = service.state;
            resolveMeasure({ ...baseAdcData, positivePowerSupplyVoltage: 20 });
            await pending;
            // assert
            expect(stateWhileMeasuring).toBe('reading');
            expect(service.state).toBe('ready');
        });
    });

    describe('heater ramp timing', () => {

        it('advances the heater ramp one second per step with fake timers', async () => {
            // arrange
            jasmine.clock().install();
            try {
                uTracerService.ping.and.resolveTo({ ...baseAdcData, positivePowerSupplyVoltage: 20 });
                uTracerService.setHeaterVoltage.and.resolveTo();
                uTracerService.start.and.resolveTo();
                const statuses: { voltage: number; percentage: number }[] = [];
                service.heater$.subscribe(status => statuses.push(status));
                // act
                const startPromise = service.start(new AbortController().signal, 200, 0x40, 0x03, 0x04, 6.3);
                for (let i = 0; i < 20; i++)
                    await Promise.resolve();
                const callsAfterFirstStep = uTracerService.setHeaterVoltage.calls.count();
                jasmine.clock().tick(1000);
                for (let i = 0; i < 20; i++)
                    await Promise.resolve();
                const callsAfterSecondStep = uTracerService.setHeaterVoltage.calls.count();
                for (let i = 0; i < 14; i++) {
                    jasmine.clock().tick(1000);
                    for (let j = 0; j < 20; j++)
                        await Promise.resolve();
                }
                await startPromise;
                // assert
                expect(callsAfterFirstStep).toBe(1);
                expect(callsAfterSecondStep).toBe(2);
                expect(uTracerService.setHeaterVoltage).toHaveBeenCalledTimes(15);
                expect(uTracerService.setHeaterVoltage).toHaveBeenCalledWith(20, 0.63);
                expect(uTracerService.setHeaterVoltage).toHaveBeenCalledWith(20, 6.3);
                expect(uTracerService.start).toHaveBeenCalledWith(200, 0x40, 0x03, 0x04);
                expect(statuses[0]).toEqual({ voltage: 0, percentage: 0 });
                expect(statuses[statuses.length - 1]).toEqual({ voltage: 6.3, percentage: 100 });
                expect(service.state).toBe('ready');
            }
            finally {
                jasmine.clock().uninstall();
            }
        });
    });

    describe('abort stages', () => {

        it('aborts initialization before ping and emits an aborted error', async () => {
            // arrange
            const controller = new AbortController();
            let resolveStart!: () => void;
            uTracerService.start.and.returnValue(new Promise<void>(resolve => resolveStart = resolve));
            const errors: Error[] = [];
            service.error$.subscribe(error => errors.push(error));
            // act
            const promise = service.initialize(controller.signal);
            controller.abort();
            resolveStart();
            await promise;
            // assert
            expect(uTracerService.ping).not.toHaveBeenCalled();
            expect(errors.length).toBe(1);
            expect(errors[0].message).toBe('uTracer reader initialization aborted');
            expect(service.state).toBe('idle');
        });

        it('aborts initialization after ping when the signal is aborted during the ping', async () => {
            // arrange
            const controller = new AbortController();
            uTracerService.start.and.resolveTo();
            let resolvePing!: (value: AdcData) => void;
            uTracerService.ping.and.returnValue(new Promise<AdcData>(resolve => resolvePing = resolve));
            const errors: Error[] = [];
            service.error$.subscribe(error => errors.push(error));
            // act
            const promise = service.initialize(controller.signal);
            for (let i = 0; i < 4; i++)
                await Promise.resolve();
            controller.abort();
            resolvePing({ ...baseAdcData, positivePowerSupplyVoltage: 20 });
            await promise;
            // assert
            expect(errors.length).toBe(1);
            expect(errors[0].message).toBe('uTracer reader initialization aborted');
            expect(service.state).toBe('idle');
        });

        it('aborts start before heating when the signal is aborted during the ping', async () => {
            // arrange
            const controller = new AbortController();
            let resolvePing!: (value: AdcData) => void;
            uTracerService.ping.and.returnValue(new Promise<AdcData>(resolve => resolvePing = resolve));
            const errors: Error[] = [];
            service.error$.subscribe(error => errors.push(error));
            // act
            const promise = service.start(controller.signal, 200, 0x40, 0x08, 0x08, 6.3);
            controller.abort();
            resolvePing({ ...baseAdcData, positivePowerSupplyVoltage: 20 });
            await promise;
            // assert
            expect(uTracerService.setHeaterVoltage).not.toHaveBeenCalled();
            expect(uTracerService.start).not.toHaveBeenCalled();
            expect(errors.length).toBe(0);
            expect(service.state).toBe('idle');
        });

        it('aborts start after heating and turns off the heater before configuration completes', async () => {
            // arrange
            const controller = new AbortController();
            uTracerService.ping.and.resolveTo({ ...baseAdcData, positivePowerSupplyVoltage: 20 });
            uTracerService.setHeaterVoltage.and.resolveTo();
            let startStarted = false;
            let resolveStart!: () => void;
            uTracerService.start.and.callFake(() => {
                startStarted = true;
                return new Promise<void>(resolve => resolveStart = resolve);
            });
            spyOn(globalThis, 'setTimeout').and.callFake(((handler: TimerHandler) => {
                if (typeof handler === 'function')
                    handler();
                return 0;
            }) as typeof setTimeout);
            const errors: Error[] = [];
            service.error$.subscribe(error => errors.push(error));
            // act
            const promise = service.start(controller.signal, 200, 0x40, 0x08, 0x08, 6.3);
            for (let i = 0; i < 200 && !startStarted; i++)
                await Promise.resolve();
            controller.abort();
            resolveStart();
            await promise;
            // assert
            expect(startStarted).toBeTrue();
            expect(uTracerService.setHeaterVoltage).toHaveBeenCalledWith(0, 0);
            expect(errors.length).toBe(0);
            expect(service.state).toBe('idle');
        });
    });

    describe('heater shutdown on start error', () => {

        it('turns off the heater and emits an error when the start command fails', async () => {
            // arrange
            uTracerService.ping.and.resolveTo({ ...baseAdcData, positivePowerSupplyVoltage: 20 });
            uTracerService.setHeaterVoltage.and.resolveTo();
            uTracerService.start.and.rejectWith(new Error('start failed'));
            spyOn(globalThis, 'setTimeout').and.callFake(((handler: TimerHandler) => {
                if (typeof handler === 'function')
                    handler();
                return 0;
            }) as typeof setTimeout);
            const errors: Error[] = [];
            service.error$.subscribe(error => errors.push(error));
            // act
            await service.start(new AbortController().signal, 200, 0x40, 0x08, 0x08, 6.3);
            // assert
            expect(uTracerService.setHeaterVoltage).toHaveBeenCalledWith(0, 0);
            expect(errors.length).toBe(1);
            expect(errors[0].message).toBe('Failed to start uTracer reading');
            expect(service.state).toBe('idle');
        });

        it('keeps the error state when heater shutdown fails after a start error', async () => {
            // arrange
            uTracerService.ping.and.resolveTo({ ...baseAdcData, positivePowerSupplyVoltage: 20 });
            uTracerService.setHeaterVoltage.and.callFake((_positivePowerSupplyVoltage: number, voltage: number) => {
                if (voltage === 0)
                    return Promise.reject(new Error('off failed'));
                return Promise.resolve();
            });
            uTracerService.start.and.rejectWith(new Error('start failed'));
            spyOn(globalThis, 'setTimeout').and.callFake(((handler: TimerHandler) => {
                if (typeof handler === 'function')
                    handler();
                return 0;
            }) as typeof setTimeout);
            spyOn(console, 'error');
            const errors: Error[] = [];
            service.error$.subscribe(error => errors.push(error));
            // act
            await service.start(new AbortController().signal, 200, 0x40, 0x08, 0x08, 6.3);
            // assert
            expect(console.error).toHaveBeenCalled();
            expect(errors.length).toBe(1);
            expect(errors[0].message).toBe('Failed to start uTracer reading');
            expect(service.state).toBe('error');
            expect(uTracerService.setHeaterVoltage).toHaveBeenCalledWith(0, 0);
        });
    });

    describe('stop coverage', () => {

        it('reuses a single in-flight stop request', async () => {
            // arrange
            uTracerService.ping.and.resolveTo({ ...baseAdcData, positivePowerSupplyVoltage: 20 });
            uTracerService.start.and.resolveTo();
            await service.start(new AbortController().signal);
            uTracerService.cancelActiveCommand.calls.reset();
            uTracerService.end.calls.reset();
            let resolveCancel!: () => void;
            uTracerService.cancelActiveCommand.and.returnValue(new Promise<void>(resolve => resolveCancel = resolve));
            // act
            const firstStop = service.stop();
            const secondStop = service.stop();
            resolveCancel();
            await Promise.all([firstStop, secondStop]);
            // assert
            expect(uTracerService.cancelActiveCommand).toHaveBeenCalledTimes(1);
            expect(uTracerService.end).toHaveBeenCalledTimes(1);
            expect(service.state).toBe('idle');
        });

        it('stops during initialization and aborts pending work', async () => {
            // arrange
            let resolveStart!: () => void;
            uTracerService.start.and.returnValue(new Promise<void>(resolve => resolveStart = resolve));
            const errors: Error[] = [];
            service.error$.subscribe(error => errors.push(error));
            // act
            const initPromise = service.initialize(new AbortController().signal);
            await service.stop();
            resolveStart();
            await initPromise;
            // assert
            expect(uTracerService.cancelActiveCommand).toHaveBeenCalled();
            expect(uTracerService.end).toHaveBeenCalled();
            expect(errors.length).toBe(1);
            expect(errors[0].message).toBe('uTracer reader initialization aborted');
            expect(service.state).toBe('idle');
        });

        it('stops during a read and keeps the reader idle', async () => {
            // arrange
            let resolvePing!: (value: AdcData) => void;
            uTracerService.ping.and.returnValue(new Promise<AdcData>(resolve => resolvePing = resolve));
            const errors: Error[] = [];
            service.error$.subscribe(error => errors.push(error));
            // act
            const readPromise = service.read();
            const stateWhileReading = service.state;
            await service.stop();
            resolvePing({ ...baseAdcData, positivePowerSupplyVoltage: 20 });
            await readPromise;
            // assert
            expect(stateWhileReading).toBe('reading');
            expect(uTracerService.cancelActiveCommand).toHaveBeenCalled();
            expect(errors.length).toBe(0);
            expect(service.state).toBe('idle');
        });

        it('ignores read while initialization is still in progress', async () => {
            // arrange
            uTracerService.ping.and.resolveTo({ ...baseAdcData, positivePowerSupplyVoltage: 20 });
            let resolveStart!: () => void;
            uTracerService.start.and.returnValue(new Promise<void>(resolve => resolveStart = resolve));
            // act
            const initPromise = service.initialize(new AbortController().signal);
            await service.read();
            resolveStart();
            await initPromise;
            // assert
            expect(uTracerService.ping).toHaveBeenCalledTimes(1);
            expect(service.state).toBe('idle');
        });

        it('reuses an in-flight heater shutdown during concurrent stop and start abort', async () => {
            // arrange
            const controller = new AbortController();
            uTracerService.ping.and.resolveTo({ ...baseAdcData, positivePowerSupplyVoltage: 20 });
            let resolveRamp!: () => void;
            const rampPromise = new Promise<void>(resolve => resolveRamp = resolve);
            let resolveOff!: () => void;
            const offPromise = new Promise<void>(resolve => resolveOff = resolve);
            let offCalls = 0;
            uTracerService.setHeaterVoltage.and.callFake((_positivePowerSupplyVoltage: number, voltage: number) => {
                if (voltage === 0) {
                    offCalls++;
                    return offPromise;
                }
                return rampPromise;
            });
            uTracerService.end.and.resolveTo();
            // act
            const startPromise = service.start(controller.signal, 0, 0x40, 0x08, 0x08, 6.3);
            for (let i = 0; i < 6; i++)
                await Promise.resolve();
            controller.abort();
            resolveRamp();
            for (let i = 0; i < 6; i++)
                await Promise.resolve();
            const stopPromise = service.stop();
            for (let i = 0; i < 6; i++)
                await Promise.resolve();
            resolveOff();
            await Promise.all([startPromise, stopPromise]);
            // assert
            expect(offCalls).toBe(1);
            expect(uTracerService.setHeaterVoltage).toHaveBeenCalledWith(0, 0);
            expect(service.state).toBe('idle');
        });
    });
});
