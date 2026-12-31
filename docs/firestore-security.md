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

## Schema validation and limits

The rules validate the stored tube document in addition to ownership. Required fields are a
non-empty `name` (trimmed, at most 200 characters), a non-empty `owner`, a supported `type`
(`Triode`, `Pentode`, or `Tetrode`), and `files` as a list of at most 20 entries. Unknown top-level
fields are rejected.

Optional fields are validated when present: `manufacturer` (string, at most 200 characters),
`comments` (string, at most 10,000 characters), `lastUpdatedOn` (string, at most 32 characters),
`datasheetUrl` (empty or an `https://` URL of at most 2,048 characters with no whitespace), every
electrical and capacitance specification as a number, and every model parameter object (`mu`, `ex`,
`kg1`, `kg2`, `kp`, `kvb`, `a`, `alphaS`, `beta`, `s`, `alphaP`, `lambda`, `v`, `w`, `rmse` as
numbers, `secondaryEmission` as a boolean, and `calculatedOn` as a string). Unknown model parameter
fields are rejected.

Firestore rules cannot iterate over nested lists or measure the serialized size of a document. The
rules therefore enforce the top-level schema, string lengths, and the `files` count limit, while
the Angular client (`src/app/services/tube-validation.ts`) validates the nested `files`/`series`/
`points` shape, limits the total to 20,000 measurement points, and rejects payloads over 900,000
serialized JSON bytes with a clear error toast before saving. Firestore's 1 MiB document limit
remains the server-side backstop for direct writes that bypass the client. `FirebaseTubeService`
runs the same validation and throws the same messages for programmatic callers.

## Datasheet URLs

The optional `datasheetUrl` field on a tube is user-controlled data, so both the client and the
Firestore rules require `https://` URLs. Blank values are treated as absent, and other schemes
(such as `http:`, `javascript:`, and `data:`), relative URLs, whitespace-only values, and malformed
values are rejected with an error toast or rule denial. The client validates the URL before saving
and before opening it from the tube editor. A stored unsafe or `http:` URL is never followed;
opening it is rejected with an error toast, and saving a tube that still contains one is rejected
until the URL is corrected to `https://` or cleared. External datasheet links are opened with
`window.open(..., '_blank', 'noopener,noreferrer')` so the new page cannot access `window.opener`
and no referrer is sent.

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

## API key restrictions

The Firebase web config in `src/environments/` is public client configuration, not a secret. The
browser API key (`AIza...`) identifies the Firebase project but does not authorize writes by itself;
Firestore rules remain the access-control boundary. Restrict the key in Google Cloud Console to
reduce abuse of the project's Firebase quota:

1. Open **Google Cloud Console → APIs & Services → Credentials** for the Firebase project and select
   the browser API key used in `src/environments/environment.ts` and
   `src/environments/environment.prod.ts`.
2. Under **Application restrictions**, choose **HTTP referrers (websites)** and add the production
   origin (`https://audio-projects.github.io/tube-models/*`) plus any local development origins
   such as `http://localhost:4200/*` if local development uses the same key.
3. Under **API restrictions**, restrict the key to the APIs used by the web app: **Identity Toolkit
   API** (Firebase Auth), **Cloud Firestore API**, **Firebase Installations API**, and the Google
   Analytics APIs required by the configured `measurementId` when Analytics is enabled.
4. Save the changes and verify sign-in, catalog reads, tube saves, and analytics in a deployed
   build. Firebase Authentication and Firestore requests from disallowed origins should be
   rejected with an API key restriction error.

API key restrictions are an operational Console setting; this repository does not apply them
automatically. Audio-projects' deployed GitHub Pages origin and localhost development origin must
be kept in sync with the referrer list.

## App Check decision

Firebase App Check was evaluated for tube write endpoints (`tubes` create, update, and delete).
**Decision: deferred; App Check is not enabled or enforced in this issue.** Writes remain protected
by Firebase Authentication, the `owner == request.auth.uid` rule, owner-only update/delete rules,
the schema validation above, and API key restrictions. The public catalog read remains intentionally
accessible to anonymous visitors. App Check would add defense-in-depth against scripted clients
using the public web API key, but enforcing it now would add a reCAPTCHA registration and site-key
dependency to local development and CI emulator tests.

If abuse is observed, adopt App Check in this order:

1. Register the web app with a reCAPTCHA Enterprise (or v3) provider in **Firebase Console → App
   Check** and store the site key in the environment configuration.
2. Add `provideAppCheck` / `initializeAppCheck` wiring in `src/app/app.config.ts` and configure debug
   tokens for local development, emulator tests, and CI.
3. Monitor App Check metrics in Firebase Console while requests are unenforced.
4. Enable **Enforce App Check** for Cloud Firestore in Firebase Console (this is a service-level
   setting, not a security-rules condition) once valid clients are consistently presenting tokens.

## Verifying production

After a rules deploy, verify the behavior against `audio-projects-9ccc3` (the **Rules Playground**
in Firebase Console can simulate unauthenticated and authenticated requests without changing data):

1. **Anonymous read:** open the deployed app signed out and confirm the tube catalog loads, or send an unauthenticated `GET` to `https://firestore.googleapis.com/v1/projects/audio-projects-9ccc3/databases/(default)/documents/tubes?key=<web-api-key>` and confirm it succeeds.
2. **Owner create/update/delete:** sign in as user A, create a tube, edit it, and delete it.
3. **Non-owner denial:** sign in as user B, confirm the tube's edit/delete actions are unavailable in the UI, and confirm a direct update or delete attempt is denied.
4. **Ownership transfer denial:** as the owner, confirm an update that changes `owner` to another UID is denied.
5. **Field validation:** confirm create/update with an empty or whitespace-only name, an unsupported `type`, a non-numeric specification, an HTTP or unsafe `datasheetUrl`, an unknown field, or more than 20 files is denied.
6. **Client size feedback:** attempt to save a tube whose nested files exceed the point or serialized-byte limits and confirm the UI rejects it with a clear toast before calling Firebase.
7. **Legacy documents:** confirm a document without `owner` is readable but update/delete attempts are denied (see below).

## Running the emulator tests

Prerequisites: Node.js 22+, Java 25+ (required by the Firestore emulator), and port 8080 free.
The tests live in `test/firestore-rules.test.mjs` and use `@firebase/rules-unit-testing` and `firebase-tools`, which are declared as devDependencies and pinned in `package-lock.json`.

```bash
# install the project dependencies, including the rules test tooling
npm ci --legacy-peer-deps

# start the Firestore emulator, run the tests, and shut it down
npm run test:rules
```

The script runs the locally installed Firebase CLI against a demo project, so no Firebase login or separate package install is required; the Firestore emulator JAR is downloaded automatically on first use. The `firestore-rules` job in `.github/workflows/default.yml` runs the same command in CI with Java 25. The checks confirm that:

- anonymous users can read but cannot create, update, or delete;
- users cannot create a tube under another user's identity or with invalid fields, including invalid types, oversized strings, unknown fields, unsafe or `http:` datasheet URLs, invalid specifications or model parameters, and more than 20 files;
- valid full tube documents and boundary values are accepted;
- owners can update and delete their tubes but cannot set invalid fields;
- non-owners cannot update or delete;
- ownership cannot be transferred;
- legacy ownerless documents are readable but cannot be updated or deleted.

## Legacy documents

Documents created before these rules existed may not have an `owner` field. Those documents are
**explicitly accepted as read-only**: they remain publicly readable, and no client can update or
delete them because ownership checks fail when `owner` is missing.

Because the rules now validate the full stored schema, an owned document that contains missing,
unknown, or invalid fields (including an `http:` `datasheetUrl`) may also fail validation when its
owner tries to update it. Correct the offending fields in the Firebase Console before updating the
document from the app.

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
- The public Firebase web config in `src/environments/` is not a secret. Keep the browser API key
  restricted in Google Cloud Console (see **API key restrictions**) and revisit App Check
  enforcement if write abuse appears (see **App Check decision**).
