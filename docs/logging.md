# Logging

TubeModels keeps production consoles quiet by default. Application debug logging is routed through `LoggerService` and disabled unless the persisted `logging.debug` setting is enabled.

## Enabling Application Debug Logging

The setting is stored through `SettingsService` under the `logging.debug` key, which maps to `tube_models_logging.debug` in browser local storage. It defaults to `false` and has no UI toggle yet. To enable it for a session, set the value to JSON `true` and reload the page:

```js
localStorage.setItem('tube_models_logging.debug', 'true');
location.reload();
```

Disable it again with:

```js
localStorage.removeItem('tube_models_logging.debug');
location.reload();
```

`LoggerService` reads the setting when the service is created, so reload the page after changing it directly in local storage. Code can also use `loggerService.debugEnabled = true`, which persists the setting through `SettingsService`.

## What Uses Debug Logging

- Worker progress messages (`log` and `notification` payloads) from parameter estimation are forwarded through `LoggerService.debug`.
- Debug logs must not contain full tube, user, or measurement file objects. Log identifiers, names, counts, or other safe metadata instead.

## Error Logging

Real errors are always reported with `console.error` and are not gated by the debug setting. This keeps failures visible in production and during development.

## Related Logging Settings

- **uTracer serial protocol:** controlled separately by `utracer.debug` (`tube_models_utracer.debug`). See [uTracer Calibration Guide](utracer.md).
- **Firebase Analytics development mode:** logs to the console with the `[Analytics - Dev Mode]` prefix when `environment.production` is false. See [Firebase Analytics Integration](firebase-analytics-integration.md).
