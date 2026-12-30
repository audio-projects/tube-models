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
types (`Triode`, `Pentode`, `Tetrode`). All other collections are denied by default. The Angular
checks in `FirebaseTubeService` and `TubeComponent` are only user-experience guards; they are not a
security boundary.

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

The production project is `audio-projects-9ccc3`. `firebase.json` points the Firestore rules deploy
at `firestore.rules`, and `.firebaserc` sets `audio-projects-9ccc3` as the default project.

Publish with the Firebase Console:

1. Open **Firebase Console → Firestore Database → Rules** for `audio-projects-9ccc3`.
2. Replace the published rules with the contents of [`firestore.rules`](../firestore.rules).
3. Click **Publish** and confirm the Rules tab shows the updated content and publish time.

Or deploy with the Firebase CLI after signing in with `npx firebase-tools login`:

```bash
npx firebase-tools deploy --only firestore:rules
```

The command must report a release for `cloud.firestore` in `audio-projects-9ccc3`. Always use
`--only firestore:rules` so a rules deploy does not publish unrelated Firebase resources.

## Verifying production

After a rules deploy, verify the behavior against `audio-projects-9ccc3` (the **Rules Playground**
in Firebase Console can simulate unauthenticated and authenticated requests without changing data):

1. **Anonymous read:** open the deployed app signed out and confirm the tube catalog loads, or send an unauthenticated `GET` to `https://firestore.googleapis.com/v1/projects/audio-projects-9ccc3/databases/(default)/documents/tubes?key=<web-api-key>` and confirm it succeeds.
2. **Owner create/update/delete:** sign in as user A, create a tube, edit it, and delete it.
3. **Non-owner denial:** sign in as user B, confirm the tube's edit/delete actions are unavailable in the UI, and confirm a direct update or delete attempt is denied.
4. **Ownership transfer denial:** as the owner, confirm an update that changes `owner` to another UID is denied.
5. **Field validation:** confirm create/update with an empty name or an unsupported `type` is denied.
6. **Legacy documents:** confirm a document without `owner` is readable but update/delete attempts are denied (see below).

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

- anonymous users can read but cannot create, update, or delete;
- users cannot create a tube under another user's identity or with invalid fields;
- owners can update and delete their tubes but cannot set invalid fields;
- non-owners cannot update or delete;
- ownership cannot be transferred;
- legacy ownerless documents are readable but cannot be updated or deleted.

## Legacy documents

Documents created before these rules existed may not have an `owner` field. Those documents are
**explicitly accepted as read-only**: they remain publicly readable, and no client can update or
delete them because ownership checks fail when `owner` is missing.

If ownership of a legacy document must be restored, set `owner` to the intended user's UID with the
Firebase Console (**Firestore Database → data → `tubes/<document>` → add field `owner`**) or the
Admin SDK:

```js
await admin.firestore().doc('tubes/<tubeId>').update({ owner: '<user-uid>' });
```

Find the UID under **Firebase Console → Authentication → Users**. Admin SDK writes bypass security
rules, so run them only with trusted credentials; after setting `owner`, verify the owner can edit
and delete the document in the app.

## Notes

- `firebase.json` contains the local emulator ports used by the test script.
- The public Firebase web config in `src/environments/` is not a secret. Restrict the API key in
  Google Cloud Console, and consider enabling Firebase App Check before exposing write operations.
