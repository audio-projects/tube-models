# Firestore Security Rules

The application stores shared tube data in the `tubes` collection. Ownership is shown in the UI,
but the real access control lives in `firestore.rules`.

## Access model

| Operation | Rule |
| --- | --- |
| Read | Public, so anonymous visitors can browse the tube catalog. |
| Create | Authenticated users only, and `owner` must equal `request.auth.uid`. |
| Update | The current owner only; `owner` cannot be changed. |
| Delete | The current owner only. |

The rules also validate that a tube has a non-empty name, a string owner, and one of the supported
types (`Triode`, `Pentode`, `Tetrode`). The Angular checks in `FirebaseTubeService` and
`TubeComponent` are only user-experience guards; they are not a security boundary.

## Datasheet URLs

The optional `datasheetUrl` field on a tube is user-controlled data, so the client validates it before
saving and before opening it from the tube editor. Only absolute `http:` and `https:` URLs are accepted;
blank values are treated as absent, and other schemes (such as `javascript:` and `data:`), relative
URLs, and malformed values are rejected with an error toast. A stored unsafe URL is never followed, and
saving a tube that still contains one is rejected with an error toast until the URL is corrected or
cleared. External datasheet links are opened with
`window.open(..., '_blank', 'noopener,noreferrer')` so the new page cannot access `window.opener` and
no referrer is sent.

The Firestore rules do not validate the `datasheetUrl` scheme, so this is a client-side safety guard
rather than a database constraint. The browser-side check still prevents navigation when an unsafe
value is already stored.

## Deploying

After signing in with the Firebase CLI for the `audio-projects-9ccc3` project:

```bash
npx firebase-tools deploy --only firestore:rules
```

## Running the emulator tests

Prerequisites: Node.js 22+, Java 21+ (required by the Firestore emulator), and port 8080 free.
The tests live in `test/firestore-rules.test.mjs` and use `@firebase/rules-unit-testing` and `firebase-tools`, which are declared as devDependencies and pinned in `package-lock.json`.

```bash
# install the project dependencies, including the rules test tooling
npm ci --legacy-peer-deps

# start the Firestore emulator, run the tests, and shut it down
npm run test:rules
```

The script runs the locally installed Firebase CLI against a demo project, so no Firebase login or separate package install is required; the Firestore emulator JAR is downloaded automatically on first use. The `firestore-rules` job in `.github/workflows/default.yml` runs the same command in CI with Java 21. The checks confirm that:

- anonymous users can read but cannot write;
- users cannot create a tube under another user's identity;
- owners can update and delete their tubes;
- non-owners cannot update or delete;
- ownership cannot be transferred.

## Legacy documents

Documents created before these rules existed may not have an `owner` field. Those documents remain
readable but cannot be updated or deleted by any client. Migrate them with the Admin SDK or the
Firebase console, setting `owner` to the correct user UID.

## Notes

- `firebase.json` contains the local emulator ports used by the test script.
- The public Firebase web config in `src/environments/` is not a secret. Restrict the API key in
  Google Cloud Console, and consider enabling Firebase App Check before exposing write operations.
