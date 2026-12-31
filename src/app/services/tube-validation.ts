import { File as TubeFile } from '../files';
import { TubeInformation } from '../components/tube-information';
import { DATASHEET_URL_ERROR_MESSAGE, getSafeDatasheetUrl } from './datasheet-url';

export const MAX_TUBE_FILES = 20;
export const MAX_TUBE_TOTAL_POINTS = 20000;
export const MAX_TUBE_SERIALIZED_BYTES = 900000;
export const MAX_TUBE_NAME_LENGTH = 200;
export const MAX_TUBE_MANUFACTURER_LENGTH = 200;
export const MAX_TUBE_COMMENTS_LENGTH = 10000;
export const MAX_TUBE_DATASHEET_URL_LENGTH = 2048;
export const MAX_TUBE_LAST_UPDATED_LENGTH = 32;

export type TubeValidationInput = Omit<TubeInformation, 'id'> & { id?: string };

const allowedTubeFields = [
    'id',
    'name',
    'manufacturer',
    'comments',
    'lastUpdatedOn',
    'type',
    'owner',
    'datasheetUrl',
    'maximumPlateDissipation',
    'maximumPlateVoltage',
    'maximumGrid1Voltage',
    'maximumPlateCurrent',
    'maximumCathodeCurrent',
    'maximumGrid2Voltage',
    'maximumGrid2Dissipation',
    'minimumHeaterVoltage',
    'maximumHeaterVoltage',
    'maximumHeaterToCathodeVoltage',
    'minimumHeaterToCathodeVoltage',
    'heaterCurrent',
    'heaterWarmupTime',
    'ccg1',
    'ccg2',
    'ccg3',
    'cg1g2',
    'cg1g3',
    'cg2g3',
    'cg1p',
    'cg2p',
    'cg3p',
    'ccp',
    'files',
    'triodeModelParameters',
    'pentodeModelParameters',
    'derkModelParameters',
    'derkEModelParameters'
];

const electricalSpecFields = [
    'maximumPlateDissipation',
    'maximumPlateVoltage',
    'maximumGrid1Voltage',
    'maximumPlateCurrent',
    'maximumCathodeCurrent',
    'maximumGrid2Voltage',
    'maximumGrid2Dissipation',
    'minimumHeaterVoltage',
    'maximumHeaterVoltage',
    'maximumHeaterToCathodeVoltage',
    'minimumHeaterToCathodeVoltage',
    'heaterCurrent',
    'heaterWarmupTime',
    'ccg1',
    'ccg2',
    'ccg3',
    'cg1g2',
    'cg1g3',
    'cg2g3',
    'cg1p',
    'cg2p',
    'cg3p',
    'ccp'
] as const;

const allowedFileFields = ['name', 'series', 'measurementType', 'measurementTypeLabel', 'egOffset', 'es', 'eh', 'ep', 'eg'];
const allowedSeriesFields = ['eg', 'ep', 'es', 'eh', 'ip', 'is', 'points'];
const allowedPointFields = ['index', 'ip', 'is', 'ep', 'eg', 'es', 'eh'];

function isPlainObject(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function getUnknownFieldError(value: Record<string, unknown>, allowedFields: readonly string[]): string | null {
    // reject fields outside the stored schema
    for (const field of Object.keys(value)) {
        if (!allowedFields.includes(field))
            return `Tube contains an unsupported field "${field}".`;
    }
    return null;
}

function getOptionalStringError(value: unknown, fieldLabel: string, maxLength: number): string | null {
    // treat absent fields as valid
    if (value === undefined)
        return null;
    // reject non-string values
    if (typeof value !== 'string')
        return `${fieldLabel} must be a string.`;
    // reject values over the allowed length
    if (value.length > maxLength)
        return `${fieldLabel} must be ${maxLength} characters or fewer.`;
    return null;
}

function getOptionalNumberError(value: unknown, fieldLabel: string): string | null {
    // treat absent fields as valid
    if (value === undefined)
        return null;
    // reject non-finite or non-numeric values
    if (typeof value !== 'number' || !Number.isFinite(value))
        return `Invalid numeric value for ${fieldLabel}.`;
    return null;
}

function getModelParametersError(value: unknown, name: string, numericFields: readonly string[], booleanFields: readonly string[]): string | null {
    // treat absent model parameters as valid
    if (value === undefined)
        return null;
    // require a plain object for model parameters
    if (!isPlainObject(value))
        return `${name} model parameters contain invalid values.`;
    // allow only known model parameter fields
    const allowedFields = [...numericFields, ...booleanFields, 'calculatedOn'];
    // validate every field in the parameter map
    for (const field of Object.keys(value)) {
        if (!allowedFields.includes(field))
            return `${name} model parameters contain invalid values.`;
    }
    // validate optional numeric parameters
    for (const field of numericFields) {
        if (getOptionalNumberError(value[field], `${name} model parameter ${field}`) !== null)
            return `${name} model parameters contain invalid values.`;
    }
    // validate optional boolean parameters
    for (const field of booleanFields) {
        if (value[field] !== undefined && typeof value[field] !== 'boolean')
            return `${name} model parameters contain invalid values.`;
    }
    // validate the optional calculation timestamp
    if (value['calculatedOn'] !== undefined && typeof value['calculatedOn'] !== 'string')
        return `${name} model parameters contain invalid values.`;
    return null;
}

function getFileValidationError(value: unknown): string | null {
    // require a plain object for each file
    if (!isPlainObject(value))
        return 'Tube files contain invalid data.';
    // reject unknown file fields
    const unknownFieldError = getUnknownFieldError(value, allowedFileFields);
    if (unknownFieldError !== null)
        return 'Tube files contain invalid data.';
    // validate required file strings
    if (typeof value['name'] !== 'string' || typeof value['measurementType'] !== 'string' || typeof value['measurementTypeLabel'] !== 'string')
        return 'Tube files contain invalid data.';
    // validate the required grid offset
    if (typeof value['egOffset'] !== 'number' || !Number.isFinite(value['egOffset']))
        return 'Tube files contain invalid data.';
    // validate optional file constants
    for (const field of ['es', 'eh', 'ep', 'eg']) {
        if (value[field] !== undefined && (typeof value[field] !== 'number' || !Number.isFinite(value[field])))
            return 'Tube files contain invalid data.';
    }
    // require a series list
    if (!Array.isArray(value['series']))
        return 'Tube files contain invalid data.';
    // validate each series in the file
    for (const series of value['series']) {
        if (!isPlainObject(series))
            return 'Tube files contain invalid data.';
        // reject unknown series fields
        if (getUnknownFieldError(series, allowedSeriesFields) !== null)
            return 'Tube files contain invalid data.';
        // validate optional series constants
        for (const field of ['eg', 'ep', 'es', 'eh', 'ip', 'is']) {
            if (series[field] !== undefined && (typeof series[field] !== 'number' || !Number.isFinite(series[field])))
                return 'Tube files contain invalid data.';
        }
        // require a points list
        if (!Array.isArray(series['points']))
            return 'Tube files contain invalid data.';
        // validate each measurement point
        for (const point of series['points']) {
            if (!isPlainObject(point))
                return 'Tube files contain invalid data.';
            // reject unknown point fields
            if (getUnknownFieldError(point, allowedPointFields) !== null)
                return 'Tube files contain invalid data.';
            // require the measured plate current and electrode voltages
            for (const field of ['ip', 'ep', 'eg']) {
                if (typeof point[field] !== 'number' || !Number.isFinite(point[field]))
                    return 'Tube files contain invalid data.';
            }
            // validate optional point fields
            for (const field of ['index', 'is', 'es', 'eh']) {
                if (point[field] !== undefined && (typeof point[field] !== 'number' || !Number.isFinite(point[field])))
                    return 'Tube files contain invalid data.';
            }
        }
    }
    return null;
}

function countFilePoints(file: TubeFile): number {
    // sum the points across every series in the file
    return file.series.reduce((total, series) => total + series.points.length, 0);
}

export function validateTubeForSave(tube: TubeValidationInput): string | null {
    // reject fields outside the stored schema
    const unknownFieldError = getUnknownFieldError(tube as unknown as Record<string, unknown>, allowedTubeFields);
    if (unknownFieldError !== null)
        return unknownFieldError;
    // require a non-empty tube name
    if (typeof tube.name !== 'string' || tube.name.trim() === '')
        return 'Tube name is required';
    // limit the tube name length
    if (tube.name.length > MAX_TUBE_NAME_LENGTH)
        return `Tube name must be ${MAX_TUBE_NAME_LENGTH} characters or fewer.`;
    // restrict the tube type to supported models
    if (tube.type !== 'Triode' && tube.type !== 'Pentode' && tube.type !== 'Tetrode')
        return 'Tube type must be Triode, Pentode, or Tetrode.';
    // validate optional metadata strings
    const manufacturerError = getOptionalStringError(tube.manufacturer, 'Manufacturer', MAX_TUBE_MANUFACTURER_LENGTH);
    if (manufacturerError !== null)
        return manufacturerError;
    // validate optional comments
    const commentsError = getOptionalStringError(tube.comments, 'Comments', MAX_TUBE_COMMENTS_LENGTH);
    if (commentsError !== null)
        return commentsError;
    // validate the optional last updated date
    const lastUpdatedError = getOptionalStringError(tube.lastUpdatedOn, 'Last updated date', MAX_TUBE_LAST_UPDATED_LENGTH);
    if (lastUpdatedError !== null)
        return lastUpdatedError;
    // validate the optional datasheet url
    if (tube.datasheetUrl !== undefined) {
        // reject non-string datasheet urls
        if (typeof tube.datasheetUrl !== 'string')
            return 'Datasheet URL must be a string.';
        // validate non-empty datasheet urls
        if (tube.datasheetUrl.length > 0) {
            // require a safe https url without surrounding whitespace
            if (getSafeDatasheetUrl(tube.datasheetUrl) !== tube.datasheetUrl)
                return DATASHEET_URL_ERROR_MESSAGE;
            // limit the datasheet url length
            if (tube.datasheetUrl.length > MAX_TUBE_DATASHEET_URL_LENGTH)
                return `Datasheet URL must be ${MAX_TUBE_DATASHEET_URL_LENGTH} characters or fewer.`;
        }
    }
    // validate electrical and capacitance specifications
    for (const field of electricalSpecFields) {
        const numberError = getOptionalNumberError(tube[field], field);
        if (numberError !== null)
            return numberError;
    }
    // validate optional triode model parameters
    const triodeError = getModelParametersError(tube.triodeModelParameters, 'Triode', ['mu', 'ex', 'kg1', 'kp', 'kvb', 'rmse'], []);
    if (triodeError !== null)
        return triodeError;
    // validate optional pentode model parameters
    const pentodeError = getModelParametersError(tube.pentodeModelParameters, 'Pentode', ['mu', 'ex', 'kg1', 'kg2', 'kp', 'kvb', 'rmse'], []);
    if (pentodeError !== null)
        return pentodeError;
    // validate optional Derk model parameters
    const derkError = getModelParametersError(tube.derkModelParameters, 'Derk', ['mu', 'ex', 'kg1', 'kg2', 'kp', 'kvb', 'a', 'alphaS', 'beta', 's', 'alphaP', 'lambda', 'v', 'w', 'rmse'], ['secondaryEmission']);
    if (derkError !== null)
        return derkError;
    // validate optional DerkE model parameters
    const derkEError = getModelParametersError(tube.derkEModelParameters, 'DerkE', ['mu', 'ex', 'kg1', 'kg2', 'kp', 'kvb', 'a', 'alphaS', 'beta', 's', 'alphaP', 'lambda', 'v', 'w', 'rmse'], ['secondaryEmission']);
    if (derkEError !== null)
        return derkEError;
    // require a files list
    if (!Array.isArray(tube.files))
        return 'Tube files must be a list.';
    // limit the number of files stored on a tube
    if (tube.files.length > MAX_TUBE_FILES)
        return `Tube can have at most ${MAX_TUBE_FILES} files.`;
    // sum the points across all files and validate each file
    let totalPoints = 0;
    for (const file of tube.files) {
        const fileError = getFileValidationError(file);
        if (fileError !== null)
            return fileError;
        // add the validated file point count
        totalPoints += countFilePoints(file);
    }
    // limit the total measurement points stored on a tube
    if (totalPoints > MAX_TUBE_TOTAL_POINTS)
        return `Tube has too many measurement points (maximum ${MAX_TUBE_TOTAL_POINTS}).`;
    // measure the serialized payload before sending it to Firestore
    try {
        const serialized = JSON.stringify(tube);
        const serializedBytes = new TextEncoder().encode(serialized).length;
        // reject payloads that approach the Firestore document size limit
        if (serializedBytes > MAX_TUBE_SERIALIZED_BYTES)
            return `Tube data is too large to save (maximum ${MAX_TUBE_SERIALIZED_BYTES} bytes).`;
    }
    catch {
        // reject payloads that cannot be serialized
        return 'Tube data is invalid.';
    }
    return null;
}
