import { readFileSync } from 'node:fs';
import {
    initializeTestEnvironment,
    assertFails,
    assertSucceeds
} from '@firebase/rules-unit-testing';
import {
    collection,
    deleteDoc,
    deleteField,
    doc,
    getDoc,
    getDocs,
    setDoc,
    updateDoc
} from 'firebase/firestore';

const projectId = 'demo-tube-models';
const rules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');

const testEnv = await initializeTestEnvironment({
    projectId,
    firestore: {
        rules,
        host: '127.0.0.1',
        port: 8080
    }
});

const aliceDb = testEnv.authenticatedContext('alice').firestore();
const bobDb = testEnv.authenticatedContext('bob').firestore();
const anonymousDb = testEnv.unauthenticatedContext().firestore();

const tube = {
    name: 'ECC83',
    manufacturer: 'Mullard',
    comments: '',
    lastUpdatedOn: '2026-01-01',
    type: 'Triode',
    owner: 'alice',
    files: []
};

let failures = 0;

async function check(name, assertion) {
    try {
        await assertion();
        console.log(`PASS ${name}`);
    }
    catch (error) {
        failures++;
        console.error(`FAIL ${name}`);
        console.error(error);
    }
}

try {
    await testEnv.clearFirestore();

    await check('anonymous users can read the catalog', async () => {
        await assertSucceeds(getDoc(doc(anonymousDb, 'tubes/t1')));
    });

    await check('anonymous users can list the catalog', async () => {
        await assertSucceeds(getDocs(collection(anonymousDb, 'tubes')));
    });

    await check('anonymous users cannot create tubes', async () => {
        await assertFails(setDoc(doc(anonymousDb, 'tubes/t1'), tube));
    });

    await check('users cannot create a tube owned by someone else', async () => {
        await assertFails(setDoc(doc(aliceDb, 'tubes/t1'), { ...tube, owner: 'bob' }));
    });

    await check('users cannot create a tube with an empty name', async () => {
        await assertFails(setDoc(doc(aliceDb, 'tubes/t-invalid-name'), { ...tube, name: '' }));
    });

    await check('users cannot create a tube with an unsupported type', async () => {
        await assertFails(setDoc(doc(aliceDb, 'tubes/t-invalid-type'), { ...tube, type: 'Diode' }));
    });

    await check('users cannot create a tube with a non-string owner', async () => {
        await assertFails(setDoc(doc(aliceDb, 'tubes/t-invalid-owner'), { ...tube, owner: 42 }));
    });

    await check('users cannot create a tube with an empty owner', async () => {
        await assertFails(setDoc(doc(aliceDb, 'tubes/t-empty-owner'), { ...tube, owner: '' }));
    });

    await check('users cannot create a tube without a name', async () => {
        const withoutName = { ...tube };
        delete withoutName.name;
        await assertFails(setDoc(doc(aliceDb, 'tubes/t-missing-name'), withoutName));
    });

    await check('users cannot create a tube without a type', async () => {
        const withoutType = { ...tube };
        delete withoutType.type;
        await assertFails(setDoc(doc(aliceDb, 'tubes/t-missing-type'), withoutType));
    });

    await check('users cannot create a tube without an owner', async () => {
        const withoutOwner = { ...tube };
        delete withoutOwner.owner;
        await assertFails(setDoc(doc(aliceDb, 'tubes/t-missing-owner'), withoutOwner));
    });

    await check('users can create their own tube', async () => {
        await assertSucceeds(setDoc(doc(aliceDb, 'tubes/t1'), tube));
    });

    await check('users can create a tube with full valid fields', async () => {
        const fullTube = {
            ...tube,
            datasheetUrl: 'https://example.com/ecc83.pdf',
            maximumPlateVoltage: 300,
            maximumPlateDissipation: 1.2,
            ccg1: 1.6,
            triodeModelParameters: { mu: 100, ex: 1.4, kg1: 1060, kp: 600, kvb: 300, calculatedOn: '2026-01-01T00:00:00.000Z', rmse: 0.5 },
            pentodeModelParameters: { mu: 70, ex: 1.5, kg1: 800, kg2: 400, kp: 500, kvb: 250, calculatedOn: '2026-01-01T00:00:00.000Z', rmse: 0.6 },
            derkModelParameters: { mu: 70, ex: 1.5, kg1: 800, kg2: 400, kp: 500, kvb: 250, a: 0.1, alphaS: 0.2, beta: 0.003, secondaryEmission: true, s: 0.01, alphaP: 0.02, lambda: 3, v: 0.1, w: 0.2, calculatedOn: '2026-01-01T00:00:00.000Z', rmse: 0.6 },
            derkEModelParameters: { mu: 70, ex: 1.5, kg1: 800, kg2: 400, kp: 500, kvb: 250, a: 0.1, alphaS: 0.2, beta: 0.003, secondaryEmission: false, s: 0.01, alphaP: 0.02, lambda: 3, v: 0.1, w: 0.2, calculatedOn: '2026-01-01T00:00:00.000Z', rmse: 0.6 },
            files: [{ name: 'ecc83.utd', measurementType: 'IP_VA_VG_VH', measurementTypeLabel: 'Ia(Va, Vg)', egOffset: 0, series: [] }]
        };
        await assertSucceeds(setDoc(doc(aliceDb, 'tubes/t-full'), fullTube));
    });

    await check('users can create a tube with an empty datasheet url', async () => {
        await assertSucceeds(setDoc(doc(aliceDb, 'tubes/t-empty-url'), { ...tube, datasheetUrl: '' }));
    });

    await check('users can create a tube at the maximum files limit', async () => {
        const files = Array.from({ length: 20 }, (_, index) => ({ name: `file-${index}.utd` }));
        await assertSucceeds(setDoc(doc(aliceDb, 'tubes/t-max-files'), { ...tube, files }));
    });

    await check('users can create a tube at the maximum field lengths', async () => {
        const boundaryTube = {
            ...tube,
            name: 'a'.repeat(200),
            manufacturer: 'a'.repeat(200),
            comments: 'a'.repeat(10000),
            lastUpdatedOn: 'a'.repeat(32),
            datasheetUrl: `https://example.com/${'a'.repeat(2028)}`
        };
        await assertSucceeds(setDoc(doc(aliceDb, 'tubes/t-max-lengths'), boundaryTube));
    });

    await check('users cannot create a tube with a whitespace-only datasheet url', async () => {
        await assertFails(setDoc(doc(aliceDb, 'tubes/t-blank-url'), { ...tube, datasheetUrl: '   ' }));
    });

    await check('users cannot create a tube with a null model parameter object', async () => {
        await assertFails(setDoc(doc(aliceDb, 'tubes/t-null-parameters'), { ...tube, triodeModelParameters: null }));
    });

    await check('users cannot create a tube with a whitespace-only name', async () => {
        await assertFails(setDoc(doc(aliceDb, 'tubes/t-whitespace-name'), { ...tube, name: '   ' }));
    });

    await check('users cannot create a tube with an oversized name', async () => {
        await assertFails(setDoc(doc(aliceDb, 'tubes/t-long-name'), { ...tube, name: 'a'.repeat(201) }));
    });

    await check('users cannot create a tube with a non-string name', async () => {
        await assertFails(setDoc(doc(aliceDb, 'tubes/t-number-name'), { ...tube, name: 42 }));
    });

    await check('users cannot create a tube with a non-string manufacturer', async () => {
        await assertFails(setDoc(doc(aliceDb, 'tubes/t-number-manufacturer'), { ...tube, manufacturer: 42 }));
    });

    await check('users cannot create a tube with an oversized manufacturer', async () => {
        await assertFails(setDoc(doc(aliceDb, 'tubes/t-long-manufacturer'), { ...tube, manufacturer: 'a'.repeat(201) }));
    });

    await check('users cannot create a tube with non-string comments', async () => {
        await assertFails(setDoc(doc(aliceDb, 'tubes/t-number-comments'), { ...tube, comments: 42 }));
    });

    await check('users cannot create a tube with oversized comments', async () => {
        await assertFails(setDoc(doc(aliceDb, 'tubes/t-long-comments'), { ...tube, comments: 'a'.repeat(10001) }));
    });

    await check('users cannot create a tube with a non-string last updated date', async () => {
        await assertFails(setDoc(doc(aliceDb, 'tubes/t-number-updated'), { ...tube, lastUpdatedOn: 42 }));
    });

    await check('users cannot create a tube with an oversized last updated date', async () => {
        await assertFails(setDoc(doc(aliceDb, 'tubes/t-long-updated'), { ...tube, lastUpdatedOn: 'a'.repeat(33) }));
    });

    await check('users cannot create a tube with a non-string datasheet url', async () => {
        await assertFails(setDoc(doc(aliceDb, 'tubes/t-number-url'), { ...tube, datasheetUrl: 42 }));
    });

    await check('users cannot create a tube with a javascript datasheet url', async () => {
        await assertFails(setDoc(doc(aliceDb, 'tubes/t-javascript-url'), { ...tube, datasheetUrl: 'javascript:alert(1)' }));
    });

    await check('users cannot create a tube with a data datasheet url', async () => {
        await assertFails(setDoc(doc(aliceDb, 'tubes/t-data-url'), { ...tube, datasheetUrl: 'data:text/html,<script>alert(1)</script>' }));
    });

    await check('users cannot create a tube with a relative datasheet url', async () => {
        await assertFails(setDoc(doc(aliceDb, 'tubes/t-relative-url'), { ...tube, datasheetUrl: '/datasheets/ecc83.pdf' }));
    });

    await check('users cannot create a tube with an http datasheet url', async () => {
        await assertFails(setDoc(doc(aliceDb, 'tubes/t-http-url'), { ...tube, datasheetUrl: 'http://example.com/ecc83.pdf' }));
    });

    await check('users cannot create a tube with an oversized datasheet url', async () => {
        await assertFails(setDoc(doc(aliceDb, 'tubes/t-long-url'), { ...tube, datasheetUrl: `https://example.com/${'a'.repeat(2029)}` }));
    });

    await check('users cannot create a tube with a space-padded datasheet url', async () => {
        await assertFails(setDoc(doc(aliceDb, 'tubes/t-padded-url'), { ...tube, datasheetUrl: ' https://example.com/ecc83.pdf ' }));
    });

    await check('users cannot create a tube with a space in the datasheet url', async () => {
        await assertFails(setDoc(doc(aliceDb, 'tubes/t-space-url'), { ...tube, datasheetUrl: 'https://example.com/ecc83 datasheet.pdf' }));
    });

    await check('users cannot create a tube with a missing datasheet url scheme slashes', async () => {
        await assertFails(setDoc(doc(aliceDb, 'tubes/t-scheme-url'), { ...tube, datasheetUrl: 'https:example.com/ecc83.pdf' }));
    });

    await check('users cannot create a tube with an uppercase datasheet url scheme', async () => {
        await assertFails(setDoc(doc(aliceDb, 'tubes/t-uppercase-url'), { ...tube, datasheetUrl: 'HTTPS://example.com/ecc83.pdf' }));
    });

    await check('users cannot create a tube with a non-numeric electrical specification', async () => {
        await assertFails(setDoc(doc(aliceDb, 'tubes/t-string-spec'), { ...tube, maximumPlateVoltage: '300' }));
    });

    await check('users cannot create a tube with a boolean capacitance', async () => {
        await assertFails(setDoc(doc(aliceDb, 'tubes/t-boolean-capacitance'), { ...tube, ccg1: true }));
    });

    await check('users cannot create a tube with invalid triode model parameters', async () => {
        await assertFails(setDoc(doc(aliceDb, 'tubes/t-invalid-triode-parameters'), { ...tube, triodeModelParameters: { mu: '100' } }));
    });

    await check('users cannot create a tube with invalid Derk model parameters', async () => {
        await assertFails(setDoc(doc(aliceDb, 'tubes/t-invalid-derk-parameters'), { ...tube, derkModelParameters: { secondaryEmission: 'yes' } }));
    });

    await check('users cannot create a tube with unknown model parameter fields', async () => {
        await assertFails(setDoc(doc(aliceDb, 'tubes/t-unknown-parameter-field'), { ...tube, triodeModelParameters: { unexpected: 1 } }));
    });

    await check('users cannot create a tube with a non-map model parameter object', async () => {
        await assertFails(setDoc(doc(aliceDb, 'tubes/t-number-parameters'), { ...tube, triodeModelParameters: 42 }));
    });

    await check('users cannot create a tube with invalid pentode model parameters', async () => {
        await assertFails(setDoc(doc(aliceDb, 'tubes/t-invalid-pentode-parameters'), { ...tube, pentodeModelParameters: { kg2: '400' } }));
    });

    await check('users cannot create a tube with invalid DerkE model parameters', async () => {
        await assertFails(setDoc(doc(aliceDb, 'tubes/t-invalid-derke-parameters'), { ...tube, derkEModelParameters: { alphaS: '0.2' } }));
    });

    await check('users cannot create a tube with a non-string calculatedOn parameter', async () => {
        await assertFails(setDoc(doc(aliceDb, 'tubes/t-number-calculated-on'), { ...tube, triodeModelParameters: { calculatedOn: 42 } }));
    });

    await check('users cannot create a tube with a non-list files field', async () => {
        await assertFails(setDoc(doc(aliceDb, 'tubes/t-string-files'), { ...tube, files: 'none' }));
    });

    await check('users cannot create a tube with too many files', async () => {
        const files = Array.from({ length: 21 }, (_, index) => ({ name: `file-${index}.utd` }));
        await assertFails(setDoc(doc(aliceDb, 'tubes/t-too-many-files'), { ...tube, files }));
    });

    await check('users cannot create a tube with an unknown top-level field', async () => {
        await assertFails(setDoc(doc(aliceDb, 'tubes/t-unknown-field'), { ...tube, unexpected: 'value' }));
    });

    await check('anonymous users cannot update a tube', async () => {
        await assertFails(updateDoc(doc(anonymousDb, 'tubes/t1'), { name: 'ECC83A' }));
    });

    await check('anonymous users cannot delete a tube', async () => {
        await assertFails(deleteDoc(doc(anonymousDb, 'tubes/t1')));
    });

    await check('non-owners cannot update a tube', async () => {
        await assertFails(updateDoc(doc(bobDb, 'tubes/t1'), { name: 'ECC83A' }));
    });

    await check('owners can update their tube', async () => {
        await assertSucceeds(updateDoc(doc(aliceDb, 'tubes/t1'), { name: 'ECC83A' }));
    });

    await check('owners cannot update a tube to an empty name', async () => {
        await assertFails(updateDoc(doc(aliceDb, 'tubes/t1'), { name: '' }));
    });

    await check('owners cannot update a tube to an unsupported type', async () => {
        await assertFails(updateDoc(doc(aliceDb, 'tubes/t1'), { type: 'Diode' }));
    });

    await check('owners cannot update a tube to a non-string owner', async () => {
        await assertFails(updateDoc(doc(aliceDb, 'tubes/t1'), { owner: 42 }));
    });

    await check('owners cannot update a tube to an empty owner', async () => {
        await assertFails(updateDoc(doc(aliceDb, 'tubes/t1'), { owner: '' }));
    });

    await check('owners cannot update a tube to an http datasheet url', async () => {
        await assertFails(updateDoc(doc(aliceDb, 'tubes/t1'), { datasheetUrl: 'http://example.com/ecc83.pdf' }));
    });

    await check('owners cannot update a tube with an invalid electrical specification', async () => {
        await assertFails(updateDoc(doc(aliceDb, 'tubes/t1'), { maximumPlateVoltage: '300' }));
    });

    await check('owners cannot update a tube with too many files', async () => {
        const files = Array.from({ length: 21 }, (_, index) => ({ name: `file-${index}.utd` }));
        await assertFails(updateDoc(doc(aliceDb, 'tubes/t1'), { files }));
    });

    await check('owners cannot update a tube with an unknown top-level field', async () => {
        await assertFails(updateDoc(doc(aliceDb, 'tubes/t1'), { unexpected: 'value' }));
    });

    await check('owners can update a tube with a valid https datasheet url', async () => {
        await assertSucceeds(updateDoc(doc(aliceDb, 'tubes/t1'), { datasheetUrl: 'https://example.com/ecc83.pdf' }));
    });

    await check('owners cannot remove the tube name', async () => {
        await assertFails(updateDoc(doc(aliceDb, 'tubes/t1'), { name: deleteField() }));
    });

    await check('owners cannot remove the tube type', async () => {
        await assertFails(updateDoc(doc(aliceDb, 'tubes/t1'), { type: deleteField() }));
    });

    await check('owners cannot remove the tube owner', async () => {
        await assertFails(updateDoc(doc(aliceDb, 'tubes/t1'), { owner: deleteField() }));
    });

    await check('owners cannot transfer ownership', async () => {
        await assertFails(updateDoc(doc(aliceDb, 'tubes/t1'), { owner: 'bob' }));
    });

    await check('non-owners cannot delete a tube', async () => {
        await assertFails(deleteDoc(doc(bobDb, 'tubes/t1')));
    });

    await check('owners can delete their tube', async () => {
        await assertSucceeds(deleteDoc(doc(aliceDb, 'tubes/t1')));
    });

    await testEnv.withSecurityRulesDisabled(async (context) => {
        await setDoc(doc(context.firestore(), 'tubes/legacy'), {
            name: '12AX7',
            manufacturer: 'RCA',
            comments: '',
            lastUpdatedOn: '2026-01-01',
            type: 'Triode',
            files: []
        });
    });

    await check('legacy documents without owner remain readable', async () => {
        await assertSucceeds(getDoc(doc(anonymousDb, 'tubes/legacy')));
    });

    await check('legacy documents without owner cannot be updated', async () => {
        await assertFails(updateDoc(doc(aliceDb, 'tubes/legacy'), { name: '12AX7A' }));
    });

    await check('legacy documents without owner cannot be deleted', async () => {
        await assertFails(deleteDoc(doc(aliceDb, 'tubes/legacy')));
    });

    await testEnv.withSecurityRulesDisabled(async (context) => {
        await updateDoc(doc(context.firestore(), 'tubes/legacy'), { owner: 'alice' });
    });

    await check('non-owners cannot update a migrated legacy document', async () => {
        await assertFails(updateDoc(doc(bobDb, 'tubes/legacy'), { name: '12AX7A' }));
    });

    await check('owners can update a migrated legacy document', async () => {
        await assertSucceeds(updateDoc(doc(aliceDb, 'tubes/legacy'), { name: '12AX7A' }));
    });

    await check('owners can delete a migrated legacy document', async () => {
        await assertSucceeds(deleteDoc(doc(aliceDb, 'tubes/legacy')));
    });
}
finally {
    await testEnv.cleanup();
}

if (failures > 0) {
    console.error(`${failures} Firestore rules test(s) failed.`);
    process.exit(1);
}

console.log('All Firestore rules tests passed.');
