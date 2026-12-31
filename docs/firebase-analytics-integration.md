# Firebase Analytics Integration

This document describes the Firebase Analytics integration in the TubeModels application, including how initialization is guarded and exactly what data is sent.

## Overview

Firebase Analytics records product usage events in production builds. The integration is optional: it must never prevent the application from starting or a user action from completing.

Analytics is disabled in development builds (`environment.production = false`). In development, `AnalyticsService` only logs calls to the browser console with the prefix `[Analytics - Dev Mode]`; it does not check browser support, resolve the Firebase Analytics provider, or send data.

In production, analytics follows this path:

1. `src/app/app.config.ts` registers `provideAnalytics(() => getAnalytics())` only when `environment.production` is true.
2. `AnalyticsService` starts a background `isSupported()` check from `@angular/fire/analytics`.
3. If the check resolves false, rejects, or the provider cannot initialize, analytics stays disabled and the application continues normally. Provider resolution is attempted only after support is confirmed, so an unsupported or blocked browser does not crash startup.
4. If support is confirmed, the lazy `Analytics` provider is resolved. Events and user calls made before initialization finishes are queued and delivered in order once initialization completes; if analytics remains unavailable they become no-ops.
5. SDK errors are caught and logged without propagating to the caller.

`isSupported()` checks for browser-extension environments, enabled cookies, IndexedDB availability, and the ability to open IndexedDB in the current context. Private browsing modes or blocked storage can therefore disable analytics without affecting the app.

## Setup

### Firebase Console configuration

1. Go to [Firebase Console](https://console.firebase.google.com/).
2. Select the project and enable **Google Analytics** under **Project Settings → Integrations** if it is not already enabled.
3. Copy the web app **Measurement ID** (`G-XXXXXXXXXX`).

### Environment configuration

The Firebase web configuration lives in `src/environments/environment.ts` (development) and `src/environments/environment.prod.ts` (production). The web configuration is public client configuration, not a secret. `measurementId` is required for Analytics to work; the production build replaces `environment.ts` with `environment.prod.ts` via `angular.json`.

Analytics remains disabled in development even when `measurementId` is present because `environment.production` is false.

### Dependencies

Firebase Analytics is provided by the existing `@angular/fire` and `firebase` dependencies. No additional package is required.

## Architecture

### `AnalyticsService`

`src/app/services/analytics.service.ts` is the only application code that calls Firebase Analytics. It exposes typed event helpers, user ID handling, and user property handling.

The service obtains configuration and SDK functions through the `ANALYTICS_RUNTIME` injection token. The default factory binds:

- `production: environment.production`;
- Firebase `isSupported`;
- Firebase `logEvent`, `setUserId`, and `setUserProperties`.

The token keeps the production gate in one place and allows unit tests to exercise production behavior without changing the compile-time environment.

### App configuration

`src/app/app.config.ts` provides AngularFire Analytics only in production:

```typescript
import { provideAnalytics, getAnalytics } from '@angular/fire/analytics';

providers: [
    // ... other providers
    ...(environment.production ? [provideAnalytics(() => getAnalytics())] : [])
]
```

The provider is lazy: it is resolved by `AnalyticsService` only after `isSupported()` resolves true. Do not inject `Analytics` directly in components or services, because that bypasses the support guard.

## Logged data

### Custom events currently sent

These events have call sites in the application today:

| Event | Parameters | Call site | Purpose |
| --- | --- | --- | --- |
| `tube_view` | `tube_id` | `TubeComponent.loadTube` in `src/app/components/tube.component.ts` | Count tube views; `tube_id` is the Firestore document ID |
| `tube_upload` | `file_type`, `tube_type` | `TubeComponent.uploadFiles`, `TubeComponent.onUTracerFileImported`, and `TubeComponent.importTubeJson` | Track file uploads, uTracer imports, and `.json` backup imports by extension/file type and tube type |
| `parameter_calculation` | `model_type`, `tube_type` | `TubeComponent` model calculation handlers | Track which model type is calculated |
| `plot_generation` | `plot_type`, `tube_type` | `TubeComponent` plot handler | Track measurement plot types |
| `tube_save` | `tube_id`, `is_update` | `TubeComponent.saveTube` | Track successful creates and updates |
| `login` | `method` | `AuthService.signInWithGoogle` | Track successful sign-in method |
| `sign_up` | `method` | `AuthService.signInWithGoogle` | Track successful new-account sign-up method |

`tube_view` deliberately does **not** include `tube_name`. Tube names are user-supplied text and could contain personal or private information.

### Service methods without current call sites

`AnalyticsService` also provides these methods for future use. They are not called anywhere in the application today and therefore do not send data:

| Method | Event | Parameters | Notes |
| --- | --- | --- | --- |
| `logTubeShare(tubeId)` | `tube_share` | `tube_id` | Public Firestore document ID only |
| `logTubeSearch(resultsCount)` | `tube_search` | `results_count` | Deliberately excludes the raw search query |
| `logOptimization(algorithmType, convergence, iterations)` | `optimization_complete` | `algorithm_type`, `convergence`, `iterations` | Algorithm outcome only |
| `setUserProperties(properties)` | not an event | caller-provided properties | Do not pass personal data |

### User ID

When a user is signed in, `AuthService` calls `analyticsService.setUserId(user.uid)` with the Firebase Auth UID. The UID is a pseudonymous identifier linked to the user's Google account, not anonymous data. On sign-out, `AuthService` calls `setUserId(null)`, which clears the Analytics user ID so later events are not attributed to the previous account.

### Automatically collected data

Firebase Analytics and Google Analytics also collect data independently of the custom events above, including page views, session and engagement metrics, device/browser information, approximate location derived from IP address, and cookies or first-party identifiers used to distinguish sessions. See the Firebase and Google Analytics documentation for the complete current list. The application does not configure consent mode, disable automatic collection, or send measurement files, tube parameters, email addresses, or datasheet URLs to Analytics.

### Contributor privacy rules

When adding or changing analytics code:

- do not send free-text search queries, tube names, comments, email addresses, display names, file contents, measurement values, datasheet URLs, or other user-supplied text;
- use stable, low-cardinality identifiers such as model type, tube type, file extension, or the public Firestore `tube_id`;
- add every new event and parameter to the table in this document and update the service tests;
- keep the `environment.production` gate in place and keep production-only calls out of development;
- update `docs/firebase-analytics-quick-start.md` when public examples change.

## Usage

Inject the service through Angular dependency injection:

```typescript
import { inject } from '@angular/core';
import { AnalyticsService } from './services/analytics.service';

export class MyComponent {
    private analyticsService = inject(AnalyticsService);
}
```

### Tracking common events

```typescript
this.analyticsService.logTubeView(tubeId);
this.analyticsService.logTubeUpload('.utd', 'triode');
this.analyticsService.logParameterCalculation('norman-koren-triode', 'triode');
this.analyticsService.logPlotGeneration('characteristic_curve', 'pentode');
this.analyticsService.logTubeSave(tubeId, isUpdate);
this.analyticsService.logTubeSearch(resultsCount);
this.analyticsService.logOptimization('powell', true, 100);
this.analyticsService.logLogin('google');
this.analyticsService.logSignUp('google');
```

### Custom events

```typescript
this.analyticsService.logEvent('custom_event_name', {
    param1: 'value1',
    param2: 'value2'
});
```

Custom events must follow the same privacy rules as built-in events.

### User identification

```typescript
this.analyticsService.setUserId(user.uid);
this.analyticsService.setUserId(null);
```

Setting `null` clears the current Analytics user ID. Avoid user properties that contain personal data:

```typescript
this.analyticsService.setUserProperties({
    userType: 'premium'
});
```

## Development and debugging

### Development mode

`npm start` uses `environment.ts`, where `production` is `false`. In development:

- `AnalyticsService` logs calls with `[Analytics - Dev Mode]` instead of sending them;
- `isSupported()` is not called;
- the Firebase Analytics provider is not registered and no data is sent.

Example output:

```text
[Analytics - Dev Mode] tube_view {tube_id: "abc123"}
[Analytics - Dev Mode] setUserId: user_xyz
```

### Production mode

The production build (`npm run build`) uses `environment.prod.ts`. To test production behavior locally, temporarily set `production: true` in `environment.ts`, but do not commit that change. If the browser blocks cookies or IndexedDB, analytics should quietly stay disabled while the app remains usable.

### DebugView

Use the Chrome Google Analytics Debugger extension or open DevTools to confirm events. Events can also be inspected in Firebase Console → Analytics → DebugView. Standard reports may take up to 24 hours to update.

## Privacy and compliance

- **Data sent to Google:** the custom events listed above, the Firebase Auth UID when signed in, and automatically collected Google Analytics data described in the section above.
- **Data not sent:** free-text search queries, tube names, user comments, email addresses, display names, uploaded file contents, tube measurement data, datasheet URLs, and user properties (none are currently set).
- **Public tube IDs:** `tube_id` is a Firestore document ID. Tube documents, including their `owner` field, are publicly readable according to `firestore.rules` and `docs/firestore-security.md`, so a tube ID is public data rather than a private identifier. Combining it with the user ID can link a user to a tube they created; this is documented here for transparency.
- **Retention and consent:** the application does not currently show a cookie/consent banner, does not expose an analytics opt-out control, and does not configure consent mode or retention in code. Those are product/legal decisions configured in Google Analytics or added as a future feature; this document does not claim legal compliance.
- **Opt-out behavior:** users can block Analytics with browser cookie/storage controls, private browsing, or tracker blockers. Calling `setAnalyticsCollectionEnabled(analytics, false)` from `@angular/fire/analytics` is possible only where an Analytics instance exists and is not currently wired into the UI.

## Testing

Unit tests for `AnalyticsService` live in `src/app/services/analytics.service.spec.ts`. They cover:

- development console logging without provider initialization;
- production initialization when `isSupported()` is false, rejected, or the provider fails;
- lazy provider resolution and event/user method delegation;
- queued calls, SDK error handling, user ID clearing on sign-out, and payloads without tube names or search terms.

Run the unit tests with:

```bash
npm test -- --watch=false --browsers=ChromeHeadlessCI
```

## Troubleshooting

### Events not appearing

1. Confirm the build is production (`environment.production` must be true) and the Measurement ID is configured.
2. Confirm Google Analytics is enabled in the Firebase project.
3. Check that the browser allows cookies and IndexedDB; `isSupported()` returns false in unsupported or blocked contexts, and analytics is intentionally disabled then.
4. Check the browser console for initialization or SDK errors; analytics errors are logged but never break the app.
5. Use DebugView and wait up to 24 hours for standard reports.

### Missing Measurement ID

If Firebase reports a missing `measurementId`, add the web app Measurement ID to both environment files. The registration remains production-only.

## Resources

- [Firebase Analytics Documentation](https://firebase.google.com/docs/analytics)
- [Firebase Web Get Started](https://firebase.google.com/docs/analytics/get-started?platform=web)
- [AngularFire Analytics Guide](https://github.com/angular/angularfire/blob/master/docs/analytics/getting-started.md)
- [Google Analytics Events Reference](https://support.google.com/analytics/answer/9267735)
- [Firestore Security Documentation](firestore-security.md)
