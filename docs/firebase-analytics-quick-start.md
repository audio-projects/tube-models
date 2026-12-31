# Firebase Analytics - Quick Integration Guide

## Development mode

**Analytics is disabled in development** (`npm start`, `environment.production = false`). `AnalyticsService` logs calls to the console with the `[Analytics - Dev Mode]` prefix instead of contacting Firebase. It does not check browser support or resolve the Analytics provider.

In production, the provider is registered only when `environment.production` is true. `AnalyticsService` checks `isSupported()` before resolving the lazy provider; unsupported browsers, private contexts, blocked storage, and provider failures leave analytics disabled without breaking app startup. See `docs/firebase-analytics-integration.md` for the complete initialization and privacy documentation.

## Quick start

### 1. Get the Measurement ID

```text
Firebase Console → Project Settings → Your apps → Web app config
Look for: measurementId: "G-XXXXXXXXXX"
```

### 2. Check environment files

Configure `measurementId` in `src/environments/environment.ts` and `src/environments/environment.prod.ts` if it is not already present. The Firebase web configuration is public client configuration, not a secret.

### 3. Inject AnalyticsService

```typescript
import { inject } from '@angular/core';
import { AnalyticsService } from '../services/analytics.service';

export class YourComponent {
    private analytics = inject(AnalyticsService);
}
```

## Common usage patterns

### Track tube views

```typescript
this.analytics.logTubeView(tubeId);
```

### Track file uploads

```typescript
this.analytics.logTubeUpload('.utd', 'triode');
```

### Track calculations

```typescript
this.analytics.logParameterCalculation('norman-koren-triode', 'triode');
```

### Track plot generation

```typescript
this.analytics.logPlotGeneration('characteristic_curve', 'pentode');
```

### Track save operations

```typescript
this.analytics.logTubeSave(tubeId, isUpdate);
```

### Track search/filter activity

```typescript
this.analytics.logTubeSearch(resultsCount);
```

Only the result count is sent; do not pass the raw search query.

### Track optimization

```typescript
this.analytics.logOptimization('powell', converged, iterations);
```

### Custom events

```typescript
this.analytics.logEvent('custom_event', {
    param1: 'value1',
    param2: 'value2'
});
```

Do not include user-supplied free text, tube names, search queries, email addresses, comments, file contents, or measurement values in event parameters. Add any new event and its parameters to `docs/firebase-analytics-integration.md`.

## Testing and debugging

### Browser console

In development, events appear with the `[Analytics - Dev Mode]` prefix. In a production build, use the Chrome Google Analytics Debugger extension for DebugView output.

### Firebase Console

```text
Firebase Console → Analytics → DebugView
```

DebugView events appear within minutes; standard reports can take up to 24 hours.

## Integration checklist

- [ ] Get the Measurement ID from Firebase Console
- [ ] Verify the Measurement ID is present in both environment files
- [ ] Verify Analytics is enabled in Firebase Console
- [ ] Keep the `environment.production` gate and lazy `isSupported()` guard intact
- [ ] Add new events only with low-cardinality, non-PII parameters and document them
- [ ] Test in DebugView
- [ ] Verify events in the Analytics dashboard (up to 24-hour delay)

## Already integrated

- Authentication tracking (`login`, `sign_up`, and Firebase Auth user ID set/cleared on sign-out)
- Tube view, upload, save, plot generation, and parameter calculation events
- Production-only initialization with `isSupported()` fallback and development console logging

## References

- Full documentation: `docs/firebase-analytics-integration.md`
- Firestore access model: `docs/firestore-security.md`

## Help

**Events not appearing?**

1. Check that the build is production and the Measurement ID is configured.
2. Verify the browser supports cookies and IndexedDB; analytics is intentionally disabled otherwise.
3. Check the browser console for Analytics initialization errors.
4. Confirm events in DebugView and allow time for standard reports.

**Build errors about Analytics types?**

```bash
npm install
npm run build
```
