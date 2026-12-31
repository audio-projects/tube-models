import { File, Series, Point } from '../files';

type FileParserField = 'index' | 'ip' | 'eg' | 'ep' | 'es' | 'is' | 'eh';

interface FileParserMapping {
    index: number;
    field: FileParserField;
    label: string;
}

export interface FileParseError {
    message: string;
    line?: number;
}

export type FileParseResult =
    | { file: File; error?: undefined }
    | { file?: undefined; error: FileParseError };

// map normalized headers to parser fields or the series column
const fileParserHeaderFields: Record<string, FileParserField | 'series' | undefined> = {
    'point': 'index',
    'curve': 'series',
    'ia(ma)': 'ip',
    'ia': 'ip',
    'is(ma)': 'is',
    'is': 'is',
    'vg(v)': 'eg',
    'vg': 'eg',
    'va(v)': 'ep',
    'va': 'ep',
    'vs(v)': 'es',
    'vs': 'es',
    'vf(v)': 'eh',
    'vf': 'eh'
};

// Welford statistics accumulator
interface WelfordStats {
    count: number;
    mean: number;
    m2: number;
}

export const fileAnalysis = function (file: File): File {
    // initialize file
    file.measurementType = 'UNKNOWN';
    file.measurementTypeLabel = 'Unknown';
    // helper functions
    const isConstantValue = function (mean: number, deviation: number) {
        // deviation is less than 1% of mean value
        return Math.abs(deviation) <= Math.abs(mean * 0.01);
    };
    const isEquivalent = function (mean1: number, mean2: number) {
        // compare means using absolute 1% tolerance
        return Math.abs(mean1 - mean2) <= Math.abs(mean1) * 0.01;
    };
    const createStats = function (): WelfordStats {
        // return empty Welford accumulator
        return { count: 0, mean: 0, m2: 0 };
    };
    const addValue = function (stats: WelfordStats, value: number | undefined) {
        // skip missing and non-finite values
        if (value === undefined || !Number.isFinite(value))
            return;
        // increment the accumulator count
        stats.count++;
        // update the Welford mean and sum of squared differences
        const delta = value - stats.mean;
        stats.mean = stats.mean + delta / stats.count;
        stats.m2 = stats.m2 + delta * (value - stats.mean);
    };
    const getDeviation = function (stats: WelfordStats) {
        // use zero variance for fewer than two values
        const variance = stats.count > 1 ? stats.m2 / (stats.count - 1) : 0;
        // return the standard deviation
        return Math.sqrt(variance);
    };
    // some constants
    const epFlag = 1;
    const egFlag = 2;
    const esFlag = 4;
    const ehFlag = 8;
    const ipFlag = 16;
    const isFlag = 32;
    // file statistics
    let flags = epFlag | egFlag | esFlag | ehFlag | ipFlag | isFlag;
    const epFileStats = createStats();
    const esFileStats = createStats();
    const egFileStats = createStats();
    const ehFileStats = createStats();
    const ipFileStats = createStats();
    const isFileStats = createStats();
    // loop series
    for (const series of file.series) {
        // series statistics
        const epStats = createStats();
        const esStats = createStats();
        const egStats = createStats();
        const ehStats = createStats();
        const ipStats = createStats();
        const isStats = createStats();
        // loop points
        for (const point of series.points) {
            // update ep series statistics
            addValue(epStats, point.ep);
            // update ep file statistics
            addValue(epFileStats, point.ep);
            // update es series statistics
            addValue(esStats, point.es);
            // update es file statistics
            addValue(esFileStats, point.es);
            // update eg series statistics
            addValue(egStats, point.eg);
            // update eg file statistics
            addValue(egFileStats, point.eg);
            // update eh series statistics
            addValue(ehStats, point.eh);
            // update eh file statistics
            addValue(ehFileStats, point.eh);
            // update ip series statistics
            addValue(ipStats, point.ip);
            // update ip file statistics
            addValue(ipFileStats, point.ip);
            // update is series statistics
            addValue(isStats, point.is);
            // update is file statistics
            addValue(isFileStats, point.is);
        }
        // ep deviation and constant check
        const epDeviation = getDeviation(epStats);
        const epConstant = isConstantValue(epStats.mean, epDeviation);
        if (epConstant)
            series.ep = epStats.mean;
        else
            flags = flags & ~epFlag;
        // es deviation and constant check
        const esDeviation = getDeviation(esStats);
        const esConstant = isConstantValue(esStats.mean, esDeviation);
        if (esConstant)
            series.es = esStats.mean;
        else
            flags = flags & ~esFlag;
        // eg deviation and constant check
        const egDeviation = getDeviation(egStats);
        const egConstant = isConstantValue(egStats.mean, egDeviation);
        if (egConstant)
            series.eg = egStats.mean;
        else
            flags = flags & ~egFlag;
        // eh deviation and constant check
        const ehDeviation = getDeviation(ehStats);
        const ehConstant = isConstantValue(ehStats.mean, ehDeviation);
        if (ehConstant)
            series.eh = ehStats.mean;
        else
            flags = flags & ~ehFlag;
        // ip deviation and constant check
        const ipDeviation = getDeviation(ipStats);
        const ipConstant = isConstantValue(ipStats.mean, ipDeviation);
        if (ipConstant)
            series.ip = ipStats.mean;
        else
            flags = flags & ~ipFlag;
        // is deviation and constant check
        const isDeviation = getDeviation(isStats);
        const isConstant = isConstantValue(isStats.mean, isDeviation);
        if (isConstant)
            series.is = isStats.mean;
        else
            flags = flags & ~isFlag;
    }
    // ep file deviation and constant check
    const epFileDeviation = getDeviation(epFileStats);
    const epFileConstant = isConstantValue(epFileStats.mean, epFileDeviation);
    // es file deviation and constant check
    const esFileDeviation = getDeviation(esFileStats);
    const esFileConstant = isConstantValue(esFileStats.mean, esFileDeviation);
    // eg file deviation and constant check
    const egFileDeviation = getDeviation(egFileStats);
    const egFileConstant = isConstantValue(egFileStats.mean, egFileDeviation);
    // eh file deviation and constant check
    const ehFileDeviation = getDeviation(ehFileStats);
    const ehFileConstant = isConstantValue(ehFileStats.mean, ehFileDeviation);
    // check "eh" is constant in file
    if ((flags & ehFlag) !== 0 && ehFileConstant) {
        // check "es" is constant in file
        if ((flags & esFlag) !== 0 && esFileConstant) {
            // check "eg" is constant in series and "ep" is variable
            if ((flags & egFlag) !== 0 && !egFileConstant && !epFileConstant) {
                // check screen current is present
                if (isFileStats.mean !== 0) {
                    // Ia(Va, Vg), Is(Va, Vg) with Vs, Vh constant
                    file.measurementType = 'IPIS_VA_VG_VS_VH';
                    file.measurementTypeLabel = `Ia(Va, Vg), Is(Va, Vg) with Vs≈${esFileStats.mean.toFixed(1)}V, Vh≈${ehFileStats.mean.toFixed(1)}V`;
                    file.es = esFileStats.mean;
                    file.eh = ehFileStats.mean;
                }
                else {
                    // Ia(Va, Vg) with Vh constant
                    file.measurementType = 'IP_VA_VG_VH';
                    file.measurementTypeLabel = `Ia(Va, Vg) with Vh≈${ehFileStats.mean.toFixed(1)}V`;
                    file.eh = ehFileStats.mean;
                }
            }
            // check "ep" is constant in series and "eg" is variable
            else if ((flags & epFlag) !== 0 && !epFileConstant && !egFileConstant) {
                // check screen current is present
                if (isFileStats.mean !== 0) {
                    // Ia(Vg, Va), Is(Vg, Va) with Vs, Vh constant
                    file.measurementType = 'IPIS_VG_VA_VS_VH';
                    file.measurementTypeLabel = `Ia(Vg, Va), Is(Vg, Va) with Vs≈${esFileStats.mean.toFixed(1)}V, Vh≈${ehFileStats.mean.toFixed(1)}V`;
                    file.es = esFileStats.mean;
                    file.eh = ehFileStats.mean;
                }
                else {
                    // Ia(Vg, Va) with Vh constant
                    file.measurementType = 'IP_VG_VA_VH';
                    file.measurementTypeLabel = `Ia(Vg, Va) with Vh≈${ehFileStats.mean.toFixed(1)}V`;
                    file.eh = ehFileStats.mean;
                }
            }
        }
        // check "ep" is constant in file
        else if ((flags & epFlag) !== 0 && epFileConstant) {
            // check "eg" is constant in series and "es" is variable
            if ((flags & egFlag) !== 0 && !egFileConstant && !esFileConstant) {
                // Ia(Vs, Vg), Is(Vs, Vg) with Vs, Vh constant
                file.measurementType = 'IPIS_VS_VG_VA_VH';
                file.measurementTypeLabel = `Ia(Vs, Vg), Is(Vs, Vg) with Va≈${epFileStats.mean.toFixed(1)}V, Vh≈${ehFileStats.mean.toFixed(1)}V`;
                file.ep = epFileStats.mean;
                file.eh = ehFileStats.mean;
            }
            // check "es" is constant in series and "eg" is variable
            else if ((flags & esFlag) !== 0 && !esFileConstant && !egFileConstant) {
                // Ia(Vg, Vs), Is(Vg, Vs) with Va, Vh constant
                file.measurementType = 'IPIS_VG_VS_VA_VH';
                file.measurementTypeLabel = `Ia(Vg, Vs), Is(Vg, Vs) with Va≈${epFileStats.mean.toFixed(1)}V, Vh≈${ehFileStats.mean.toFixed(1)}V`;
                file.ep = epFileStats.mean;
                file.eh = ehFileStats.mean;
            }
        }
        // check "eg" is constant in file
        else if ((flags & egFlag) !== 0 && egFileConstant) {
            // check es is constant in series
            if ((flags & esFlag) !== 0 && !esFileConstant && !epFileConstant) {
                // I(Va, Vs) with Vg, Vh constant
                file.measurementType = 'IPIS_VA_VS_VG_VH';
                file.measurementTypeLabel = `Ia(Va, Vs), Is(Va, Vs) with Vg≈${egFileStats.mean.toFixed(1)}V, Vh≈${ehFileStats.mean.toFixed(1)}V`;
                file.eg = egFileStats.mean;
                file.eh = ehFileStats.mean;
            }
        }
        // check "ep" = "es" in file
        else if (isEquivalent(epFileStats.mean, esFileStats.mean)) {
            // check ep is constant in series
            if ((flags & epFlag) !== 0 && !epFileConstant && !egFileConstant) {
                // I(Vg, Va=Vs) with Vh constant
                file.measurementType = 'IPIS_VG_VAVS_VH';
                file.measurementTypeLabel = `Ia(Vg, Va=Vs) + Is(Vg, Va=Vs) with Vh≈${ehFileStats.mean.toFixed(1)}V`;
                file.eh = ehFileStats.mean;
            }
            // check eg is constant in series
            else if ((flags & egFlag) !== 0 && !egFileConstant && !epFileConstant) {
                // Ip(Va=Vs, Vg) with Vh constant
                file.measurementType = 'IPIS_VAVS_VG_VH';
                file.measurementTypeLabel = `Ia(Va=Vs, Vg) + Is(Va=Vs, Vg) with Vh≈${ehFileStats.mean.toFixed(1)}V`;
                file.eh = ehFileStats.mean;
            }
        }
    }
    return file;
};

const createParseError = function (message: string, line?: number): FileParseResult {
    // include the line number only when it is known
    return { error: line === undefined ? { message: message } : { message: message, line: line } };
};

// normalize a header token for case and whitespace insensitive matching
const normalizeHeader = function (header: string): string {
    // remove all whitespace and lowercase the label
    return header.replace(/\s+/g, '').toLowerCase();
};

// check whether a line is blank or a hash comment
const isSkippedLine = function (line: string): boolean {
    // trim the line before checking blank and comment markers
    const trimmed = line.trim();
    // skip empty lines and lines starting with a hash
    return trimmed.length === 0 || trimmed.startsWith('#');
};

// split a header line on tabs or runs of spaces while keeping single spaces in labels
const tokenizeHeader = function (line: string): string[] {
    // trim and split the header then drop any empty tokens
    return line.trim().split(/\t+|\s{2,}/g).map((token) => token.trim()).filter((token) => token.length > 0);
};

// split a data row on any whitespace
const tokenizeDataRow = function (line: string): string[] {
    // trim and split the row into value tokens
    return line.trim().split(/\s+/g);
};

// parse .utd file content into a structured result
export const parseUtdFile = function (name: string, text: string): FileParseResult {
    // split data by end of lines
    const lines = text.split(/\r?\n|\r/g);
    // locate the first non-skipped line
    let headerLineIndex = -1;
    // scan lines until the header row is found
    for (let i = 0; i < lines.length; i++) {
        // stop at the first non-blank and non-comment line
        if (!isSkippedLine(lines[i])) {
            // record the header position
            headerLineIndex = i;
            // stop scanning
            break;
        }
    }
    // fail when no header row exists
    if (headerLineIndex === -1)
        return createParseError('No header row found.');
    // convert the header index to a one-based line number
    const headerLineNumber = headerLineIndex + 1;
    // tokenize the header row
    const headers = tokenizeHeader(lines[headerLineIndex]);
    // fail when the header row contains no tokens
    if (headers.length === 0)
        return createParseError(`Line ${headerLineNumber}: empty header row.`, headerLineNumber);
    // store recognized field positions
    const columnPositions: Partial<Record<FileParserField, number>> = {};
    // store mapped columns for row parsing
    const mappedColumns: FileParserMapping[] = [];
    // series column position
    let seriesColumnIndex = -1;
    // count measurement columns excluding the point index
    let measurementColumns = 0;
    // loop header tokens
    for (let j = 0; j < headers.length; j++) {
        // find the normalized parser field for the current header
        const field = fileParserHeaderFields[normalizeHeader(headers[j])];
        // ignore unrecognized columns
        if (field === undefined)
            continue;
        // handle the series column
        if (field === 'series') {
            // reject duplicate series columns
            if (seriesColumnIndex !== -1)
                return createParseError(`Line ${headerLineNumber}: duplicate column "${headers[j]}".`, headerLineNumber);
            // store the series column position
            seriesColumnIndex = j;
            // continue with the next header
            continue;
        }
        // reject duplicate field columns
        if (columnPositions[field] !== undefined)
            return createParseError(`Line ${headerLineNumber}: duplicate column "${headers[j]}".`, headerLineNumber);
        // store the field position
        columnPositions[field] = j;
        // track the mapping for row parsing
        mappedColumns.push({ index: j, field: field, label: headers[j] });
        // count columns that carry measurements
        if (field !== 'index')
            measurementColumns++;
    }
    // require the series column
    if (seriesColumnIndex === -1)
        return createParseError(`Line ${headerLineNumber}: missing required column "Curve".`, headerLineNumber);
    // require at least one measurement column
    if (measurementColumns === 0)
        return createParseError(`Line ${headerLineNumber}: header must include at least one measurement column (Ia, Is, Vg, Va, Vs, or Vf).`, headerLineNumber);
    // series
    const series: Series[] = [];
    // series index
    const seriesIndex: Record<string, number> = {};
    // count parsed points
    let pointCount = 0;
    // loop data rows
    for (let i = headerLineIndex + 1; i < lines.length; i++) {
        // skip blank and comment lines
        if (isSkippedLine(lines[i]))
            continue;
        // compute the physical line number
        const lineNumber = i + 1;
        // split the row into tokens
        const tokens = tokenizeDataRow(lines[i]);
        // require the row to match the header column count
        if (tokens.length !== headers.length)
            return createParseError(`Line ${lineNumber}: expected ${headers.length} columns, found ${tokens.length}.`, lineNumber);
        // evaluate the series column
        const seriesKey = tokens[seriesColumnIndex] ?? '';
        // find the series index
        let seriesValueIndex = seriesIndex[seriesKey];
        // create a new series when the key is unseen
        if (seriesValueIndex === undefined) {
            // set the array index
            seriesValueIndex = seriesIndex[seriesKey] = series.length;
            // initialize the series
            series.push({ eg: 0, points: [] });
        }
        // create a new point
        const point: Record<string, number> = {};
        // loop mapped columns
        for (const column of mappedColumns) {
            // read the token for the column
            const token = tokens[column.index] ?? '';
            // parse the token as a strict finite number
            const value = Number(token);
            // reject empty and non-finite numeric values
            if (token.length === 0 || !Number.isFinite(value))
                return createParseError(`Line ${lineNumber}: invalid number "${token}" in column "${column.label}".`, lineNumber);
            // set the parsed field value
            point[column.field] = value;
        }
        // add the point to the series
        series[seriesValueIndex].points.push(point as unknown as Point);
        // count the parsed point
        pointCount++;
    }
    // reject files with no measurement rows
    if (pointCount === 0)
        return createParseError('No measurement data rows found.');
    // create file
    const file: File = {
        name: name,
        series: series,
        measurementType: 'UNKNOWN',
        measurementTypeLabel: 'Unknown',
        egOffset: 0
    };
    // analyze and return the parsed file
    return { file: fileAnalysis(file) };
};

// parse .utd file content and return only the file for backward compatibility
export const fileParserService = function (name: string, text: string): File | undefined {
    // return the file when parsing succeeds
    return parseUtdFile(name, text).file;
};
