export const DATASHEET_URL_ERROR_MESSAGE = 'Datasheet URL must use https://.';

const datasheetUrlPattern = /^https:\/\/\S+$/;

export function getSafeDatasheetUrl(value: string | undefined): string | null {
    // treat missing or blank values as no datasheet url
    if (!value)
        return null;
    // trim surrounding whitespace before parsing
    const trimmedUrl = value.trim();
    // reject blank values after trimming
    if (!trimmedUrl)
        return null;
    // require the lowercase https scheme with no internal whitespace
    if (!datasheetUrlPattern.test(trimmedUrl))
        return null;
    try {
        // parse the value with the standard url parser
        const parsedUrl = new URL(trimmedUrl);
        // allow only the https scheme
        if (parsedUrl.protocol === 'https:')
            return trimmedUrl;
    }
    catch {
        // reject relative or malformed urls
        return null;
    }
    // reject unsupported schemes
    return null;
}
