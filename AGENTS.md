# Repository Guidelines

> `CLAUDE.md` links to this file. Edit `AGENTS.md` only.

## Where to look

- `src/process/`: OS process handling plus reusable worker supervision.
- `src/events/`: durable topic event log used by ACP and plugins.
- `src/migrations/`: versioned migrations for persisted data.
- `tests/e2e/`: full-binary tests. See [E2E tests](#e2e-tests).
- `aoe-plugin-api/`: public plugin manifest and capability types.
- `docs/development/`: contributor and architecture references.

## Commands

```sh
cargo build                         # TUI + daemon, no Node needed
cargo build --features web          # web dashboard, requires Node and npm
cargo build --profile dev-release   # optimized local build without LTO
cargo test
cargo fmt
cargo clippy
AGENT_OF_EMPIRES_DEBUG=1 cargo run
```

Debug builds use an isolated app directory, tmux socket and `aoe_dev_` session
prefix, with `aoe serve` on port 8081. Release and `dev-release` builds use the
installed app's namespace and port 8080. `AOE_TMUX_SOCKET` overrides the socket.

For web commands and tests, read `web/AGENTS.md`.

Stay on one feature set per worktree. Each distinct combination of features is a
separate build hash, so cargo keeps a full extra copy of the crate in `target/`
for every one you run: plain `cargo test` and `cargo test --features web` cost
roughly twice the disk of either alone. Pick the narrowest set that covers your
change rather than running several to be thorough. `--all-targets` links all
twenty-odd test binaries separately; keep it for a pre-push check, not routine
iteration.

Run cargo in the foreground. Do not detach it with `&`, `nohup`, or
`sh -c '...' &`: if that cargo is killed, its `rustc` children keep running
under PID 1, each holding several GB of memory with no consumer.

## Code rules

- Let `cargo fmt` and `cargo clippy` decide style; fix warnings.
- Do not add dead code or `#[allow(dead_code)]`.
- Keep comments short and precise. Add one only when the code cannot clearly express a
  non-obvious reason or invariant; do not restate code or preserve
  implementation history.
- Leave the comments around a change shorter than you found them: prune
  narration, repeated rationale, and implementation history as you touch them.
- Add standalone documentation only for a durable user workflow, public
  contract, or cross-cutting invariant. Keep implementation details with the
  code; do not add feature inventories, rollout history, or duplicate guides.
- Link to one canonical source instead of restating it. Delete or update stale
  documentation in the same change that makes it stale.
- Do not use em dashes or `--` as prose separators in hand-written docs and
  comments.
- Keep OS-specific behavior in `src/process/{macos,linux}.rs`.
- Breaking changes do not need compatibility shims unless explicitly requested.

Settings are declared once on their `Config` field with `#[setting(...)]`.
Read `docs/development/adding-settings.md` before adding one; do not create
parallel field registries or override structs.

## Tests

Use in-module unit tests for pure logic and `tests/` for integration behavior.
Tests must be deterministic, isolated from user state, and clean up resources.
CI runs the non-e2e suites with `cargo nextest run`, one process per test, so
every test must pass when run alone. nextest skips doctests; write examples
that need checking as unit tests.
Tmux sockets isolate servers, not user configuration. Fixtures targeting `^.0`
must use managed session creation or reuse `append_pane_base_index_args` from
`src/tmux/utils.rs`.
Use table cases inside one test when setup is shared. Do not test constants,
derived implementations, trivial getters, or rendering without an asserted
behavior.

Do not use fixed sleeps to assume another task has progressed. Use a channel,
barrier, or an observable predicate with a deadline. A deadline bounds failure;
it does not establish completion. Before negative assertions, establish the
causal precondition and retain the relevant observation window.
Use paused Tokio time only when every clock affecting the assertion is Tokio,
and still await completion after advancing it.

Choose the cheapest test that can catch the regression. Rust unit tests and
Vitest are preferred; browser and full-binary tests are for behavior that needs
those environments. Test code is a major part of Rust compile time, so avoid
duplicating cases across test functions.

### E2E tests

Run `cargo test --features e2e-tests --test e2e`; add `web` for dashboard
coverage. New e2e tests use `#[parallel]`. Reserve `#[serial]` for tests
that mutate process-global state. The harness already isolates HOME,
tmux sockets, and session names. Tests auto-skip unavailable external tools.

Use `RECORD_E2E=1` to record local review artifacts. See `tests/e2e/harness.rs`
for the harness API.

## Pull requests

Follow [CONTRIBUTING.md](CONTRIBUTING.md) for branches, titles and the PR
template, and [MAINTAINERS.md](MAINTAINERS.md) for review and merge rules.

- Before review, run `cargo fmt`, `cargo clippy`, and `cargo test`, adding
  `--features web` when relevant.
- For `web/` changes also run its format, lint, type, and applicable test checks
  from `web/AGENTS.md`, including the coverage matrix requirement.
- Do not request reviewers; CODEOWNERS routes each PR.
- Keep a PR within one owner area where possible; split changes that cross
  areas.
- When reviewing, tag each requested change P1, P2 or P3 per the
  [rubric](CONTRIBUTING.md#review-rubric), say what would satisfy it, and file
  P3s as issues.

Codecov gates web changes at 75% patch coverage and prevents a project drop
beyond its threshold. Do not add tautological tests merely to move coverage.
Rust-only changes carry the web flag forward.

Do not change git configuration without explicit approval. Adding a contributor
fork remote for review is the only exception.

## Stored data and generated content

Persisted schema or path changes require a migration in `src/migrations/`; see
`docs/development/adding-a-migration.md`. Do not add inline compatibility paths.

`docs/cli/reference.md` is generated from clap help via `cargo xtask gen-docs`.
Edit the CLI source and regenerate it. Documentation content lives in `docs/`;
the website publishes only the pages listed in `website/scripts/sync-docs.mjs`.
Follow `docs/development/adding-a-website-page.md` for new pages.

Every non-Rust, non-TOML asset embedded with `include_*` must be added to
`commonArgs.src` in `flake.nix`; CI checks this with
`scripts/check-nix-embedded-assets.py`.

Runtime state belongs in the platform app directory, never in commits. Use
ignored paths for experiments.

Read `DESIGN.md` before visual changes.

## Agent skills

### Issue tracker

Issues live in GitHub Issues for `agent-of-empires/agent-of-empires`, via `gh`. See `docs/agents/issue-tracker.md`.

### Triage labels

Only `needs-triage` and `ready-for-agent` exist. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: root `CONTEXT.md` plus `docs/adr/`. See `docs/agents/domain.md`.

## Local Deployment Workflow (`latest` worktree)

This machine runs AoE from a single worktree named `latest/`, which is the
canonical "what `aoe` is on `$PATH`" tree. There are no per-version
worktrees (`v1.x.y/`) and no per-version binaries in `~/bin/`. The
`~/bin/aoe` symlink always points at `latest/target/release/aoe`, so a
`which aoe` and an `aoe --version` reflect whatever `latest/` currently
holds.

### Layout

- `~/projects/agent-of-empires/latest/` -- the only AoE worktree that
  ships a binary. A real local branch named `latest` is checked out
  there; its tip carries local customizations on top of an upstream
  release tag.
- `~/bin/aoe` -> `~/projects/agent-of-empires/latest/target/release/aoe`.
  Do not point this at anything else. The binary at this path must be
  built with `--features web` (the canonical flag; `--features serve`
  is a deprecated alias kept for one release). Without `web`, `aoe
  serve` errors and the browser dashboard is unreachable.
- `latest/rust-toolchain.toml` pins the toolchain to `nightly`. This is
  not a stylistic choice; stable builds have failed on this machine
  while nightly succeeds. Do not run `cargo build --release` against
  stable here.
- The web dashboard is mandatory on this machine, so Node.js and npm
  must be on `$PATH` before building. The build runs `npm install &&
  npm run build` in `web/` via `build.rs`; without Node, the
  `agent-of-empires-serve` build script fails and the resulting binary
  has no web UI even though the build ostensibly succeeded.
- The bare repo at `~/projects/agent-of-empires/.bare/` holds the
  `latest` branch and all upstream refs/tags. Other worktrees
  (`main/`, `aoe-for-i3/`, topic-branch worktrees) live alongside but
  are not part of the deployment.

### What lives on the `latest` branch

`latest` is `upstream/<tag> + N commits`. The `N` commits are local
customizations, and they intentionally stay out of upstream history.

Feature logic lives in local-only files upstream will never carry, so
merges only conflict where a feature touches an upstream file, and there
the rule is additive lines only: never reorder or delete upstream lines.
The current customizations are:

- A `rust-toolchain.toml` pinning the channel to `nightly`.
- Profile chip filter (sidebar): local `web/src/lib/sidebarProfileFilter.ts`
  and `web/src/components/sidebar/{ProfileChipRow.tsx,useProfileFilter.ts}`;
  additive wiring in `WorkspaceSidebar.tsx` (hook call, `hasRowFilter`,
  keep predicate, `filterActive`, chip mount) and the `filterActive` dot in
  `SidebarToolbar.tsx`. Chips narrow rows without feeding `ctx.hasFilter`,
  so group folding keeps upstream's semantics and `GroupLists.tsx` stays
  pristine.
- `web.hide_top_bar`: local `web/src/components/TopBoundaryStrip.tsx` plus
  the `aoe-top-bar-hidden` class pair in `web/src/index.css`; `App.tsx`
  adds the class and mounts the strip additively. The Rust side is the
  `WebConfig` field in `src/session/config/mod.rs`, `/api/about` in
  `src/server/api/system.rs`, and doc sections in `docs/guides/`.
- Custom mobile toolbar keys: local `web/src/lib/customToolbarKeys.ts` and
  `web/src/components/settings/CustomKeysSettings.tsx` (mounted from
  `TerminalSettings.tsx` in place of upstream's widget);
  `MobileTerminalToolbar.tsx` and `useWebSettings.ts` carry a handful of
  additive lines. `terminalToolbarKeys.ts` and `MobileKeysSettings.tsx`
  stay upstream pristine.
- Directory-browser folder creation: local `web/src/lib/customFs.ts` and
  `src/server/api/custom_fs.rs` (`POST /api/filesystem/mkdir`) plus their
  tests; `router.rs`, `api/mod.rs`, `access.rs` (CityHall deny table) and
  `DirectoryBrowser.tsx` carry additive wiring lines, with a
  `directory-browser.new-folder` entry in `web/tests/coverage-matrix.json`.
- Test tempdirs pinned to 0o700 where this machine's umask yields 0775
  and the permission check refuses it (`src/server/login.rs`,
  `src/cli/group.rs`).
- Tablet-portrait mobile shell: local `web/src/lib/layoutBreakpoints.ts`
  pins the shell's wide boundary at 1024px instead of upstream's 768, so
  tablets in portrait get the single-pane mobile shell with both sidebars
  as drawers. The `aoe-wide` / `max-aoe-wide` Tailwind variants in
  `web/src/index.css` and the width reads in `App.tsx`,
  `useIsWideViewport.ts`, `useDrawerSwipe.ts`, `ContextMenu.tsx`,
  `useWebSettings.ts` and `paneLayout.ts` follow it, with an
  `app-shell.tablet-portrait-single-pane` entry in
  `web/tests/coverage-matrix.json`.
- Touch/pointer sidebar resizing: local
  `web/src/hooks/usePointerColumnResize.ts` owns the drag gesture, claimed at
  the document level against the handle's live rect (touch hit-testing near
  scroll containers reassigns the point to the container, so the target-based
  handlers never fire for touch); the handles in `WorkspaceSidebar.tsx` and
  `ContentSplit.tsx` are 16px touch zones with a centered painted strip, and
  `useSidebarWidth.ts` wires the sidebar side. The mouse-only handlers are
  gone. `tests/panel-resize-persist.spec.ts` covers mouse and touch, with
  both resize stories updated in `web/tests/coverage-matrix.json`.

When you add a new local change, commit it on the `latest` branch with
a conventional-commit message and (per the Definition of done above)
clear `cargo fmt` / `cargo clippy` / `cargo nextest run` before
rebuilding. Keep new feature logic in local-only files and the
upstream-file edits additive.

### Cutting a new version (upgrade procedure)

When upstream tags a new release (e.g. `v1.21.0`):

1. **Fetch and inspect.** From anywhere in the repo:
   ```sh
   git fetch upstream --tags
   git tag -l 'v*' | sort -V | tail -5
   ```
2. **Stage the upgrade in `latest/`.** The `latest` worktree holds any
   local commits on top of the old release, so a naive `reset --hard`
   would drop them. The intended flow is a merge:
   ```sh
   cd ~/projects/agent-of-empires/latest
   git fetch upstream --tags
   git merge --no-ff v1.<new>    # resolve any conflicts vs local customizations
   ```
   Conflicts concentrate in the additive touchpoint lines and the config
   additions; take upstream's block and re-apply the local one-liners.
   Take upstream for `package-lock.json` and run `npm install`, which may
   bump `@playwright/test`; then run `npx playwright install chromium` so
   the recorded browser build exists. Mocked Playwright serves
   `vite preview`, that is the built `web/dist`, so run `npm run build`
   before blaming mocked-spec failures on the merge.
3. **Rebuild and reinstall.** The symlink already points at
   `latest/target/release/aoe`, so a successful release build is all
   that's needed. The `rust-toolchain.toml` pin selects nightly for
   you; do not pass `+stable`. Run tests with `cargo nextest run`
   (non-e2e) and `cargo test --features e2e-tests --test e2e` (e2e);
   the binary itself:
   ```sh
   cargo build --release --features web
   aoe --version    # should report the new version string
   aoe serve --help # should list the serve subcommand; if 'unrecognized
                    # subcommand', the binary was built without
                    # --features web
   ```
   If `cargo build --release --features web` fails partway, do not
   retry with `cargo +stable build --release --features web`. The
   nightly pin is the only working configuration; debug the failure
   or revert the merge. If the build script fails because `npm` is
   missing, install Node first, then rebuild -- the failure is not a
   Rust toolchain problem.
4. **Smoke-test.** `aoe` from a shell, attach a session, confirm the
   web dashboard comes up under `aoe serve --host 0.0.0.0`.

If a step fails partway, the local commits are still safe in git
history; you can `git merge --abort` in `latest/` and the worktree is
back to its pre-upgrade state. Do not delete the worktree to "start
over".

### Do not

- Do not create new `v1.x.y/` worktrees. All AoE work on this machine
  flows through `latest/`.
- Do not point `~/bin/aoe` at anything but `latest/target/release/aoe`.
  If you need an older binary for debugging, build it in a throwaway
  worktree and invoke it by absolute path, not via a `~/bin/aoe-vX.Y.Z`
  symlink.
- Do not edit `latest/` and skip the rebuild. The symlink serves the
  binary on disk; an unbuilt edit is invisible to `aoe`.
- Do not run `cargo build --release` (without `--features web`) on
  `latest/`. The resulting binary will be TUI-only and `aoe serve`
  will fail with *"unrecognized subcommand 'serve'"*. If you need a
  TUI-only build for fast iteration, build it in a scratch worktree,
  not in `latest/`.
- Do not push the `latest` branch. It is local-only; the customizations
  are not for upstream.

## Skill routing

When the user's request matches an available skill, ALWAYS invoke it using the Skill
tool as your FIRST action. Do NOT answer directly, do NOT use other tools first.
The skill has specialized workflows that produce better results than ad-hoc answers.

Key routing rules:
- Product ideas, "is this worth building", brainstorming → invoke office-hours
- Bugs, errors, "why is this broken", 500 errors → invoke investigate
- Ship, deploy, push, create PR → invoke ship
- QA, test the site, find bugs → invoke qa
- Code review, check my diff → invoke review
- Update docs after shipping → invoke document-release
- Weekly retro → invoke retro
- Design system, brand → invoke design-consultation
- Visual audit, design polish → invoke design-review
- Architecture review → invoke plan-eng-review
- Save progress, checkpoint, resume → invoke checkpoint
- Code quality, health check → invoke health
