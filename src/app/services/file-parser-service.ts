import { File, Series, Point } from '../files';

const fileParserColumns = ['Point', 'Ia (mA)', 'Vg (V)', 'Va (V)', 'Vs (V)', 'Is (mA)', 'Vf (V)'];
const fileParserFields = ['index', 'ip', 'eg', 'ep', 'es', 'is', 'eh'];
const fileParserSeriesColumn = 'Curve';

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

export const fileParserService = function (name: string, text: string): File | undefined {
    // split data by end of lines
    const lines = text.split(/\r?\n|\r/g);
    // column positions
    const columnPositions: Record<string, number> = {};
    // series column position
    let seriesColumnIndex = -1;
    // verify we have valid data
    if (lines.length > 1) {
        // first line are the headers
        const headers = lines[0].split(/\s\s+/g);
        // loop header
        for (let j = 0; j < headers.length; j++) {
            // find the index of the current header in columns
            const index = fileParserColumns.indexOf(headers[j]);
            if (index !== -1) {
                // store column position
                columnPositions[fileParserFields[index]] = j;
            }
            else if (headers[j] == fileParserSeriesColumn) {
                // store series column position
                seriesColumnIndex = j;
            }
        }
        // series
        const series: Series[] = [];
        // series index
        const seriesIndex: Record<string, number> = {};
        // loop data
        for (let i = 1; i < lines.length; i++) {
            // split line
            const tokens = lines[i].split(/\s\s+/g);
            // check tokens
            if (tokens.length > fileParserFields.length) {
                // evaluate series column
                const s = tokens[seriesColumnIndex];
                let si = seriesIndex[s];
                // find series index
                if (si === undefined) {
                    // set array index
                    si = seriesIndex[s] = series.length;
                    // initialize array
                    series.push({ eg: 0, points: [] });
                }
                // create new point
                const point: Record<string, number> = {};
                // current item is valid
                let valid = true;
                // loop fields
                for (let x = 0; valid && x < fileParserFields.length; x++) {
                    // find column position
                    const columnPositionsIndex = columnPositions[fileParserFields[x]];
                    if (isFinite(columnPositionsIndex)) {
                        // value
                        const value = parseFloat(tokens[columnPositionsIndex]);
                        if (isFinite(value)) {
                            // set item value
                            point[fileParserFields[x]] = value;
                        }
                        else {
                            // not a number
                            valid = false;
                        }
                    }
                }
                // check if point is valid
                if (valid) {
                    // add item to array
                    series[si].points.push(point as unknown as Point);
                }
            }
        }
        // create file
        const file: File = {
            name: name,
            series: series,
            measurementType: 'UNKNOWN',
            measurementTypeLabel: 'Unknown',
            egOffset: 0
        };
        // analyze file
        return fileAnalysis(file);
    }
    return undefined;
};
