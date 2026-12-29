import { readFileSync } from 'node:fs';
import {
    initializeTestEnvironment,
    assertFails,
    assertSucceeds
} from '@firebase/rules-unit-testing';
import {
    deleteDoc,
    doc,
    getDoc,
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

    await check('anonymous users cannot create tubes', async () => {
        await assertFails(setDoc(doc(anonymousDb, 'tubes/t1'), tube));
    });

    await check('users cannot create a tube owned by someone else', async () => {
        await assertFails(setDoc(doc(aliceDb, 'tubes/t1'), { ...tube, owner: 'bob' }));
    });

    await check('users can create their own tube', async () => {
        await assertSucceeds(setDoc(doc(aliceDb, 'tubes/t1'), tube));
    });

    await check('non-owners cannot update a tube', async () => {
        await assertFails(updateDoc(doc(bobDb, 'tubes/t1'), { name: 'ECC83A' }));
    });

    await check('owners can update their tube', async () => {
        await assertSucceeds(updateDoc(doc(aliceDb, 'tubes/t1'), { name: 'ECC83A' }));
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
}
finally {
    await testEnv.cleanup();
}

if (failures > 0) {
    console.error(`${failures} Firestore rules test(s) failed.`);
    process.exit(1);
}

console.log('All Firestore rules tests passed.');
