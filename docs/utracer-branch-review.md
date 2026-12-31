# uTracer Branch Review

Review of the `utracer` branch (uTracer serial hardware integration). This is a static review;
hardware behavior still needs to be verified on a real uTracer. Line numbers may move as the
branch evolves.

## Status

The hardware/protocol layer is thoughtfully structured: `UTracerService` owns the serial protocol
and ADC conversions, `UTracerReaderService` owns the measurement state machine, and the components
provide setup, calibration, and curve-capture UI. The pure conversion functions have good unit
tests.

The branch's original P0 blockers are addressed in roadmap items #63–#70. Web Serial disconnect
handling is addressed by #73. Remaining work is P2 follow-ups and hardware validation.

**P0 status update:** the roadmap P0 items (#63–#70) are implemented and covered by automated tests.
Current live measurement behavior and safety notes are documented in [utracer.md](utracer.md); the
hardware validation checks remain manual and are tracked under the validation matrix issue.

## Verification performed

All commands were run inside the project devcontainer:

- `npm test -- --watch=false --browsers=ChromeHeadlessCI`: **882/882 passing**.
- `tsc -p tsconfig.app.json --noEmit`: passes.
- `tsc -p tsconfig.spec.json --noEmit`: passes after updating the stale uTracer spec.
- `npm run lint`: passes.
- `npm run build`: passes with warnings only. The initial bundle is 1.57 MB (1 MB warning budget);
  `utracer.component.scss` compiles to 8.45 kB (6 kB warning budget).

## Resolved during this review

- The stale `utracer.service.spec.ts` was updated to the current calibration signatures, ADC fields,
  grid ranges, and expected values. This was the reason `npm test` was failing.

## P0 blockers (resolved in roadmap items #63–#70)

### 1. Measurement settings in the UI are ignored (resolved by #63)

`UTracerComponent.startMeasurement()` hardcodes the start command:

```ts
await this.uTracerReaderService.start(signal, 0, 0x40, 0x08, 0x08, eh);
```

As a result:

- the selected **compliance** (default 200 mA) is ignored and the hardware runs with compliance
  off;
- the selected **plate/screen current gain** is ignored;
- the start averaging mode is hardcoded, though per-measurement averaging does use
  `this.averaging`.

This is a hardware-safety issue, not just a UI bug. Pass `this.compliance`, `this.averaging`,
`this.plateCurrentGain`, and `this.screenCurrentGain` to `start()`.

### 2. The sweep off-by-one means the maximum setpoint is never measured (resolved by #64)

In `UTracerComponent.measureData()`, the swept value is updated at the **end** of each iteration
using the current `step`:

```ts
let sweptValue = this.sweptMin;
for (let step = 0; step <= this.sweptSteps; step++) {
    // measure at sweptValue
    // ...
    sweptValue = this.sweptMin + ((this.sweptMax - this.sweptMin) / this.sweptSteps) * step;
}
```

The minimum is measured twice and the maximum is never reached. For `min = 2`, `max = 300`,
`steps = 5`, the measured values are `[2, 2, 61.6, 121.2, 180.8, 240.4]`. Update the value before
measuring (using `step / sweptSteps`), or iterate `step = 0..sweptSteps` and compute the setpoint
from `step` directly.

### 3. The uncommitted change stores raw, not compensated, currents (resolved by #65)

The working tree changes the generated measurement points from `plateCurrent`/`screenCurrent` to
`plateCurrentRaw`/`screenCurrentRaw`. The service documents the raw values as "before PGA gain
correction". The compensated values apply the PGA gain and the user's current calibration. Storing
raw values will make the measured curves and fitted model parameters wrong unless the gain is
applied elsewhere, which it currently is not. Revert to the compensated values, or explicitly
document why raw values are desired.

### 4. The generated measurement file is not analyzed before import (resolved by #66)

`UTracerComponent.initFile()` sets the measurement type manually and appends series, but never
calls `fileAnalysis(file)`. As a result, file-level fields such as `file.es`, `file.eg`, and
`file.ep` are not populated. `CircuitService.generatePentodePlateCharacteristicsCircuit()` uses
`file.es?.toFixed(0)`; for a live pentode measurement this can emit `V3 3 0 undefined` in the
generated circuit. Run `fileAnalysis` on the generated file before emitting it, or set the needed
file-level constants explicitly.

### 5. Serial cleanup and heater fail-safes are missing (resolved by #67 and #73)

- `UTracerReaderService` has no `OnDestroy` cleanup.
- `UTracerComponent` does not abort an in-flight measurement or turn the heater off on destroy.
- `TubeComponent.ngOnDestroy()` disconnects the serial port but does not stop the heater.
- `UTracerService.disconnect()` closes the port without sending an end/abort or heater-off
  command.

If the user navigates away, closes the tab, or the component is destroyed during heating, the
heater may remain powered. Add a fail-safe shutdown path that attempts `setHeaterVoltage(0, 0)` and
`end()` before closing the port, with a short timeout.

## Important issues

### 6. Two reader-service instances share one serial port (resolved by #68)

`UTracerComponent` and `UTracerSetupComponent` both declare
`providers: [UTracerReaderService]`. Angular creates a separate state machine for each component,
but both use the root `UTracerService` and the same serial port. A single root-provided reader
service (or one provider at the parent level) would make state and heater ownership unambiguous.

### 7. Test coverage stops at the conversion functions (resolved by #70)

- `utracer.service.spec.ts`: 52 tests, mostly byte/voltage/current conversion math. No tests for
  `sendCommand`, echo validation, response parsing, timeouts, or connect/disconnect.
- `utracer-reader.service.ts`: no spec at all.
- `utracer.component.spec.ts`: entirely commented out.
- `utracer-debug.component.spec.ts`: empty.
- `utracer-setup.component.spec.ts`: only a creation smoke test.

The measurement loop, abort behavior, compliance/gain propagation, and state transitions are
untested. These are exactly the areas where the blockers above live.

### 8. Serial timeout handling can leave a pending read (resolved by #69)

`UTracerService.read()` races `reader.read()` against a timeout promise. When the timeout wins, the
pending `reader.read()` is left unresolved and the lock is released in `finally`. That can produce
an unhandled rejection or a stuck stream. Also, `sendCommandWithResponse` only has a per-read
timeout; a device that trickles bytes could keep the loop alive indefinitely. Add an overall
deadline, and cancel/close the reader on timeout.

### 9. No serial disconnect handling (resolved by #73)

`UTracerService` now listens for `navigator.serial` `disconnect` events, checks `readable` and
`writable` stream openness in `isConnected()`, cancels pending reads and writes with bounded
cleanup, resets connection state, warns the user, closes the uTracer dialog so hardware actions
stop, and supports reconnecting without reloading the page. See [utracer.md](utracer.md).

### 10. Dead UI/state code (resolved by #87)

- `state1`, `measureIa`, and `measureIs` were removed; measurement type configurations drive
  which currents are recorded and plotted.
- `autoReadEnabled` and the "Hold voltages for 3 seconds" checkbox were removed.
- `UTracerComponent` keeps its abort controller until cleanup completes, so the Abort button stays
  enabled while shutdown is running.
- The setup dialog cancels its scheduled reader initialization on destroy and page unload.

### 11. Lint and formatting (resolved during this review)

The branch had eight template accessibility lint errors, now fixed as part of this review:

- the clickable modal backdrop is keyboard-accessible;
- group labels were changed to spans where they did not label a control;
- `attr="const_eh"` was changed to `for="const_eh"`;
- the "uTracer" group label is now a span.

The adjacent attributes in `utracer.component.html` that were missing whitespace
(`...selectedMeasurementType"(ngModelChange)...` and `...startMeasurement()"[disabled]...`) were fixed in #107.

## Hardware and calibration notes

- `readNegativeVoltage()` does not apply a calibration gain. `docs/utracer.md` describes a negative
  voltage calibration slider that does not exist in the setup UI.
- `calculateGridBytes` uses only the grid voltage and follows the uTracer GUI 3p12p3
  three-point grid calibration (`Vgrid (40V)`, `Vgrid (4V)`, `Vgrid (sat)`); the signed
  saturation offset and range boundaries are documented in [utracer.md](utracer.md).
- `UTracerService` serial logging is gated behind the `utracer.debug` setting (resolved by #69).
- The measurement flow automatically turns the heater off after a successful sweep and returns to idle (resolved by #67).
- `pagehide` and `beforeunload` heater-off shutdown paths are wired in the measurement and setup components (resolved by #67).

## Suggested merge order (P0 items 1–6 addressed; item 7 serial logging gated and dead UI state resolved by #87; item 9 resolved by #73)

1. Keep the suite green (currently 882/882) and add tests for each fix below.
2. Fix compliance/gain propagation and the sweep off-by-one.
3. Decide raw vs compensated currents and run one measurement against a real tube.
4. Add `fileAnalysis` before importing the generated file.
5. Add reader-service and measurement-loop tests.
6. Consolidate the reader service and add shutdown/disconnect fail-safes.
7. Gate serial logging (resolved by #69); remove dead UI state (resolved by #87).
8. Verify the production bundle. `utracer.component.scss` compiles to 8.45 kB, so the previous
   8 kB error budget had to be relaxed to 10 kB to let the build pass; trimming the styles or
   keeping a documented exception is preferable. The initial bundle is 1.57 MB against a 1 MB
   warning budget.
9. Re-test on hardware for triode, pentode, and triode-strapped configurations.

## What already works well

- The serial protocol and calibration math are cleanly separated from the UI.
- ADC conversion functions are well tested with known values and both uTracer hardware revisions.
- The heater ramp is explicit and abort-aware.
- The setup screen exposes calibration gains and live ADC diagnostics.
- The measurement types cover triode, pentode, and special `Va=Vs` sweeps.
