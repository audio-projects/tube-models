---
name: Implement a GitHub issue
description: Implement a GitHub issue in this repository through explicit approval gates — plan, review the plan with the user, record it on the issue, branch, implement, pass a read-only code review, get the solution approved, then commit, push, and optionally open a PR.
metadata:
  opencode/autoinvoke: false
---

# Skill: Implement a GitHub issue

The argument is a GitHub issue number for this repository, for example `216`.
This skill is the executable form of `AGENTS.md`; when the two disagree, `AGENTS.md`
wins and the skill is corrected.

All shell commands run inside the project devcontainer (see `AGENTS.md`). When
running from the host, prefix them with `devcontainer exec --workspace-folder .`;
never run them on the host directly.

The run has four gates the user owns: **plan approval**, **branch choice**,
**solution approval**, and **PR choice**. Never pass a gate on the user's behalf,
and never read silence, a clarifying question, or a partial answer as approval.

## 0. Resolve the argument

- An issue number was passed: continue.
- Nothing was passed, or the value is not a number: ask for the number and stop.
  Do not guess an issue and do not pick one from the open list.

## 1. Read the issue

```sh
gh issue view <number> --json number,title,body,state,labels,comments,url
```

- Read **every** comment, not only the body: decisions are often settled there.
- Extract four things into working notes: the summary, the expected behavior, the
  acceptance criteria, and every reference to a model, estimation rule, or
  document the issue cites.
- Note the labels. `bug` means reproduce and fix; `enhancement` means design against
  the affected `docs/` page and existing tests before planning; an area label tells
  you which module owns the change.

If the issue has no acceptance criteria, derive them from the expected behavior and
say so in the plan. If it cites no document, find the owning module in the
**Architecture Map** of `AGENTS.md` and the matching page under `docs/`.

## 2. Read the contract

Read what the change is bound by, not the whole repository:

- `AGENTS.md`, including the **Non-negotiable Boundaries**.
- The affected pages under `docs/` and `README.md` for expected behavior.
- `eslint.config.js` and `.editorconfig` before proposing TypeScript or HTML.
- `src/app/files.ts` and `src/app/components/tube-information.ts` when a data shape changes.
- `firestore.rules`, `docs/firestore-security.md`, and `test/firestore-rules.test.mjs` when the access model or persistence changes.
- The owning module's source and co-located spec, to see its current shape.

## 3. Explore before planning

Search for an existing implementation first (`rg`, the relevant folder, the test
suite). Most issues name a symptom and a call site; confirm both, then look for the
sibling that already does it correctly — the matching model/error pair, worker,
estimator, or component — so the plan follows the established shape instead of
inventing one.

Understand ownership and lifetime before planning: which subscriptions are active
and how they are torn down, whether a Web Worker is terminated, how the uTracer
serial connection and heater state are left on error paths, and whether an async
Firebase call can outlive its component. For mathematical issues, reproduce the
behavior numerically with the checked-in `.utd` files under `src/test-assets/`.

## 4. Draft the plan

The plan is a document the user can reject, so it states decisions, not intentions.
It contains:

1. **Problem** — what is wrong or missing today, with the file and line that prove
   it, in the issue's terms.
2. **Approach** — the chosen design, and the one or two alternatives rejected, with
   the reason each was rejected.
3. **Work items** — files to add or change, grouped by area (components, services,
   workers, docs, tests), each with what changes and why.
4. **Tests** — the test per acceptance criterion, and the suite that owns it.
5. **Data and security impact** — the effect on `files.ts`/`tube-information.ts`
   contracts, worker message protocol, `firestore.rules` ownership rules, and the
   matching `docs/` pages; state "none" when nothing changes.
6. **Risks** — what could break, what the plan deliberately does not cover, and any
   ambiguity the plan resolves.
7. **Acceptance map** — each criterion from the issue paired with the work item and
   test that satisfies it.

Keep it as long as the change needs and no longer. A one-line fix gets a short plan.

Stop and ask — inside the plan, as an open question — when the change would reopen
a settled decision, change a shared data contract or Firestore rule, change public
component/worker message behavior, or when two requirements contradict. Do not
resolve that silently in the plan.

## 5. Gate 1: plan approval

Present the plan and ask for approval. Then iterate:

- Every objection gets a revised plan, restated in full or as a diff against the
  previous version, whichever is shorter for the user to read.
- Keep iterating until the user says the plan is approved, in words.
- Do not start implementing because the plan "looks accepted". The gate is explicit.

## 6. Record the plan on the issue

Once approved, post the plan to the issue as a comment, so the issue keeps its
original text and gains the agreed plan:

```sh
gh issue comment <number> --body-file <path>
```

- Write the comment in the issue's voice: the approved plan, the acceptance map, and
  the open questions the user answered.
- Put the body in a temporary file outside the repository, not in the tree.
- Quote the posted URL in the reply.
- Do not edit the issue body unless the user asked for it.
- A later design change (step 12) gets a follow-up comment and a fresh approval, not
  a silent rewrite of the posted plan.

## 7. Gate 2: branch

Ask whether the work goes on a new branch or aggregates on the current one.

- Show the current branch (`git branch --show-current`) and any uncommitted work
  (`git status --short`).
- For a new branch, propose a name derived from the issue, for example
  `gh-<number>-<slug>`. Let the user create it, or offer to create it if they
  prefer; either way, wait until the branch exists and is checked out.
- Never switch, rename, reset, or stash a branch that holds someone else's
  uncommitted work.

## 8. Protect the working tree

Confirm the starting state before the edit:

```sh
git status --short
git branch --show-current
```

- Do not overwrite or discard unrelated uncommitted work. Never run `git reset --hard`,
  `git clean -fd`, `git checkout -- .`, or `git stash` on work you did not create.
- For a risky bulk rewrite or rename, take a copy of the tree outside the repository
  first; a commit is not a substitute for a recovery point.

## 9. Implement

- Minimal change in the area the Architecture Map names. Do not refactor
  neighboring code the issue did not ask about, and do not reformat untouched files.
- **Heavy computation stays in Web Workers**: parameter estimation and optimization
  run in `src/app/workers/*.worker.ts`, never on the UI thread. Keep the
  `postMessage` protocol (`log`, `parameters`, `error`) and `trace` behavior in sync
  between worker and consumer.
- **Preserve data contracts and units**: `.utd` columns map to `Point` fields
  (`ip`/`is` in mA; `ep`/`eg`/`es`/`eh` in V) and `egOffset` applies to grid
  voltages. Update parser, workers, components, persistence, and tests together when
  a shared shape changes.
- **Model math has one home**: fix equations in `workers/models/`, error functions in
  `*-error.ts`, and estimates in `workers/estimates/`; do not duplicate them in
  components or tests.
- **Firestore rules are the security boundary**: Angular checks are only UX guards.
  Never transfer ownership or bypass rules; update `test/firestore-rules.test.mjs`
  and `docs/firestore-security.md` with any rule or access change.
- Angular code stays standalone, accessible, and leak-free: clean up RxJS
  subscriptions, terminate workers, disconnect the uTracer serial port, and keep
  `AnalyticsService` production-only.
- Comments: one line above the statement, no consecutive comment block
  (`AGENTS.md`). When a test marker is followed by an explanation, only the
  `// arrange` / `// act` / `// assert` marker stays. Formatter and lint checks cover
  touched files.
- Update the matching `docs/` page or `README.md` when a model, estimation step,
  behavior, or security rule changes. A feature without its documentation is
  incomplete.

Tests are part of the change, not a follow-up: one focused Jasmine spec per
acceptance criterion, self-contained, no helpers or shared utilities beyond test
doubles. The checked-in `.utd` files under `src/test-assets/` are allowed shared
inputs. A `firestore.rules` change adds or updates checks in
`test/firestore-rules.test.mjs`.

## 10. Build, lint, and test

```sh
npm run build
npm run lint
npm test -- --watch=false --browsers=ChromeHeadlessCI
```

When `firestore.rules` or Firebase access code changed, also run the emulator
suite (Java 21+, port 8080 free):

```sh
npm install --no-save --package-lock=false @firebase/rules-unit-testing@^4.0.1
npm run test:rules
```

Fix every warning, error, and style violation in the files the change touched. Do
not reformat untouched files and do not weaken `eslint.config.js`, `tsconfig.json`,
or test configuration to make a check pass.

The suites are part of the gate, not an optional check:

- Run the whole unit test suite. Use a focused `fdescribe` or temporary filter only
  to iterate while debugging, then remove it and run the full suite before moving on.
- A failing test is a defect in the change, not in the test. Fix the code, and touch
  a test only when the test itself asserts the wrong contract.
- Never leave a test skipped, disabled, or commented out to make the run green.
- Keep the last summary line (tests, failures, skipped) for the report in step 13.
- Do not leave generated or helper-install changes (`node_modules/` metadata,
  lockfile changes, coverage output) in the tree.

## 11. Read-only code review

Spawn the `reviewer` subagent (`.opencode/agents/reviewer.md`). It is read-only by
permission: edit and shell are denied, so it cannot change the tree, commit, or run
a build. Its only job is to find defects in the uncommitted change. If the `reviewer`
agent is unavailable, use the general subagent and state the restriction in the
prompt, because the guarantee then comes only from the prompt.

Give the reviewer, in the prompt:

- The issue number, its acceptance criteria, and the approved plan.
- The `AGENTS.md` boundaries and the docs that apply.
- Where the change lives: `git status --short` plus the output of `git diff`, with
  untracked files read directly from disk.
- The rule that a finding without evidence is not a finding.

Ask for this output, in this order:

1. **Critical** — correctness, lifecycle/subscription leak, worker/UI threading, security
   boundary, data contract/unit mismatch, missing documentation, or a defect that makes
   the change wrong.
2. **Design** — the approach is wrong or fights the architecture, with the reason.
3. **Should fix** — real but non-blocking defects, each with `file:line`.
4. **Additional tests** — cases the acceptance criteria imply but the change does
   not cover, each with the criterion it protects.
5. **No findings** when there are none; do not invent issues to look useful.

## 12. Work the review

Triage every finding explicitly:

- **Critical and Design** — fix them. A fix that invalidates the approved plan stops
  the run: present the revised approach, get approval again, and post a follow-up
  comment on the issue before continuing.
- **Should fix** — fix when it is genuinely a defect; otherwise state why it is out
  of scope for this issue.
- **Additional tests** — add them when they cover an acceptance criterion or a bug
  the reviewer demonstrated; this is the cheap place to catch a regression.
- **Nitpicks** — decline with a reason. Do not let the review expand the issue's
  scope.

Re-run the build, `npm run lint`, and the test suite after the fixes (plus
`npm run test:rules` when rules or access code changed), then ask the reviewer to
look at the fixes when the change is non-trivial or the design was involved. Iterate
until no critical or design finding remains.

## 13. Gate 3: solution approval

Present the uncommitted solution. The user approves it before anything is committed:

1. What changed, by area, with the matching docs or contract reference for each.
2. `git diff --stat`, and the untracked files the change adds.
3. How each acceptance criterion is met, and where its test lives.
4. Verification: build result, lint result, unit test summary line (tests,
   failures, skipped), and rules test result when run.
5. Reviewer outcome: what was fixed, what was declined and why.
6. Open points from the issue and how the implementation resolved them.
7. The draft commit message, so approval covers the message too.

Iterate on the code until the user approves. Gate 3 is explicit, like gate 1.

## 14. Commit and push

After approval, commit on the current branch in the repository's voice: lowercase
prose, one line per changed group, with the issue number and any affected `docs/`
page where a decision is cited. Never commit files the change did not touch, and
never amend a commit the user did not ask to amend.

```sh
git add <paths the change touched>
git commit -m "<message>"
git push -u origin <branch>
```

Then confirm the result with `git status --short` and `git log -1 --stat`, and say
what was pushed and where.

## 15. Gate 4: pull request

Ask whether a pull request should be opened. If yes, target `main` from the branch
that was pushed, and write the body with the issue link and a real summary:

```sh
gh pr create --base main --head <branch> --title "<title>" --body-file <path>
```

Use `Closes #<number>` in the body when the PR is meant to resolve the issue. If the
user declines, stop here and report the pushed branch.

Do not close the issue, merge the PR, or edit anything on GitHub beyond what the
user approved.

## Definition of done

- [ ] The plan was approved explicitly, and the branch choice was made by the user.
- [ ] The approved plan is on the issue, with any later design change recorded.
- [ ] Every acceptance criterion is implemented and has a test.
- [ ] The build is clean, with no new warning.
- [ ] `npm run lint` passes.
- [ ] `npm test -- --watch=false --browsers=ChromeHeadlessCI` was run and passes, with no test skipped.
- [ ] `npm run test:rules` was run and passes when `firestore.rules` or Firebase access code changed.
- [ ] The affected documentation under `docs/` or `README.md` is updated.
- [ ] The read-only review ran, and every finding was fixed or declined with a reason.
- [ ] No boundary in `AGENTS.md` was crossed.
- [ ] The uncommitted solution was approved before the commit.
- [ ] All commands ran inside the devcontainer.
- [ ] The report states what ran, what was skipped, and what was pushed.
