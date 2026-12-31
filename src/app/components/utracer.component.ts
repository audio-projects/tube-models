import {
    AdcData,
    Averaging,
    Compliance,
    CurrentGain,
    UTracerService
} from '../services/utracer.service';
import { Chart, ChartConfiguration, registerables } from 'chart.js';
import { CommonModule } from '@angular/common';
import {
    ChangeDetectorRef,
    Component,
    EventEmitter,
    HostListener,
    inject,
    Input,
    OnDestroy,
    Output
} from '@angular/core';
import { ElementRef, ViewChild } from '@angular/core';
import { File as TubeFile, Point, Series } from '../files';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { fileAnalysis } from '../services/file-parser-service';
import { ToastService } from '../services/toast.service';
import { TubeInformation } from './tube-information';
import { UTracerDebugComponent } from './utracer-debug.component';
import { UTracerReaderService } from '../services/utracer-reader.service';
import { UTracerSetupComponent } from './utracer-setup.component';

Chart.register(...registerables);

interface MeasurementConfig {
    type: string;
    label: string;
    category: 'triode' | 'pentode' | 'special';
    measuredCurrents: {
        ia: boolean;
        is: boolean;
    };
    sweptParam: {
        name: string[];
        symbol: string;
        description: string;
        logarithmic: boolean;
    };
    seriesParam: {
        name: string[];
        symbol: string;
        description: string;
    };
    constantParams: {
        name: string;
        symbol: string;
        description: string;
        defaultValue?: number;
        quickValues?: number[];
    }[];
}

@Component({
    selector: 'app-utracer',
    templateUrl: './utracer.component.html',
    styleUrl: './utracer.component.scss',
    imports: [CommonModule, FormsModule, UTracerDebugComponent, UTracerSetupComponent],
    providers: [UTracerReaderService]
})
export class UTracerComponent implements OnDestroy {

    @Output() fileImported = new EventEmitter<TubeFile>();
    @Output() closed = new EventEmitter<void>();
    @Input() tube: TubeInformation | null = null;
    @ViewChild('chartCanvas') chartCanvas!: ElementRef<HTMLCanvasElement>;

    chart: Chart | null = null;
    file: TubeFile | null = null;

    private uTracerService = inject(UTracerService);
    private uTracerReaderService = inject(UTracerReaderService);
    private toastService = inject(ToastService);
    private cdr = inject(ChangeDetectorRef);

    showSetupModal = false;

    // measurement process state
    heatingProgress = 0;
    abortController: AbortController | null = null;

    // measurement configuration
    selectedMeasurementType = '';
    currentConfig: MeasurementConfig | null = null;

    // form values
    sweptMin = 0;
    sweptMax = 300;
    sweptSteps = 20;
    sweptLogarithmic = false;
    discreteValues = '0, -2, -4, -6, -8, -10';
    discreteValuesArray: number[] = [];
    constantValues: Record<string, number> = {};

    // additional measurement settings
    compliance: Compliance = 200;
    averaging: Averaging = 0x40;
    plateCurrentGain: CurrentGain = 0x08;
    screenCurrentGain: CurrentGain = 0x08;

    // runtime data
    heaterVoltage = 0;
    adcData: AdcData | null = null;

    // dropdown options
    complianceOptions = [
        { label: '200mA', value: 200 },
        { label: '175mA', value: 175 },
        { label: '150mA', value: 150 },
        { label: '125mA', value: 125 },
        { label: '100mA', value: 100 },
        { label: '75mA', value: 75 },
        { label: '50mA', value: 50 },
        { label: '25mA', value: 25 },
        { label: 'Off', value: 0 }
    ];

    averageOptions = [
        { label: 'None', value: 0 },
        { label: '2X', value: 2 },
        { label: '4X', value: 4 },
        { label: '8X', value: 8 },
        { label: '16X', value: 16 },
        { label: '32X', value: 32 },
        { label: 'Automatic', value: 0x40 }
    ];

    currentGainOptions = [
        { label: '0-200mA', value: 0x07 },
        { label: '0-100mA', value: 0x06 },
        { label: '0-50mA', value: 0x05 },
        { label: '0-20mA', value: 0x04 },
        { label: '0-10mA', value: 0x03 },
        { label: '0-5mA', value: 0x02 },
        { label: '0-2mA', value: 0x01 },
        { label: '0-1mA', value: 0x00 },
        { label: 'Automatic', value: 0x08 },
    ];

    constructor() {
        // listen to errors
        this.uTracerReaderService.error$
            .pipe(takeUntilDestroyed())
            .subscribe(error => {
                // log error
                console.error('uTracer Reader Error:', error);
                // show user message
                this.toastService.error(error.message || 'An unknown error occurred in the uTracer Reader Service');
            });
        // listen to heater status updates
        this.uTracerReaderService.heater$
            .pipe(takeUntilDestroyed())
            .subscribe(status => {
                // heater voltage and progress
                this.heaterVoltage = status.voltage;
                this.heatingProgress = status.percentage;
                this.cdr.markForCheck();
            });
        // listen to adc data updates
        this.uTracerReaderService.adcData$
            .pipe(takeUntilDestroyed())
            .subscribe(adcData => {
                this.adcData = adcData;
                this.cdr.markForCheck();
            });
    }

    ngOnDestroy(): void {
        // abort active measurement
        this.abortOperation();
        // shut down heater and reader
        void this.shutdownReader();
        // destroy chart
        if (this.chart) {
            // destroy
            this.chart.destroy();
            // reset variable
            this.chart = null;
        }
    }

    @HostListener('window:pagehide')
    onPageHide(): void {
        // abort active measurement
        this.abortOperation();
        // shut down heater and reader
        void this.shutdownReader();
    }

    @HostListener('window:beforeunload')
    onBeforeUnload(): void {
        // abort active measurement
        this.abortOperation();
        // shut down heater and reader
        void this.shutdownReader();
    }

    get state() {
        return this.uTracerReaderService.state;
    }

    // measurement type configurations
    private measurementConfigs: Record<string, MeasurementConfig> = {
        'IP_VA_VG_VH': {
            type: 'IP_VA_VG_VH',
            label: 'Ia(Va, Vg) - Plate current vs Plate/Grid voltage (*)',
            category: 'triode',
            measuredCurrents: { ia: true, is: false },
            sweptParam: { name: ['ep'], symbol: 'Va', description: 'Plate Voltage', logarithmic: true },
            seriesParam: { name: ['eg'], symbol: 'Vg', description: 'Grid Voltage' },
            constantParams: [
            ]
        },
        'IP_VG_VA_VH': {
            type: 'IP_VG_VA_VH',
            label: 'Ia(Vg, Va) - Plate current vs Grid/Plate voltage',
            category: 'triode',
            measuredCurrents: { ia: true, is: false },
            sweptParam: { name: ['eg'], symbol: 'Vg', description: 'Grid Voltage', logarithmic: false },
            seriesParam: { name: ['ep'], symbol: 'Va', description: 'Plate Voltage' },
            constantParams: [
            ]
        },
        'IPIS_VA_VG_VS_VH': {
            type: 'IPIS_VA_VG_VS_VH',
            label: 'Ia(Va, Vg), Is(Va, Vg) - Plate/Screen current vs Plate/Grid voltage (*)',
            category: 'pentode',
            measuredCurrents: { ia: true, is: true },
            sweptParam: { name: ['ep'], symbol: 'Va', description: 'Plate Voltage', logarithmic: true },
            seriesParam: { name: ['eg'], symbol: 'Vg', description: 'Grid Voltage' },
            constantParams: [
                { name: 'es', symbol: 'Vs', description: 'Screen Grid Voltage', defaultValue: 100 }
            ]
        },
        'IPIS_VG_VA_VS_VH': {
            type: 'IPIS_VG_VA_VS_VH',
            label: 'Ia(Vg, Va), Is(Vg, Va) - Plate/Screen current vs Grid/Plate voltage',
            category: 'pentode',
            measuredCurrents: { ia: true, is: true },
            sweptParam: { name: ['eg'], symbol: 'Vg', description: 'Grid Voltage', logarithmic: false },
            seriesParam: { name: ['ep'], symbol: 'Va', description: 'Plate Voltage' },
            constantParams: [
                { name: 'es', symbol: 'Vs', description: 'Screen Grid Voltage', defaultValue: 100 }
            ]
        },
        'IPIS_VS_VG_VA_VH': {
            type: 'IPIS_VS_VG_VA_VH',
            label: 'Ia(Vs, Vg), Is(Vs, Vg) - Plate/Screen current vs Screen/Grid voltage',
            category: 'pentode',
            measuredCurrents: { ia: true, is: true },
            sweptParam: { name: ['es'], symbol: 'Vs', description: 'Screen Grid Voltage', logarithmic: true },
            seriesParam: { name: ['eg'], symbol: 'Vg', description: 'Grid Voltage' },
            constantParams: [
                { name: 'ep', symbol: 'Va', description: 'Plate Voltage', defaultValue: 200 }
            ]
        },
        'IPIS_VG_VS_VA_VH': {
            type: 'IPIS_VG_VS_VA_VH',
            label: 'Ia(Vg, Vs), Is(Vg, Vs) - Plate/Screen current vs Grid/Screen voltage',
            category: 'pentode',
            measuredCurrents: { ia: true, is: true },
            sweptParam: { name: ['eg'], symbol: 'Vg', description: 'Grid Voltage', logarithmic: false },
            seriesParam: { name: ['es'], symbol: 'Vs', description: 'Screen Grid Voltage' },
            constantParams: [
                { name: 'ep', symbol: 'Va', description: 'Plate Voltage', defaultValue: 200 }
            ]
        },
        'IPIS_VA_VS_VG_VH': {
            type: 'IPIS_VA_VS_VG_VH',
            label: 'Ia(Va, Vs), Is(Va, Vs) - Plate/Screen current vs Plate/Screen voltage',
            category: 'pentode',
            measuredCurrents: { ia: true, is: true },
            sweptParam: { name: ['ep'], symbol: 'Va', description: 'Plate Voltage', logarithmic: true },
            seriesParam: { name: ['es'], symbol: 'Vs', description: 'Screen Grid Voltage' },
            constantParams: [
                { name: 'eg', symbol: 'Vg', description: 'Grid Voltage', defaultValue: -2 }
            ]
        },
        'IPIS_VG_VAVS_VH': {
            type: 'IPIS_VG_VAVS_VH',
            label: 'Ia(Vg, Va=Vs), Is(Vg, Va=Vs) - Plate/Screen tied together (Grid sweep)',
            category: 'special',
            measuredCurrents: { ia: true, is: true },
            sweptParam: { name: ['eg'], symbol: 'Vg', description: 'Grid Voltage', logarithmic: false },
            seriesParam: { name: ['ep', 'es'], symbol: 'Va=Vs', description: 'Plate/Screen Voltage (tied)' },
            constantParams: [
            ]
        },
        'IPIS_VAVS_VG_VH': {
            type: 'IPIS_VAVS_VG_VH',
            label: 'Ia(Va=Vs, Vg), Is(Va=Vs, Vg) - Plate/Screen tied together (Voltage sweep) (*)',
            category: 'special',
            measuredCurrents: { ia: true, is: true },
            sweptParam: { name: ['ep', 'es'], symbol: 'Va=Vs', description: 'Plate/Screen Voltage (tied)', logarithmic: true },
            seriesParam: { name: ['eg'], symbol: 'Vg', description: 'Grid Voltage' },
            constantParams: [
            ]
        }
    };

    get availableMeasurements() {
        // filter measurements based on tube type
        return Object.values(this.measurementConfigs)
            // filter triode vs pentode/tetrode
            .filter(config => this.tube?.type === 'Triode' ? config.category === 'triode' : config.category === 'pentode' || config.category === 'special');
    }

    get triodeMeasurements() {
        return this.availableMeasurements.filter(m => m.category === 'triode');
    }

    get pentodeMeasurements() {
        return this.availableMeasurements.filter(m => m.category === 'pentode');
    }

    get specialMeasurements() {
        return this.availableMeasurements.filter(m => m.category === 'special');
    }

    onMeasurementTypeChange() {
        // select config
        this.currentConfig = this.measurementConfigs[this.selectedMeasurementType] || null;
        if (this.currentConfig) {
            // initialize constant values
            this.constantValues = {
                eh: this.calculateInitialHeaterVoltage()
            };
            // default values for other constant params
            this.currentConfig.constantParams
                .forEach(param => this.constantValues[param.name] = param.defaultValue ?? 0);
            // update discrete values
            this.updateDiscreteValuesArray();
            // set default ranges based on swept parameter
            this.setDefaultRanges();
        }
    }

    private calculateInitialHeaterVoltage(): number {
        // default
        if (!this.tube)
            return 0;
        // use previously calculated (or user defined) heater voltage
        if (this.constantValues['eh'])
            return this.constantValues['eh'];
        // values from tube data
        const minHeater = this.tube.minimumHeaterVoltage;
        const maxHeater = this.tube.maximumHeaterVoltage;
        // average if both defined
        if (minHeater && maxHeater)
            return (minHeater + maxHeater) / 2;
        // min
        if (minHeater)
            return minHeater;
        // max
        if (maxHeater)
            return maxHeater;
        // fallback
        return 0;
    }

    setDefaultRanges() {
        // validate config is set
        if (!this.currentConfig)
            return;
        // x axis parameter
        const symbol = this.currentConfig.sweptParam.symbol;
        // set defaults based on parameter type
        if (symbol.includes('Va') && symbol.includes('Vs')) {
            this.sweptMin = 2;
            this.sweptMax = Math.min(this.getMaxVoltageForParameter('Va'), this.getMaxVoltageForParameter('Vs'));
            this.sweptSteps = 50;
        }
        else if (symbol.includes('Va')) {
            this.sweptMin = 2;
            this.sweptMax = this.getMaxVoltageForParameter('Va');
            this.sweptSteps = 50;
        }
        else if (symbol.includes('Vs')) {
            this.sweptMin = 2;
            this.sweptMax = this.getMaxVoltageForParameter('Vs');
            this.sweptSteps = 50;
        }
        else if (symbol.includes('Vg')) {
            this.sweptMin = -10;
            this.sweptMax = 0;
            this.sweptSteps = 20;
        }
        // defaults to non-logarithmic
        this.sweptLogarithmic = this.currentConfig.sweptParam.logarithmic ? this.sweptLogarithmic : false;
        // series parameter
        const series = this.currentConfig.seriesParam.symbol;
        // set default values for series parameter
        if (series.includes('Va') && series.includes('Vs')) {
            // max
            const max = Math.min(this.getMaxVoltageForParameter('Va'), this.getMaxVoltageForParameter('Vs'));
            // discrete values
            this.discreteValues = this.generateDiscreteValues(Math.round(max / 2), max, 6);
        }
        else if (series.includes('Va')) {
            // max
            const max = this.getMaxVoltageForParameter('Va');
            // discrete values
            this.discreteValues = this.generateDiscreteValues(Math.round(max / 2), max, 6);
        }
        else if (series.includes('Vs')) {
            // max
            const max = this.getMaxVoltageForParameter('Vs');
            // discrete values
            this.discreteValues = this.generateDiscreteValues(Math.round(max / 2), max, 6);
        }
        else if (series.includes('Vg')) {
            // discrete values
            this.discreteValues = '0, -2, -4, -6, -8, -10';
        }
        // process values
        this.updateDiscreteValuesArray();
    }

    private getMaxVoltageForParameter(param: 'Va' | 'Vs'): number {
        // plate
        if (param === 'Va') {
            // max plate voltage
            return Math.min(this.tube?.maximumPlateVoltage ?? this.uTracerService.maximumHighVoltage, this.uTracerService.maximumHighVoltage);
        }
        // for screen voltage, use max grid 2 voltage
        return Math.min(this.tube?.maximumGrid2Voltage ?? this.uTracerService.maximumHighVoltage, this.uTracerService.maximumHighVoltage);
    }

    private generateDiscreteValues(min: number, max: number, count: number): string {
        // step
        const step = (max - min) / (count - 1);
        // values in series
        const values: number[] = [];
        // generate values
        for (let i = 0; i < count; i++)
            values.push(Math.round(min + step * i));
        // join
        return values.join(', ');
    }

    updateDiscreteValuesArray() {
        // use int numbers
        this.discreteValuesArray = this.discreteValues
            .split(',')
            .map(v => parseFloat(v.trim()))
            .filter(v => !isNaN(v));
    }

    onDiscreteValuesChange() {
        this.updateDiscreteValuesArray();
    }

    async startMeasurement(): Promise<void> {
        // validate that measurement type is selected and correct state
        if (!this.currentConfig || this.uTracerReaderService.state !== 'idle')
            return;

        // create abort controller
        this.abortController = new AbortController();
        // signal
        const signal = this.abortController.signal;
        try {
            // heater value
            const eh = this.constantValues['eh'] || 0;
            // start heating tube with selected measurement settings
            await this.uTracerReaderService.start(signal, this.compliance, this.averaging, this.plateCurrentGain, this.screenCurrentGain, eh);
            // check abort signal
            if (signal.aborted) {
                // show message
                this.toastService.info('Measurement cancelled by user');
            }
        }
        finally {
            try {
                // wait for cleanup unless the reader reached ready state
                if (signal.aborted || !this.isReaderReady())
                    await this.shutdownReader();
            }
            catch (error) {
                // show unexpected stop failure
                this.toastService.warning(typeof error === 'string' ? error : 'Stopped');
            }
            finally {
                // reset abort controller
                this.abortController = null;
                this.cdr.markForCheck();
            }
        }
    }

    private createMeasurementPoint(seriesValue: number, sweptValue: number): {eh: number, ep: number, es: number, eg: number} {
        // point object
        const point: Record<string, number> = { eh: this.constantValues['eh'] || 0, ep: 0, es: 0, eg: 0 };
        // loop constants
        for (const param of this.currentConfig?.constantParams || [])
            point[param.name] = this.constantValues[param.name] || 0;
        // set series value
        for (const name of this.currentConfig?.seriesParam.name || [])
            point[name] = seriesValue;
        // set swept value
        for (const name of this.currentConfig?.sweptParam.name || [])
            point[name] = sweptValue;
        // check we are measuring a triode
        if (this.currentConfig?.category === 'triode') {
            // disable screen voltage
            point['es'] = 0;
        }
        // return typed point
        return point as {eh: number, ep: number, es: number, eg: number};
    }

    private validateSweep(): string | null {
        // require finite bounds and whole positive step count
        if (!Number.isFinite(this.sweptMin) || !Number.isFinite(this.sweptMax) || !Number.isInteger(this.sweptSteps) || this.sweptSteps <= 0)
            return 'Sweep steps must be a whole number of at least 1';
        // require ordered bounds
        if (this.sweptMax < this.sweptMin)
            return 'Sweep maximum must be greater than or equal to minimum';
        // require positive logarithmic maximum
        if (this.sweptLogarithmic && this.sweptMax <= 0)
            return 'Logarithmic sweep maximum must be greater than 0';
        return null;
    }

    private generateSweepValues(): number[] {
        // setpoint list
        const values: number[] = [];
        // logarithmic bounds
        const logMin = Math.log10(Math.max(this.sweptMin, 0.1));
        const logMax = Math.log10(this.sweptMax);
        // iterate sweep steps inclusively
        for (let step = 0; step <= this.sweptSteps; step++) {
            // include exact minimum
            if (step === 0) {
                // first setpoint
                values.push(this.sweptMin);
            }
            // include exact maximum
            else if (step === this.sweptSteps) {
                // last setpoint
                values.push(this.sweptMax);
            }
            // logarithmic setpoint
            else if (this.sweptLogarithmic) {
                // ratio of step
                const ratio = step / this.sweptSteps;
                // interpolate logarithmic exponent
                values.push(Math.pow(10, logMin + (logMax - logMin) * ratio));
            }
            // linear setpoint
            else {
                // ratio of step
                const ratio = step / this.sweptSteps;
                // interpolate linear value
                values.push(this.sweptMin + (this.sweptMax - this.sweptMin) * ratio);
            }
        }
        return values;
    }

    async measureData() {
        // validate sweep settings
        const sweepError = this.validateSweep();
        if (sweepError) {
            // show validation error
            this.toastService.error(sweepError);
            // exit
            return;
        }
        // check reader state and adc data
        if (this.uTracerReaderService.state !== 'ready' || !this.adcData)
            return;
        try {
            // create abort controller
            this.abortController = new AbortController();
            // signal
            const signal = this.abortController.signal;
            try {
                // start aggregation
                this.initFile();
                this.initChart();
                // compute sweep setpoints before measuring
                const sweepValues = this.generateSweepValues();
                // loop series
                for (const seriesValue of this.discreteValuesArray) {
                    // start new series
                    const series: Series = { points: [] as Point[] };
                    // set series values
                    for (const name of this.currentConfig?.seriesParam.name || [])
                        (series as unknown as Record<string, unknown>)[name] = seriesValue;
                    // add to file
                    this.file?.series.push(series);
                    // add dataset to chart
                    this.addSeriesToChart(series, this.file?.series.length ? this.file.series.length - 1 : 0);
                    // adc data for series
                    let adcData: AdcData | null = this.adcData;
                    // loop swept setpoints
                    for (const sweptValue of sweepValues) {
                        // fail when previous reading failed
                        if (!adcData)
                            throw new Error('Measurement failed');
                        // create measurement point
                        const point = this.createMeasurementPoint(seriesValue, sweptValue);
                        // measure currents at point
                        adcData = await this.uTracerReaderService.measure(adcData.positivePowerSupplyVoltage, this.averaging, point.ep, point.es, point.eg, point.eh);
                        // check abort signal
                        signal.throwIfAborted();
                        // fail on missing measurement
                        if (!adcData)
                            throw new Error('Measurement failed');
                        // create point with results
                        const resultPoint: Point = {
                            // initial values
                            ...point,
                            // measured voltages
                            ep: adcData.plateVoltage,
                            es: this.currentConfig?.category === 'triode' ? 0 : adcData.screenVoltage,
                            // measured calibrated currents
                            ip: adcData.plateCurrent,
                            is: this.currentConfig?.category === 'triode' ? 0 : adcData.screenCurrent,
                        };
                        // add to series
                        series.points.push(resultPoint);
                        // update chart
                        this.addPointToChart(resultPoint, this.file?.series.length ? this.file.series.length - 1 : 0);
                    }
                }
                // completion handling
                if (this.file) {
                    // analyze generated file before emitting
                    fileAnalysis(this.file);
                    // preserve configured type when parser cannot classify partial sweep
                    if (this.file.measurementType === 'UNKNOWN' && this.currentConfig) {
                        // restore configured measurement type
                        this.file.measurementType = this.currentConfig.type;
                        // restore configured label
                        this.file.measurementTypeLabel = this.currentConfig.label;
                    }
                    // fill missing file-level constants from configured values
                    const fileRecord = this.file as unknown as Record<string, unknown>;
                    // loop constant parameters
                    for (const param of this.currentConfig?.constantParams || []) {
                        // set missing constant
                        if (fileRecord[param.name] === undefined && this.constantValues[param.name] !== undefined)
                            fileRecord[param.name] = this.constantValues[param.name];
                    }
                    // fill missing heater voltage
                    if (this.file.eh === undefined && this.constantValues['eh'] !== undefined)
                        this.file.eh = this.constantValues['eh'];
                    // show success
                    this.toastService.success('Measurement complete!');
                    // emit analyzed file
                    this.fileImported.emit(this.file);
                }
            }
            catch (error) {
                // destroy graph
                if (this.chart) {
                    // destroy
                    this.chart.destroy();
                    // reset variable
                    this.chart = null;
                }
                // check operation was aborted
                if (signal.aborted) {
                    // show message
                    this.toastService.info('Measurement cancelled by user');
                    // exit
                    return;
                }
                // show message
                this.toastService.error(typeof error === 'string' ? error : 'Measurement failed');
            }
            finally {
                // shut down heater and end measurement sequence
                await this.shutdownReader();
            }
        }
        catch (error) {
            // show unexpected stop failure
            this.toastService.warning(typeof error === 'string' ? error : 'Stopped');
        }
        finally {
            // clear abort controller
            this.abortController = null;
            this.cdr.markForCheck();
        }
    }

    abortMeasurement() {
        // check we can abort measurement
        if (this.abortController != null) {
            // indicate stop
            this.abortOperation();
            // cancel active serial command and shut down heater
            void this.shutdownReader();
        }
    }

    private abortOperation(): void {
        // check we can abort measurement
        if (this.abortController != null) {
            // indicate stop
            this.abortController.abort('Cancelled by user');
        }
    }

    private isReaderReady(): boolean {
        // check reader reached ready state
        return this.uTracerReaderService.state === 'ready';
    }

    private shutdownReader(): Promise<void> {
        // stop reader and turn off heater
        return this.uTracerReaderService.stop();
    }

    isFormValid(): boolean {
        // heater voltage
        if (!this.constantValues['eh'] || this.constantValues['eh'] <= 0)
            return false;
        // sweep settings must be valid
        if (this.validateSweep() !== null)
            return false;
        // config must be set
        return !!this.currentConfig;
    }

    close() {
        // check current state, this is only called if ready
        if (this.state !== 'idle')
            return;

        // emit event
        this.closed.emit();
    }

    async cancel(): Promise<void> {
        // check current state, this is only called if ready
        if (this.state !== 'ready')
            return;

        try {
            // shutdown heater
            await this.uTracerReaderService.stop();
        }
        catch (error) {
            // ignore errors, only log in console
            console.error('Failed to shut down heater: ', error);
            // show user message
            this.toastService.error('Failed to shut down heater after cancel');
        }
        finally {
            // nothing is running at the moment, just reset state
            this.abortController = null;
            this.cdr.markForCheck();
        }
    }

    showSetup() {
        this.showSetupModal = true;
    }

    closeSetup() {
        this.showSetupModal = false;
    }

    private initFile() {
        // check config
        if (!this.currentConfig)
            return;

        // init file
        this.file = {
            name: `Measurement ${new Date().toLocaleTimeString()}`,
            measurementType: this.currentConfig.type,
            measurementTypeLabel: this.currentConfig.label,
            series: [],
            egOffset: 0
        };
    }

    private initChart() {
        // checks
        if (!this.chartCanvas || !this.currentConfig)
            return;
        // destroy existing chart
        if (this.chart) {
            // destroy
            this.chart.destroy();
            // reset variable
            this.chart = null;
        }
        // chart config
        const config: ChartConfiguration = {
            type: 'scatter',
            data: { datasets: [] },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                animation: false,
                plugins: {
                    title: {
                        display: true,
                        text: this.currentConfig.label
                    },
                    legend: {
                        display: true,
                        position: 'top'
                    }
                },
                scales: {
                    x: {
                        type: this.sweptLogarithmic ? 'logarithmic' : 'linear',
                        position: 'bottom',
                        title: {
                            display: true,
                            text: `${this.currentConfig.sweptParam.symbol} (${this.currentConfig.sweptParam.description})`
                        }
                    },
                    y: {
                        type: 'linear',
                        position: 'left',
                        title: {
                            display: true,
                            text: 'Current (mA)'
                        }
                    }
                }
            }
        };
        // create chart
        this.chart = new Chart(this.chartCanvas.nativeElement, config);
    }

    private addSeriesToChart(series: Series, index: number) {
        // check chart and config
        if (!this.chart || !this.currentConfig)
            return;

        // colors
        const colors = ['#FF6384', '#36A2EB', '#FFCE56', '#4BC0C0', '#9966FF', '#FF9F40', '#FF6384', '#C9CBCF', '#4BC0C0', '#FF6384'];
        const color = colors[index % colors.length];

        // series label
        let label = 'Series';
        if (series.eg !== undefined)
            label = `Vg=${series.eg}V`;
        if (series.ep !== undefined)
            label = `Va=${series.ep}V`;
        if (series.es !== undefined)
            label = `Vs=${series.es}V`;

        // add Ia dataset
        if (this.currentConfig.measuredCurrents.ia) {
            this.chart.data.datasets.push({
                label: `${label} (Ia)`,
                data: [],
                showLine: true,
                borderColor: color,
                backgroundColor: color,
                pointRadius: 2
            });
        }

        // add Is dataset if needed
        if (this.currentConfig.measuredCurrents.is) {
            this.chart.data.datasets.push({
                label: `${label} (Is)`,
                data: [],
                showLine: true,
                borderDash: [5, 5],
                borderColor: color,
                backgroundColor: color,
                pointRadius: 2
            });
        }

        // update chart
        this.chart.update();
    }

    private addPointToChart(point: Point, seriesIndex: number) {
        // check chart and config
        if (!this.chart || !this.currentConfig)
            return;

        // determine X value (measured)
        let x = 0;
        const sweptName = this.currentConfig.sweptParam.name[0];

        // set x value
        if (sweptName === 'ep')
            x = point.ep;
        if (sweptName === 'eg')
            x = point.eg;
        if (sweptName === 'es' && point.es)
            x = point.es;

        // dataset base index
        const hasIs = this.currentConfig.measuredCurrents.is;
        const baseIndex = hasIs ? seriesIndex * 2 : seriesIndex;

        // add Ia point
        if (this.currentConfig.measuredCurrents.ia) {
            this.chart.data.datasets[baseIndex].data.push({ x, y: point.ip });
        }

        // add Is point
        if (hasIs && point.is !== undefined) {
            this.chart.data.datasets[baseIndex + 1].data.push({ x, y: point.is });
        }

        // update chart
        this.chart.update();
    }
}
