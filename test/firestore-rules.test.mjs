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
