import { inject, Injectable, OnDestroy } from '@angular/core';
import { AdcData, Averaging, Compliance, CurrentGain, UTracerService } from './utracer.service';
import { Subject } from 'rxjs';

interface HeaterStatus {
    voltage: number;
    percentage: number;
}

@Injectable()
export class UTracerReaderService implements OnDestroy {

    private errorSubject = new Subject<Error>();
    error$ = this.errorSubject.asObservable();

    private heaterSubject = new Subject<HeaterStatus>();
    heater$ = this.heaterSubject.asObservable();

    private adcDataSubject = new Subject<AdcData>();
    adcData$ = this.adcDataSubject.asObservable();

    private _state: 'idle' | 'initializing' | 'reading' | 'heating' | 'ready' | 'error' = 'idle';
    private _heaterOn = false;
    private operationController: AbortController | null = null;
    private operationAbortCleanup: (() => void) | null = null;
    private heaterOffPromise: Promise<void> | null = null;
    private stopPromise: Promise<void> | null = null;

    private uTracerService = inject(UTracerService);

    get state() {
        return this._state;
    }

    async initialize(signal: AbortSignal): Promise<void> {
        // check state
        if (this._state !== 'idle')
            return;
        // link abort signal
        const operationSignal = this.beginOperation(signal);
        try {
            // state
            this._state = 'initializing';
            // initial uTracer setup
            await this.uTracerService.start(0, 0x40, 0x08, 0x08);
            // check progress
            operationSignal.throwIfAborted();
            // state
            this._state = 'reading';
            // ping uTracer, read data
            const adcData = await this.uTracerService.ping();
            // emit adc data
            this.emitAdcData(adcData);
            // check progress
            operationSignal.throwIfAborted();
            // state
            this._state = 'idle';
        }
        catch (error) {
            // check user aborted
            if (operationSignal.aborted) {
                // state
                this._state = 'idle';
                // emit error
                this.emitError(new Error('uTracer reader initialization aborted'));
                // exit
                return;
            }
            // state
            this._state = 'error';
            // emit error
            this.emitError(new Error('Failed to initialize uTracer reader', { cause: error instanceof Error ? error : undefined }));
        }
        finally {
            // clear operation controller
            this.endOperation();
        }
    }

    async start(signal: AbortSignal, compliance: Compliance = 0, averaging: Averaging = 0x40, plateGain: CurrentGain = 0x08, screenGain: CurrentGain = 0x08, heaterVoltage = 0): Promise<void> {
        // check state
        if (this._state !== 'idle')
            return;
        // link abort signal
        const operationSignal = this.beginOperation(signal);
        try {
            // state
            this._state = 'reading';
            // ping uTracer, read data
            const adcData = await this.uTracerService.ping();
            // emit adc data
            this.emitAdcData(adcData);
            // check progress
            operationSignal.throwIfAborted();
            // check we need to heat tube
            if (heaterVoltage > 0) {
                // check heater voltage
                if (heaterVoltage > adcData.positivePowerSupplyVoltage) {
                    // state (idle since we have not done anything yet)
                    this._state = 'idle';
                    // emit error
                    this.emitError(new Error(`Heater voltage (${heaterVoltage} V) exceeds power supply voltage (${adcData.positivePowerSupplyVoltage.toFixed(2)} V).`));
                    // exit
                    return;
                }
                // state
                this._state = 'heating';
                // heater value & percentage
                let eh = 0;
                let percentage = 0;
                // update flag
                this._heaterOn = true;
                // emit status
                this.emitHeaterStatus(eh, percentage);
                // use 15 steps in the heating process (10s ramp up + 5s hold)
                for (let it = 1; it <= 15; it++) {
                    // voltage at iteration
                    eh = Math.min((heaterVoltage * it) / 10, heaterVoltage);
                    // send utracer command
                    await this.uTracerService.setHeaterVoltage(adcData.positivePowerSupplyVoltage, eh);
                    // check progress
                    operationSignal.throwIfAborted();
                    // update progress
                    percentage = (it / 15) * 100;
                    // emit status
                    this.emitHeaterStatus(eh, percentage);
                    // wait 1 second between steps
                    await new Promise(resolve => setTimeout(resolve, 1000));
                    // check progress
                    operationSignal.throwIfAborted();
                }
            }
            // initialize uTracer for reading
            await this.uTracerService.start(compliance, averaging, plateGain, screenGain);
            // check progress
            operationSignal.throwIfAborted();
            // update state
            this._state = 'ready';
        }
        catch (error) {
            // emit error if not aborted
            if (!operationSignal.aborted) {
                // emit error
                this.emitError(new Error('Failed to start uTracer reading', { cause: error instanceof Error ? error : undefined }));
            }
            try {
                // shutdown heater if needed
                await this.shutdownHeater();
            }
            catch (ex) {
                // ignore errors, only log in console
                console.error('Failed to shut down heater: ', ex);
            }
            // reset state but keep error when heater remains on
            this._state = this._heaterOn ? 'error' : 'idle';
        }
        finally {
            // clear operation controller
            this.endOperation();
        }
    }

    async measure(positivePowerSupplyVoltage: number, averaging: Averaging = 0x40, plateVoltage: number, screenVoltage: number, gridVoltage: number, heaterVoltage: number): Promise<AdcData | null> {
        // check state
        if (this._state !== 'ready')
            return null;
        // create operation signal
        const operationSignal = this.beginOperation();
        try {
            // state
            this._state = 'reading';
            // perform measurement
            const adcData = await this.uTracerService.measure(positivePowerSupplyVoltage, averaging, plateVoltage, screenVoltage, gridVoltage, heaterVoltage);
            // check progress
            operationSignal.throwIfAborted();
            // emit adc data
            this.emitAdcData(adcData);
            // return adc data
            return adcData;
        }
        catch (error) {
            // emit error if not aborted
            if (!operationSignal.aborted) {
                // emit error
                this.emitError(new Error('Failed to read measurement from uTracer', { cause: error instanceof Error ? error : undefined }));
            }
            // no data
            return null;
        }
        finally {
            // restore ready state unless stopped
            if (this._state === 'reading' && !operationSignal.aborted)
                this._state = 'ready';
            // clear operation controller
            this.endOperation();
        }
    }

    async read(): Promise<void> {
        // check state
        if (this._state !== 'idle' && this._state !== 'ready')
            return;
        // initial state
        const initialState = this._state;
        // create operation signal
        const operationSignal = this.beginOperation();
        try {
            // state
            this._state = 'reading';
            // ping uTracer, read data
            const adcData = await this.uTracerService.ping();
            // check progress
            operationSignal.throwIfAborted();
            // emit adc data
            this.emitAdcData(adcData);
        }
        catch (error) {
            // emit error if not aborted
            if (!operationSignal.aborted) {
                // emit error
                this.emitError(new Error('Failed to read from uTracer', { cause: error instanceof Error ? error : undefined }));
            }
        }
        finally {
            // restore previous state unless stopped
            if (this._state === 'reading' && !operationSignal.aborted)
                this._state = initialState;
            // clear operation controller
            this.endOperation();
        }
    }

    async stop(): Promise<void> {
        // reuse in-flight stop
        if (this.stopPromise)
            return this.stopPromise;
        // nothing to stop
        if (this._state === 'idle' && !this._heaterOn && !this.operationController)
            return;
        // create stop promise
        this.stopPromise = this.performStop();
        try {
            // await stop
            await this.stopPromise;
        }
        finally {
            // clear in-flight promise
            this.stopPromise = null;
        }
    }

    ngOnDestroy(): void {
        // abort in-flight operation
        if (this.operationController)
            this.operationController.abort('Destroyed');
        // run centralized shutdown
        void this.stop();
    }

    private async performStop(): Promise<void> {
        // abort in-flight operation
        if (this.operationController)
            this.operationController.abort('Stopped');
        // prefer centralized bounded shutdown when available
        if (typeof this.uTracerService.shutdown === 'function') {
            // run bounded shutdown
            const stopped = await this.uTracerService.shutdown();
            // check heater-off result
            if (stopped) {
                // clear heater flag
                if (this._heaterOn) {
                    // update flag
                    this._heaterOn = false;
                    // emit status
                    this.emitHeaterStatus(0, 0);
                }
                // update state
                this._state = 'idle';
            }
            else {
                // emit error
                this.emitError(new Error('Failed to stop uTracer'));
                // keep error state when heater remains on
                this._state = this._heaterOn ? 'error' : 'idle';
            }
            // exit stop
            return;
        }
        // cancel active serial command when supported
        if (typeof this.uTracerService.cancelActiveCommand === 'function')
            await this.uTracerService.cancelActiveCommand();
        try {
            // turn heater off if needed
            await this.shutdownHeater();
            // end measurement sequence when connected
            if (this.uTracerService.isConnected())
                await this.uTracerService.end();
            // update state after successful stop
            this._state = 'idle';
        }
        catch (error) {
            // emit error
            this.emitError(new Error('Failed to stop uTracer', { cause: error instanceof Error ? error : undefined }));
            // keep error state when heater remains on
            this._state = this._heaterOn ? 'error' : 'idle';
        }
    }

    private async shutdownHeater(): Promise<void> {
        // skip when heater is off
        if (!this._heaterOn)
            return;
        // reuse in-flight shutdown
        if (this.heaterOffPromise)
            return this.heaterOffPromise;
        // create shutdown promise
        this.heaterOffPromise = (async () => {
            try {
                // shutdown heater
                await this.uTracerService.setHeaterVoltage(0, 0);
                // update flag
                this._heaterOn = false;
                // emit status
                this.emitHeaterStatus(0, 0);
            }
            finally {
                // clear in-flight promise
                this.heaterOffPromise = null;
            }
        })();
        // await shutdown
        return this.heaterOffPromise;
    }

    private beginOperation(signal?: AbortSignal): AbortSignal {
        // create internal controller
        const controller = new AbortController();
        // store controller
        this.operationController = controller;
        // clear previous abort cleanup
        this.operationAbortCleanup = null;
        // forward external aborts when present
        if (signal) {
            // abort handler
            const onAbort = () => {
                // abort internal operation
                controller.abort(signal.reason);
            };
            // sync aborted signal
            if (signal.aborted)
                controller.abort(signal.reason);
            else
                signal.addEventListener('abort', onAbort, { once: true });
            // store cleanup
            this.operationAbortCleanup = () => signal.removeEventListener('abort', onAbort);
        }
        // return internal signal
        return controller.signal;
    }

    private endOperation(): void {
        // remove external listener
        if (this.operationAbortCleanup) {
            // cleanup listener
            this.operationAbortCleanup();
            // reset cleanup
            this.operationAbortCleanup = null;
        }
        // clear controller
        this.operationController = null;
    }

    private emitError(error: Error) {
        this.errorSubject.next(error);
    }

    private emitHeaterStatus(voltage: number, percentage: number) {
        this.heaterSubject.next({ voltage, percentage });
    }

    private emitAdcData(adcData: AdcData) {
        this.adcDataSubject.next(adcData);
    }
}
