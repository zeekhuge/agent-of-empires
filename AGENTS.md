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

## Build, Test, and Development Commands

**Use nightly. Always build with `--features serve` for anything that ships to `~/bin/aoe`.** AoE builds reliably only on nightly on this machine; stable builds have been flaky in practice. The web dashboard (`aoe serve` and the browser UI) is gated behind the `serve` feature, and the deployed binary **must** include it, otherwise `aoe serve` errors with *"unrecognized subcommand 'serve'"* and the browser dashboard is unreachable. Plain `cargo build --release` (without `--features serve`) builds a binary that cannot run the web UI and is therefore not what you want on this machine. The `latest` worktree pins nightly via `rust-toolchain.toml`, so plain `cargo build` / `cargo build --release` already selects the right toolchain; you only need `+nightly` in another worktree.

- `cargo build --release --features serve`: **the canonical release command** on this machine. TUI + web dashboard, lands at `target/release/aoe`. Needs Node.js + npm on `$PATH` (the build runs `npm install && npm run build` in `web/` via `build.rs`); without Node, the build fails with a `build script failed` error from `agent-of-empires-serve`.
- `cargo build --release`: TUI-only. Do not ship this to `~/bin/aoe`; `aoe serve` will not exist in the resulting binary. Useful only for fast iteration when you are not touching the web dashboard.
- `cargo build --profile dev-release --features serve`: optimized local builds without LTO; faster compile. Lands on the release namespace (app dir, tmux prefix, serve port), so it shares state with an installed release `aoe`. Use `--release` only when producing a shipping binary.
- `cargo test`: unit + integration tests (some skip if `tmux` unavailable).
- `cargo fmt` + `cargo clippy`: run before pushing; fix clippy warnings unless there's a strong reason not to.
- Debug logging: `AGENT_OF_EMPIRES_DEBUG=1 cargo run` (writes `debug.log` in app data dir).
- Running from source needs `tmux` installed.
- Debug builds use an isolated namespace so they don't collide with an installed release `aoe`: app data dir is `~/.agent-of-empires-dev` (macOS/Windows) or `~/.config/agent-of-empires-dev` (Linux), tmux session prefix is `aoe_dev_`, and `aoe serve` defaults to port `8081`. Release builds keep the original `agent-of-empires` paths, `aoe_` prefix, and port `8080`.
- Debug builds also run tmux on their own socket (`<app_dir>/tmux.sock`) rather than tmux's shared default, so a `cargo run` / e2e build can never poison an installed release build's tmux server (default-shell, base env); release builds keep the default socket. Set `AOE_TMUX_SOCKET=<path>` to force a specific socket (the e2e harness uses this to isolate each test).

### Web Dashboard

Build the dashboard into the binary with `--features serve` (see the canonical command above); without that flag the binary is TUI-only. The build runs `npm install && npm run build` in `web/` and bundles the assets into the resulting binary; an existing `web/dist/` is not required. The `cargo xtask dev` recipe (Unix) builds the serve binary and runs `aoe serve` (8081) plus the Vite dev server (5173, HMR) side-by-side. Build/run/dev-server recipes, the oxfmt-not-prettier CI gate, and the Playwright + Vitest suites are in `web/AGENTS.md` (loaded via its `web/CLAUDE.md` symlink when you work under `web/`).

## Settings & Configuration

Settings are single-source (#1692): a field is declared once on its `Config`
sub-struct and every surface derives from that declaration. Adding a setting is
one edit, the `#[setting(...)]` annotation on the field:

```rust
/// Doc comment becomes the field's description on every surface.
#[serde(default)]
#[setting(label = "My Setting", widget = "toggle")]
pub my_setting: bool,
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

- Branch prefixes: `feature/`, `fix/`, `docs/`, `refactor/`.
- Use conventional commit and PR titles.
- Follow `.github/pull_request_template.md`; include what changed, why, tests,
  and screenshots or recordings for UI changes.
- Before review, run `cargo fmt`, `cargo clippy`, and `cargo test`, adding
  `--features web` when relevant.
- For `web/` changes also run its format, lint, type, and applicable test checks
  from `web/AGENTS.md`, including the coverage matrix requirement.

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
the website consumes it. Follow `docs/development/adding-a-website-page.md` for
new pages.

Every non-Rust, non-TOML asset embedded with `include_*` must be added to
`commonArgs.src` in `flake.nix`; CI checks this with
`scripts/check-nix-embedded-assets.py`.

Runtime state belongs in the platform app directory, never in commits. Use
ignored paths for experiments.

Read `DESIGN.md` before visual changes.

## Skills

<<<<<<< HEAD
Agent-view live-daemon e2e (`tests/e2e/acp_focus_isolation_e2e.rs`) stands up a real `aoe serve --daemon` and attaches the native TUI structured view against it. It reuses the shared Node fake-ACP agent (`web/tests/helpers/fakeAcpAgent.mjs`) to drive a deterministic pending approval, so it needs `--features serve` and Node on `PATH` (it auto-skips via `require_node!` otherwise). The harness installs the fake as the `claude` / `claude-agent-acp` / `aoe-agent` shims (`install_acp_shim`), roots `$HOME` under `/tmp` (`new_in_tmp`, keeping the worker unix socket under the macOS `sun_path` limit), and stops the worker plus daemon on `Drop` (`stop_daemon_on_drop`).

Recording (for PR reviews): `RECORD_E2E=1 cargo test --features e2e-tests --test e2e -- --nocapture` locally (needs `asciinema` + `agg`, outputs to `target/e2e-recordings/`), or add the `needs-recording` label in CI.

### Web Dashboard Playwright Tests

Two suites (mocked and live), which one to pick, the coverage-matrix mandate, and
the mobile/touch recipe are in `web/AGENTS.md`.

## Commit & Pull Request Guidelines

- Branch names: `feature/...`, `fix/...`, `docs/...`, `refactor/...`.
- Commit messages: use conventional commit prefixes (`feat:`, `fix:`, `docs:`, `refactor:`).
- PRs: follow the template in `.github/pull_request_template.md`. When creating PRs via `gh pr create`, read the template first and use its structure for the `--body` argument. Include a clear “what/why”, how you tested (`cargo test`, plus any manual tmux/TUI checks), and screenshots/recordings for UI changes.

### Definition of done

Before requesting review, every PR must clear:

1. **`cargo fmt`, `cargo clippy`, `cargo test`** all clean (`--features serve` if the change touches the web dashboard or structured view). For any `web/` change, also **`cd web && npm run format:check && npm run lint`** (oxfmt + ESLint; both are CI gates, and neither ESLint nor tsc catches formatting).
2. **Web tests when applicable.** If the change touches a user-facing dashboard flow listed in the coverage matrix mandate (auth, wizard, settings, profiles, sessions / sidebar, right panel / diff / notifications, directory browser, devices, git clone, connectivity, read-only), update `web/tests/coverage-matrix.json` and add or modify the appropriate Vitest / Playwright test. CI fails on a missing matrix entry.
3. **Codecov checks.** See below.

### Codecov requirements

Coverage runs on every PR via the merge of Vitest + Playwright LCOVs (see `web/scripts/merge-coverage.mjs`). Current scope is `web/` only; a Rust backend coverage flag is queued as follow-up.

**Two checks gate merges:**

- **`codecov/patch`** (target: 75%). The lines your PR adds or changes must hit 75% coverage. This is the strict gate, sized so a small frontend PR with one missed line still passes.
- **`codecov/project`** (target: auto). Overall repo coverage must not drop below `main`'s current level by more than the 1% threshold.

**Components show up in the PR comment, not as status checks.** `codecov.yml` sets `component_management.default_rules.statuses: []`, so the per-component slices (App Shell, Auth, Structured View UI, etc.) appear under the components table in the Codecov PR comment but never post a separate GitHub status. The repo-wide `codecov/patch` and `codecov/project` checks are the only Codecov gates on the merge box. The component baselines are still being lifted by the foundation follow-ups (#1217 through #1224, threshold enforcement tracked in #1225); when you touch one of those surfaces, add tests that improve its number, but don't chase the comment-only component numbers on unrelated PRs.

**Rust-only PRs.** Patch coverage is reported against `web/src/**` paths only, so a Rust-only diff is N/A for patch coverage and inherits the previous flag value via `carryforward: true`. The aggregate `codecov/patch` and `codecov/project` checks pass.

## Git Configuration

- Do not modify git configuration (e.g., `.gitconfig`, `.git/config`, `git config` commands) without explicit user approval.
- The one exception: adding a new remote to fetch a contributor's fork during PR code review is allowed without asking.

## Local Data & Configuration Tips

- Runtime config/data location:
  - **Linux**: `$XDG_CONFIG_HOME/agent-of-empires/` (defaults to `~/.config/agent-of-empires/`)
  - **macOS**: `~/.agent-of-empires/` by default, or `$XDG_CONFIG_HOME/agent-of-empires/` when `XDG_CONFIG_HOME` is set or that dir already exists (issue #1948). Resolution is `get_app_dir_path` -> `macos_app_dir`; nothing is moved automatically, so an existing `~/.agent-of-empires/` keeps being used.
  - **Windows**: `~/.agent-of-empires/`
- Keep user data out of commits. For repo-local experiments, use ignored paths like `./.agent-of-empires/`, `.env`, and `.mcp.json`.
- `aoe serve` writes several files to the app dir while running. All are owner-only (0600) where they contain secrets. The daemon cleans them up on shutdown; `daemon_pid()`'s stale-PID check sweeps them otherwise.
  - `serve.pid`: daemon PID for `--stop` and reattach detection.
  - `serve.url`: primary URL (includes the auth token) plus alternates.
  - `serve.mode`: `tunnel` / `tailscale` / `local`.
  - `serve.passphrase`: plaintext Tunnel passphrase, so the TUI can show it on reopen across restarts.
  - `serve.last_mode`, `serve.last_port`: picker defaults across launches.
  - `login_sessions.toml`: persisted dashboard login sessions (0600), so signed-in devices survive a daemon restart (#1235). Unlike the `serve.*` files it is intentionally NOT cleaned up on `--stop`; that would reproduce the re-prompt bug. Dropped on a passphrase change; gated by `auth.persist_sessions`.

Daemon tracing and stdout/stderr now land in the configured `[logging].file_path` (default `~/.agent-of-empires/debug.log`) alongside the TUI and structured-view runners; see `docs/development/logging.md` for sinks and rotation.

## Data Migrations

Breaking changes to stored data (file locations, config schema) go through `src/migrations/`, not inline fallback/compat shims. A `.schema_version` file tracks state; `migrations::run_migrations()` runs pending ones in order on startup and bumps the version.

Step-by-step recipe: `docs/development/adding-a-migration.md`.

`docs/cli/reference.md` is auto-generated by `cargo xtask gen-docs`; edit the clap help in `src/cli/` and re-run instead. CI enforces it.

## Embedded Assets and the Nix Build

Every compile-time embedded asset (`include_bytes!`, `include_str!`, `include!`) that is not a `*.rs` or `*.toml` must be unioned into `commonArgs.src` in `flake.nix`; otherwise the Cargo source filter drops it and `nix build` fails on it while `cargo build` stays green (#3204). `scripts/check-nix-embedded-assets.py` validates this on every PR.

## Website & Documentation

The public website (agent-of-empires.com) is an Astro static site in `website/`.

- **`docs/`** is the canonical source for all documentation and guide content. Edit docs here, never on the website side.
- Astro component pages (`*.astro`) like `website/src/pages/guides/index.astro` are not generated; edit them directly.

To add a new page to the website, follow `docs/development/adding-a-website-page.md`.

## Design System

Read `DESIGN.md` before any visual/UI change — fonts, colors, spacing, and aesthetic direction are defined there. Don't deviate without explicit approval; in QA mode, flag code that doesn't match.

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
  built with `--features serve` (see the canonical build command at the
  top of this file); otherwise `aoe serve` and the web dashboard are
  unavailable from the deployed binary.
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
The current customizations are:

- A `rust-toolchain.toml` pinning the channel to `nightly`.
- A scrollable-wrapper fix in `web/src/components/acp/SessionConfigControls.tsx`
  for long model dropdowns (an early variant of upstream's own
  `441132f7`).

When you add a new local change, commit it on the `latest` branch with
a conventional-commit message and (per the Definition of done above)
clear `cargo fmt` / `cargo clippy` / `cargo test` before rebuilding.

### Cutting a new version (upgrade procedure)

When upstream tags a new release (e.g. `v1.15.0`):

1. **Fetch and inspect.** From anywhere in the repo:
   ```sh
   git fetch upstream --tags
   git tag -l 'v1.*' | sort -V | tail -5
   ```
2. **Stage the upgrade in `latest/`.** The `latest` worktree holds any
   local commits on top of the old release, so a naive `reset --hard`
   would drop them. The intended flow is a merge:
   ```sh
   cd ~/projects/agent-of-empires/latest
   git fetch upstream --tags
   git merge --no-ff v1.<new>    # resolve any conflicts vs local customizations
   ```
   Expect a conflict in `web/src/components/acp/SessionConfigControls.{tsx,test.tsx}`
   while the upstream scrollable-fix variant still diverges from the
   local one; take the upstream version (their vitest is more thorough)
   unless you have a reason to keep the local variant.
3. **Rebuild and reinstall.** The symlink already points at
   `latest/target/release/aoe`, so a successful release build is all
   that's needed. The `rust-toolchain.toml` pin selects nightly for
   you; do not pass `+stable`. The web dashboard is mandatory here,
   so always pass `--features serve`:
   ```sh
   cargo build --release --features serve
   aoe --version    # should report the new version string
   aoe serve --help # should list the serve subcommand; if 'unrecognized subcommand',
                    # the binary was built without --features serve
   ```
   If `cargo build --release --features serve` fails partway, do not
   retry with `cargo +stable build --release`. The nightly pin is the
   only working configuration; debug the failure or revert the merge.
   If the build script fails because `npm` is missing, install Node
   first, then rebuild -- the failure is not a Rust toolchain problem.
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
- Do not run `cargo build --release` (without `--features serve`) on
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
=======
When an available skill matches the request, invoke it before doing the work.
>>>>>>> v1.17.1
