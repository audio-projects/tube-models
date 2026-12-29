# AGENTS.md

TubeModels is an Angular web application for vacuum tube (electron tube) mathematical modeling, characteristic analysis, and SPICE model generation.
This document is the agent contract for this repository. Everything here is mandatory.

## Language

- All code style rules live in `eslint.config.js`, `.editorconfig`, and `.prettierrc`; `eslint.config.js` is the enforcement gate
- Preserve existing architecture unless explicitly requested
- TypeScript strict mode is enabled (`strict`, `noImplicitOverride`, `noPropertyAccessFromIndexSignature`, `noImplicitReturns`, `noFallthroughCasesInSwitch`); fix type errors instead of widening types, disabling checks, or adding `any`
- The application uses standalone Angular components; keep components standalone and declare their dependencies in `imports`
- Keep the existing Bootstrap 5, Bootstrap Icons, Chart.js, mathjs, and Firebase integrations; do not introduce a competing library without a documented need

## Code Style

- Indentation: 4 spaces for `.ts` and `.html`; 2 spaces for `.json`, `.scss`, and other files; no tabs
- Braces: Stroustrup style — `else`, `catch`, and `finally` start on a new line after the closing brace; single-line bodies are allowed
- Semicolons: always
- Quotes: single quotes in TypeScript
- Spacing: no space before commas or colons, one space after; one space before blocks and around infix operators
- Whitespace: no trailing spaces; every file ends with a newline
- Line length: no hard limit; never wrap statements or comments mechanically — keep them on one physical line however long they get
- Blank lines: follow the `padding-line-between-statements` rule in `eslint.config.js`
- Angular selectors: component selectors use the `app-` prefix in kebab-case; directive selectors use the `app` prefix in camelCase
- Templates: keep templates accessible; `npm run lint` applies the Angular template and accessibility rules to `src/**/*.html`
- Comments:
  - Place comments above the code they describe, never inline
  - Format `// comment text`: lowercase start, action-oriented, no trailing period
  - One short line per comment; never a paragraph of consecutive comment lines
  - Never wrap a comment; it stays on one physical line however long it gets
  - Every non-trivial statement gets its own comment line above it, including statements inside `if` blocks, loops, and other control structures
  - Function documentation belongs above the declaration; statements inside a function carry comments describing what they do
  - No consecutive comment blocks in a file a change touches; when a test marker is followed by an explanation, only the `// arrange` / `// act` / `// assert` marker stays
- `npm run lint` is the formatting gate; `.vscode` uses ESLint as the formatter. Do not reformat untouched files.

## File Naming Convention

- Angular components live in `src/app/components/` as `<name>.component.ts` with co-located `<name>.component.html`, `<name>.component.scss`, and `<name>.component.spec.ts`
- Services live in `src/app/services/`; class services use `<name>.service.ts` and functional helpers keep their existing names (for example `file-parser-service.ts`)
- Web workers live in `src/app/workers/` as `<name>.worker.ts`; `tsconfig.worker.json` includes only `src/app/workers/*.worker.ts`
- Unit tests are co-located as `<name>.spec.ts`; Firestore rules tests live in `test/` as `<name>.test.mjs`
- Model, algorithm, and estimate files live beside their co-located specs under `src/app/workers/models/`, `src/app/workers/algorithms/`, and `src/app/workers/estimates/`
- File names are kebab-case before the type suffix; never introduce a new naming pattern
- A rename updates every import, worker URL, Angular config, and test reference in the same change

## Source of Truth

- [`README.md`](README.md) and the pages under [`docs/`](docs/) are the reference for the mathematical models, estimation procedures, and expected behavior
- [`firestore.rules`](firestore.rules) is the access-control contract; [`docs/firestore-security.md`](docs/firestore-security.md) explains it
- [`eslint.config.js`](eslint.config.js) and [`.editorconfig`](.editorconfig) define formatting; [`angular.json`](angular.json), [`tsconfig.json`](tsconfig.json), and [`package.json`](package.json) define builds, tests, and commands
- [`src/app/files.ts`](src/app/files.ts) (`Point`, `Series`, `File`) and [`src/app/components/tube-information.ts`](src/app/components/tube-information.ts) (`TubeInformation` and the model parameter sets) are the shared data contracts
- Preserve the existing module boundaries and data flow unless explicitly requested
- Reference the affected `docs/` page or contract in commit messages, code comments, and reviews when a decision depends on a model equation or estimation rule

## Non-negotiable Boundaries

Violating any of these is a defect, not a style issue.

- **Firestore rules are the security boundary**: `firestore.rules` enforces public read, authenticated create with `owner == request.auth.uid`, owner-only update/delete, and no ownership transfer. Angular checks in `FirebaseTubeService` and `TubeComponent` are only user-experience guards. A rule change updates `test/firestore-rules.test.mjs` and `docs/firestore-security.md` in the same change.
- **Heavy computation runs in Web Workers**: parameter estimation and optimization belong in `src/app/workers/*.worker.ts` and must never run on the UI thread.
- **Worker message protocol**: workers post `{ type: 'log', text }`, `{ type: 'parameters', parameters, rmse, calculatedOn }`, and `{ type: 'error', message }`. Keep every producer and consumer in sync.
- **Data contract names and units are stable**: `.utd` columns map to `Point` fields (`ip`/`is` in mA; `ep`/`eg`/`es`/`eh` in V), and `egOffset` is applied to grid voltages. Changing a field affects the parser, workers, persistence, and tests together.
- **Model math has one home**: tube model equations live in `src/app/workers/models/`, error functions in `*-error.ts`, estimation steps in `src/app/workers/estimates/`, and SPICE generation in `ModelService`. Never duplicate an equation in components or tests.
- **Analytics is production-only**: `AnalyticsService` is disabled in development; keep the `environment.production` gate.
- **No secrets**: the Firebase web config in `src/environments/` is public client configuration, not a secret; never commit credentials, tokens, or private keys.
- **Avoid unnecessary dependency coupling**: keep UI components, services, and pure model/algorithm code separated; rendering and model logic stay independent.

## Recovery Points

- **Treat failure as a possible outcome.** Check `git status --short` before a scripted rewrite, bulk rename, agent pass over many files, or any destructive operation.
- Do not overwrite or discard uncommitted work you did not create. Never run `git reset --hard`, `git clean -fd`, `git checkout -- .`, or `git stash` on work that belongs to someone else.
- **A commit is not a substitute for a recovery point.** Commit only when the user asks, or after the solution-approval gate of the `gh-issue` skill. For a risky single-tree rewrite, copy the tree outside the repository first.
- After a recovery or large operation, confirm with `git status --short` and `git diff` before continuing.

## Devcontainer

This project is developed inside the devcontainer defined in `.devcontainer/devcontainer.json`. All commands must be executed inside the container, never on the host.

- From a terminal inside the container (the workspace is mounted at `/workspaces/tube-models`), run commands directly.
- From the host, run commands through the Dev Containers CLI: `devcontainer exec --workspace-folder . <command>`; start the container first with `devcontainer up --workspace-folder .` if needed.
- The container sets `CHROME_BIN=/usr/bin/chromium`, and `.devcontainer/post-create.sh` installs `chromium` and `xvfb`; Karma tests use the `ChromeHeadlessCI` launcher.
- Do not run installs, builds, linters, tests, or generators on the host.

## Build & Unit Tests

- Build system: Angular CLI (`@angular/build`) driven by npm scripts in `package.json`
  - Install: `npm ci --legacy-peer-deps`
  - Dev server: `npm start` (binds `0.0.0.0:4200` for the forwarded port)
  - Build: `npm run build` (production by default; `npm run watch` for development watch)
  - Lint: `npm run lint`
  - Unit tests (Jasmine/Karma, headless Chromium): `npm test -- --watch=false --browsers=ChromeHeadlessCI`
  - Coverage: `npm test -- --watch=false --browsers=ChromeHeadlessCI --code-coverage` (HTML report under `coverage/tube-models/`)
- Dependencies: npm, pinned by `package-lock.json`; `.npmrc` sets `legacy-peer-deps=true`
- Firestore rules tests (`test/firestore-rules.test.mjs`) run against the Firestore emulator:
  - Prerequisites: Java 21+ and port 8080 free
  - Install the test helper without touching `package.json` or the lockfile: `npm install --no-save --package-lock=false @firebase/rules-unit-testing@^4.0.1`
  - Run: `npm run test:rules`
  - Run these whenever `firestore.rules` or Firebase access code changes
- Unit tests must be self-contained: no helper functions, no test utilities; test doubles are the only shared objects. The checked-in `.utd` measurement files under `src/test-assets/` are the allowed shared inputs.
- CI (`.github/workflows/default.yml`) runs the unit tests with coverage and then the production build; `.github/workflows/main.yml` runs tests and deploys `main` to GitHub Pages.
- All commands run inside the devcontainer.

## Workflow

Before editing:

1. Search for existing implementations
2. Understand ownership and lifetime: RxJS subscriptions and teardown, component lifecycle, Web Worker creation and termination, uTracer serial connection and heater state
3. Follow conventions in `eslint.config.js`, `.editorconfig`, and the surrounding code
4. Make minimal changes

**Documentation is mandatory for every feature.** Any change that adds or alters a feature must include a task that updates the affected documentation in the same change: the relevant page under `docs/` or `README.md`, and `docs/firestore-security.md` when the rules or access model change. A feature without its documentation task is incomplete, not a follow-up.

A model or estimation change is not complete without updating the math documentation that describes it and the tests that pin it.

After editing:

1. Build the project: `npm run build`
2. Fix compiler warnings and errors
3. Run the linter on all changed TypeScript and HTML files: `npm run lint`
4. Make every file you touch fully compliant with the Code Style and File Naming rules: the lint check covers whole files, not only the lines you changed, so fix any pre-existing violation in a file the change touches
5. Fix every consecutive comment line in the files you changed: one comment line above a statement, and when a test marker is followed by an explanation only the `// arrange` / `// act` / `// assert` marker stays
6. When touching `firestore.rules` or Firestore access code, run `npm run test:rules`
7. Summarize changed files
8. Do not execute unit tests unless explicitly asked

All commands run inside the devcontainer, as required under **Devcontainer**.

## GitHub Issues

- Use the `gh-issue` skill (`.opencode/skills/gh-issue/SKILL.md`) or the `/gh-issue <number>` command to implement an issue
- The skill has four user-owned gates: plan approval, branch choice, solution approval, and pull request. Never pass a gate on the user's behalf, and never read silence or a partial answer as approval
- The read-only reviewer for the solution gate lives at `.opencode/agents/reviewer.md`
- The skill is the executable form of this document; when they disagree, `AGENTS.md` wins and the skill is corrected

## Repository Layout

```text
src/
├── app/
│   ├── app.config.ts / app.routes.ts
│   ├── files.ts                    Point, Series, File measurement contracts
│   ├── components/                 Angular components (.ts/.html/.scss/.spec.ts), TubeInformation
│   ├── services/                   Firebase, auth, analytics, parsing, SPICE/circuit, uTracer, settings, toasts
│   └── workers/
│       ├── algorithms/             Powell, Levenberg-Marquardt, derivatives, THD, vector helpers
│       ├── estimates/              Parameter estimation steps and per-model estimators
│       ├── models/                 Tube model equations, error functions, parameter/result types
│       └── *.worker.ts             Optimization Web Workers
├── environments/                   Firebase configuration for development and production
├── test-assets/                    Checked-in .utd measurement files used by tests
├── index.html / main.ts / styles.scss
test/                               Firestore rules emulator tests
docs/                               Model, estimation, calibration, and security documentation
public/                             Static assets, icons, media, hosting 404
.devcontainer/                      Devcontainer definition and post-create setup
.github/                            CI workflows (tests, coverage, Pages deploy, CodeQL)
```

## Architecture Map

Where each subsystem lives, so changes land in the right place.

| Area | Location | Notes |
| --- | --- | --- |
| Data model | `src/app/files.ts`, `src/app/components/tube-information.ts` | `Point`/`Series`/`File` measurement data; `TubeInformation` metadata and model parameter sets |
| App bootstrap & routing | `src/app/app.config.ts`, `src/app/app.routes.ts`, `src/main.ts`, `src/app/components/app.component.*` | Standalone Angular bootstrap; routes `/tube` (catalog) and `/tube/:id` (editor); Firebase providers |
| Tube catalog | `src/app/components/tubes.component.*` | List, search/filter, ownership-aware actions |
| Tube editor | `src/app/components/tube.component.*` | Upload, plot, specifications, SPICE parameters tabs; starts optimization workers |
| Plotting | `src/app/components/tube-plot.component.*` | Chart.js measured curves and model overlay |
| Model parameter UI | `src/app/components/norman-koren-triode-model-parameters.component.*`, `norman-koren-pentode-model-parameters.component.*`, `derk-pentode-model-parameters.component.*`, `derke-pentode-model-parameters.component.*` | Parameter display, SPICE output, per-model flows |
| uTracer acquisition | `src/app/components/utracer.component.*`, `utracer-debug.component.*`, `utracer-setup.component.*`, `src/app/services/utracer.service.ts`, `utracer-reader.service.ts`, `serial.types.ts` | Web Serial protocol, ADC reads, heater/measurement state machine, calibration UI |
| .utd parsing | `src/app/services/file-parser-service.ts` | Tab-delimited `.utd` parser, series statistics, measurement type detection (`IP_*`, `IPIS_*`), `egOffset` |
| Firestore persistence | `src/app/services/firebase-tube.service.ts`, `firestore.rules` | `tubes` collection CRUD and ownership guards; rules are authoritative |
| Auth | `src/app/services/auth.service.ts` | Google OAuth via Firebase; `user$` stream |
| Analytics | `src/app/services/analytics.service.ts` | Production-only event logging |
| SPICE output | `src/app/services/model.service.ts`, `src/app/services/circuit.service.ts` | `.SUBCKT` definitions/model text; ngspice characteristic test circuits |
| Local settings / toasts | `src/app/services/settings.service.ts`, `src/app/services/toast.service.ts` | `tube_models_` localStorage prefix; toast/confirm state |
| Optimization workers | `src/app/workers/optimize-*.worker.ts` | One worker per model; message protocol; call `algorithms`/`estimates`/`models` |
| Numerical algorithms | `src/app/workers/algorithms/` | Powell, Levenberg-Marquardt, derivative, Gaussian elimination, Newton-Simple-Dogleg, THD, vector helpers |
| Tube models & errors | `src/app/workers/models/` | Norman-Koren triode/pentode/new pentode, Derk, DerkE, IPK; error functions; parameter/result types |
| Parameter estimation | `src/app/workers/estimates/` | `mu`, `ex`/`kg1`, `kp`, `kvb`, `kg2`, `a`, Derk/DerkE `s`/secondary emission, per-model estimators |
| Tests | co-located `*.spec.ts`, `src/test-assets/*.utd`, `test/firestore-rules.test.mjs` | Jasmine/Karma unit tests; Firestore rules emulator tests |

## UI Conventions

- Components are standalone and declare their dependencies in `imports`; keep the co-located `.ts`, `.html`, `.scss`, and `.spec.ts` files together
- Prefer `inject()` for new dependency injection and match the surrounding component's pattern; components call services rather than the Firebase SDK directly
- Services are `providedIn: 'root'` singletons unless a component scopes one explicitly (for example `UTracerReaderService` in `UTracerComponent`); expose streams with RxJS `Observable`s
- Manage subscription lifetime with `takeUntilDestroyed()` or `unsubscribe()` in `ngOnDestroy`; disconnect the uTracer serial port and abort work on teardown
- The uTracer acquisition state machine lives in `UTracerReaderService`; keep its `idle`/`initializing`/`reading`/`heating`/`ready`/`error` states and `AbortSignal` checks
- Build UI with Bootstrap 5 classes and Bootstrap Icons consistent with existing templates; keep interactive elements accessible (labels, roles, aria attributes)
- Charting uses Chart.js through the existing `TubePlotComponent` and `UTracerComponent` patterns; keep chart lifecycle and cleanup local to the component
- `AnalyticsService` stays a no-op logging path in development; do not remove the production gate

## Domain Conventions

- `.utd` files are tab-delimited with columns `Point`, `Curve`, `Ia (mA)`, `Vg (V)`, `Va (V)`, `Vs (V)`, `Is (mA)`, `Vf (V)`; `fileParserService` maps them to `index`, `ip`, `eg`, `ep`, `es`, `is`, `eh`
- `fileAnalysis` detects measurement types from per-series and per-file statistics and fills constant series/file values; preserve the existing identifiers and labels (for example `IP_VA_VG_VH`, `IP_VG_VA_VH`, `IPIS_VA_VG_VS_VH`)
- `egOffset` shifts grid voltage (`eg`) per file; apply it consistently in every model, plot, circuit, and estimate calculation
- Parameter names match across worker models, stored `TubeInformation` parameter sets, and SPICE output: `mu`, `ex`, `kg1`, `kg2`, `kp`, `kvb`, `a`, `alphaS`, `beta`, `secondaryEmission`, `s`, `alphaP`, `lambda`, `v`, `w`, `rmse`, `calculatedOn`
- Currents are in mA and voltages in V; RMSE is reported in mA
- Optimizers minimize squared error over measured currents with Powell or Levenberg-Marquardt; keep convergence criteria, parameter bounds, and `trace` behavior explicit
- Pentode estimation follows the two-stage approach: triode-strapped parameters first, then pentode-specific parameters; see the `docs/estimate-*.md` pages and the Derk/DerkE pages under `docs/derk/` and `docs/derke/`
- Model equations are documented in `docs/norman-koren-triode-model.md`, `docs/norman-koren-pentode-model.md`, `docs/derk-reefman-pentode-model.md`, and the estimation pages; update the matching page with any formula or parameter-order change

## Testing

- Framework: Jasmine with Karma through Angular CLI (`@angular/build:karma`); component and service specs use `TestBed` and jasmine spies, model/estimate specs are pure TypeScript
- Test files are co-located `<name>.spec.ts` and use `describe('<area> / <unit>', ...)` grouping with descriptive `should ... when ...` names
- Every test **must** use the `// arrange`, `// act`, `// assert` format with explicit section markers:
  - No blank line before a marker; do not separate sections with blank lines
  - Use `// arrange` / `// act` when setup and execution are a single step; use only `// arrange` and `// assert` when there is no action
  - When a marker is followed by an explanation, keep only the marker
- Test methods must be self-contained: no helper functions, no shared utilities between tests; test doubles are the only shared objects. The checked-in `.utd` files under `src/test-assets/` are shared test inputs.
- Use `toBeCloseTo()` with an explicit precision for floating-point math; assert convergence and error metrics for optimizers; use real `.utd` assets where they define the expected result
- Component tests use `TestBed` with mocks for Firebase, Auth, Analytics, Toast, and Router services as needed
- Firestore rules tests live in `test/firestore-rules.test.mjs` and run with the emulator via `npm run test:rules`; every rule change adds or updates checks
- CI runs the unit tests with coverage and publishes the coverage summary; keep the suite green without skipped or disabled tests
