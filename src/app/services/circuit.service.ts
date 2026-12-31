import { Injectable, inject } from '@angular/core';
import { TubeInformation } from '../components/tube-information';
import { File } from '../files';
import { ModelService } from './model.service';

export type CircuitModelKey = 'norman-koren-triode' | 'norman-koren-pentode' | 'derk-pentode' | 'derke-pentode';
export type CircuitTopology = 'triode' | 'pentode';

const CIRCUIT_MODEL_TOPOLOGIES: Readonly<Record<CircuitModelKey, CircuitTopology>> = {
    'norman-koren-triode': 'triode',
    'norman-koren-pentode': 'pentode',
    'derk-pentode': 'pentode',
    'derke-pentode': 'pentode',
};

const CIRCUIT_TOPOLOGY_MEASUREMENT_TYPES: Readonly<Record<CircuitTopology, readonly string[]>> = {
    triode: ['IP_VA_VG_VH', 'IPIS_VAVS_VG_VH'],
    pentode: ['IPIS_VA_VG_VS_VH'],
};

interface GridSweep {
    minVg: number;
    maxVg: number;
    vgStep: number;
}

@Injectable({
    providedIn: 'root'
})
export class CircuitService {
    private modelService = inject(ModelService);

    canGenerateCircuit(modelKey: string, file: File | null): boolean {
        // reject missing files
        if (!file)
            return false;
        // resolve the circuit topology only for own model keys
        const topology = Object.hasOwn(CIRCUIT_MODEL_TOPOLOGIES, modelKey) ? CIRCUIT_MODEL_TOPOLOGIES[modelKey as CircuitModelKey] : undefined;
        // reject unsupported model keys
        if (!topology)
            return false;
        // check the measurement type against the model topology
        return this.isMeasurementTypeSupported(topology, file.measurementType);
    }

    generateTriodePlateCharacteristicsCircuit(tube: TubeInformation, file: File, model: {name: string, model: string}, definition: string): string {
        // reject unsupported measurement types for triode circuits
        if (!this.isMeasurementTypeSupported('triode', file.measurementType))
            return this.getMeasurementTypeError(file, 'triode');
        // reject missing or empty triode model data
        if (!model || !model.name?.trim() || !model.model?.trim())
            return '* Error: No triode model parameters available for this tube';
        // reject missing model definitions
        if (!definition?.trim())
            return this.getDataError(file, 'missing model definition');
        // calculate the finite plate voltage sweep limit
        const maxVa = this.getMaxPlateVoltage(file);
        // reject files without usable plate voltage data
        if (maxVa === null)
            return this.getDataError(file, 'no finite positive plate voltage data');
        // calculate the finite grid voltage sweep
        const gridSweep = this.getGridSweep(file);
        // reject files without usable grid voltage constants
        if (!gridSweep)
            return this.getDataError(file, 'missing or non-finite grid voltage constants');
        // format the grid sweep values
        const formattedSweep = this.formatGridSweep(gridSweep);
        // build the circuit
        const lines: string[] = [];
        // add circuit heading
        lines.push('* Plate Characteristics');
        // separate sections
        lines.push('');
        // add model definition
        lines.push(definition);
        // separate model sections
        lines.push('');
        // add tube model
        lines.push(model.model);
        // separate model from circuit
        lines.push('');
        // add grid bias network
        lines.push('V1 1 0 0');
        lines.push('R1 1 G 10       ; Grid coupling resistor');
        lines.push('R2 G 0 1Meg     ; Grid leak resistor');
        // add cathode sense resistor
        lines.push('R3 K 0 0.01     ; Cathode sense resistor');
        // add plate supply network
        lines.push('V2 2 0 0');
        lines.push('R4 2 P 1        ; Plate series resistor');
        // connect the triode subcircuit
        lines.push(`X1 P G K ${model.name}`);
        // separate circuit from analysis
        lines.push('');
        // add plate and grid sweep
        lines.push(`.dc V2 0 ${maxVa} 1 V1 ${formattedSweep.min} ${formattedSweep.max} ${formattedSweep.step}`);
        lines.push('.save v(2) v(P) i(R4)');
        // separate analysis from control block
        lines.push('');
        // add interactive control block
        lines.push('.control');
        lines.push('    run');
        lines.push('    gnuplot dc v(2)-v(P)');
        lines.push('.endc');
        lines.push('.end');
        // return result
        return lines.join('\n');
    }

    generatePentodePlateCharacteristicsCircuit(tube: TubeInformation, file: File, model: {name: string, model: string}, definition: string): string {
        // reject unsupported measurement types for pentode circuits
        if (!this.isMeasurementTypeSupported('pentode', file.measurementType))
            return this.getMeasurementTypeError(file, 'pentode');
        // reject missing or empty pentode model data
        if (!model || !model.name?.trim() || !model.model?.trim())
            return '* Error: No pentode model parameters available for this tube';
        // reject missing model definitions
        if (!definition?.trim())
            return this.getDataError(file, 'missing model definition');
        // calculate the finite plate voltage sweep limit
        const maxVa = this.getMaxPlateVoltage(file);
        // reject files without usable plate voltage data
        if (maxVa === null)
            return this.getDataError(file, 'no finite positive plate voltage data');
        // calculate the finite grid voltage sweep
        const gridSweep = this.getGridSweep(file);
        // reject files without usable grid voltage constants
        if (!gridSweep)
            return this.getDataError(file, 'missing or non-finite grid voltage constants');
        // read the finite screen voltage constant
        const screenVoltage = this.getScreenVoltage(file);
        // reject files without usable screen voltage data
        if (screenVoltage === null)
            return this.getDataError(file, 'missing or non-finite screen voltage');
        // format the grid sweep values
        const formattedSweep = this.formatGridSweep(gridSweep);
        // build the circuit
        const lines: string[] = [];
        // add circuit heading
        lines.push('* Plate Characteristics');
        // separate sections
        lines.push('');
        // add model definition
        lines.push(definition);
        // separate model sections
        lines.push('');
        // add tube model
        lines.push(model.model);
        // separate model from circuit
        lines.push('');
        // add grid bias network
        lines.push('V1 1 0 0');
        lines.push('R1 1 G 10       ; Grid coupling resistor');
        lines.push('R2 G 0 1Meg     ; Grid leak resistor');
        // add cathode sense resistor
        lines.push('R3 K 0 0.01     ; Cathode sense resistor');
        // add plate supply network
        lines.push('V2 2 0 0');
        lines.push('R4 2 P 1        ; Plate series resistor');
        // add screen supply network
        lines.push(`V3 3 0 ${screenVoltage.toFixed(0)}`);
        lines.push('R5 3 S 1        ; Screen series resistor');
        // connect the pentode subcircuit
        lines.push(`X1 P G K S ${model.name}`);
        // separate circuit from analysis
        lines.push('');
        // add plate and grid sweep
        lines.push(`.dc V2 0 ${maxVa} 1 V1 ${formattedSweep.min} ${formattedSweep.max} ${formattedSweep.step}`);
        lines.push('.save v(2) v(3) v(P) v(S) i(R4) i(R5)');
        // separate analysis from control block
        lines.push('');
        // add interactive control block
        lines.push('.control');
        lines.push('    run');
        lines.push('    gnuplot dc v(2)-v(P) v(3)-v(S)');
        lines.push('.endc');
        lines.push('.end');
        // return result
        return lines.join('\n');
    }

    private isMeasurementTypeSupported(topology: CircuitTopology, measurementType: string): boolean {
        // check the measurement type against the topology list
        return CIRCUIT_TOPOLOGY_MEASUREMENT_TYPES[topology].includes(measurementType);
    }

    private getMeasurementTypeError(file: File, topology: CircuitTopology): string {
        // list the measurement types supported by the topology
        const expected = CIRCUIT_TOPOLOGY_MEASUREMENT_TYPES[topology].join(' or ');
        // return a diagnostic formatted as SPICE comments
        return `* Error: File "${file.name}" is not a supported plate characteristics measurement\n` +
            `* Expected measurement type: ${expected}\n` +
            `* Actual measurement type: ${file.measurementType} (${file.measurementTypeLabel})\n` +
            `* Please select a file with supported plate characteristics data.`;
    }

    private getDataError(file: File, reason: string): string {
        // return a diagnostic formatted as a SPICE comment
        return `* Error: File "${file.name}" cannot be used for circuit generation: ${reason}`;
    }

    private getMaxPlateVoltage(file: File): number | null {
        // start without a plate voltage limit
        let maxVa = -Infinity;
        // scan all measured points for the highest finite plate voltage
        for (const series of file.series) {
            // scan each point in the series
            for (const point of series.points) {
                // track only finite plate voltages
                if (Number.isFinite(point.ep) && point.ep > maxVa)
                    maxVa = point.ep;
            }
        }
        // reject missing or non-positive plate voltage data
        if (!Number.isFinite(maxVa) || maxVa <= 0)
            return null;
        // round the sweep limit up to the next volt
        return Math.ceil(maxVa);
    }

    private getGridSweep(file: File): GridSweep | null {
        // reject a missing or non-finite grid offset
        if (!Number.isFinite(file.egOffset))
            return null;
        // collect the finite grid voltage constants
        const gridVoltages: number[] = [];
        // scan every series for its constant grid voltage
        for (const series of file.series) {
            // read the series grid voltage
            const seriesGridVoltage = series.eg;
            // reject missing or non-finite series grid constants
            if (seriesGridVoltage === undefined || !Number.isFinite(seriesGridVoltage))
                return null;
            // apply the grid offset to the series constant
            gridVoltages.push(seriesGridVoltage + file.egOffset);
        }
        // reject files without grid voltage constants
        if (gridVoltages.length === 0)
            return null;
        // sort grid voltages in ascending order
        gridVoltages.sort((a, b) => a - b);
        // read the grid sweep limits
        const minVg = gridVoltages[0];
        const maxVg = gridVoltages[gridVoltages.length - 1];
        // calculate finite positive spacing between adjacent grid voltages
        const steps = gridVoltages.slice(1).map((value, index) => value - gridVoltages[index]).filter(step => step > 0 && Number.isFinite(step));
        // fall back to a positive default step when no positive spacing exists
        const vgStep = steps.length > 0 ? Math.min(...steps) : 0.5;
        // return the grid voltage sweep
        return { minVg, maxVg, vgStep };
    }

    private getScreenVoltage(file: File): number | null {
        // read the file level screen voltage
        const screenVoltage = file.es;
        // reject missing or non-finite screen voltage
        if (screenVoltage === undefined || !Number.isFinite(screenVoltage))
            return null;
        // return the finite screen voltage
        return screenVoltage;
    }

    private formatGridSweep(sweep: GridSweep): { min: string; max: string; step: string } {
        // start with the existing one-decimal formatting
        let decimals = 1;
        // increase precision while the step would format as zero
        while (decimals < 6 && Number(sweep.vgStep.toFixed(decimals)) <= 0)
            decimals++;
        // fall back to the default step when precision cannot preserve it
        if (Number(sweep.vgStep.toFixed(decimals)) <= 0)
            return { min: sweep.minVg.toFixed(1), max: sweep.maxVg.toFixed(1), step: '0.5' };
        // return matching precision for the full sweep
        return { min: sweep.minVg.toFixed(decimals), max: sweep.maxVg.toFixed(decimals), step: sweep.vgStep.toFixed(decimals) };
    }
}
