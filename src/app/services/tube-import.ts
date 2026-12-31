import { TubeInformation } from '../components/tube-information';
import { TubeValidationInput, validateTubeForSave } from './tube-validation';

export type ImportedTube = Omit<TubeInformation, 'id'>;

export type TubeImportResult =
    | { tube: ImportedTube; error?: undefined }
    | { tube?: undefined; error: string };

// parse an exported tube json file into a sanitized new tube payload
export function parseImportedTube(content: string, ownerUid: string): TubeImportResult {
    // require a non-empty owner uid for the imported tube
    if (typeof ownerUid !== 'string' || ownerUid.trim() === '')
        return { error: 'A signed-in user is required to import tubes.' };
    // remove an optional utf-8 byte order mark before parsing
    const normalizedContent = content.replace(/^\uFEFF/, '');
    let parsed: unknown;
    try {
        // parse the selected file content as json
        parsed = JSON.parse(normalizedContent);
    }
    catch {
        // reject content that is not valid json
        return { error: 'Invalid JSON file. Please select a tube JSON export.' };
    }
    // require a plain object at the root
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed))
        return { error: 'Tube JSON must contain a single tube object.' };
    // copy the parsed fields into a sanitized candidate
    const candidate: Record<string, unknown> = { ...(parsed as Record<string, unknown>) };
    // strip the stored document id so firestore creates a new tube
    delete candidate['id'];
    // assign the current user as the new owner
    candidate['owner'] = ownerUid;
    // default an absent manufacturer to an empty string
    if (candidate['manufacturer'] === undefined)
        candidate['manufacturer'] = '';
    // default absent comments to an empty string
    if (candidate['comments'] === undefined)
        candidate['comments'] = '';
    // default an absent last updated date to an empty string
    if (candidate['lastUpdatedOn'] === undefined)
        candidate['lastUpdatedOn'] = '';
    // validate the sanitized payload with the shared save validation
    const validationError = validateTubeForSave(candidate as unknown as TubeValidationInput);
    // stop when the sanitized tube is invalid
    if (validationError !== null)
        return { error: validationError };
    // return the sanitized tube ready to create
    return { tube: candidate as unknown as ImportedTube };
}
