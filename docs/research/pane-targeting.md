# Pane targeting: how the switch reaches exactly one pane

Ticket T1. Question: the bridge's `sessionSelected` event is a per-location
broadcast, so every live OpenCode TUI in the directory switches. Which mechanism
lets each TUI decide "the switch is for me", and how does the AoE worker learn
which pane to name?

## Verdict

Target the pane by its **tmux pane id**, resolved by the AoE worker at click
time and compared by the OpenCode TUI plugin against `process.env.TMUX_PANE`.

- The AoE worker names the pane: `AoE session id` -> `tmux session name` (from
  the AoE daemon HTTP API) -> `pane id` (from `tmux list-panes`).
- The bridge payload carries the pane id next to the OpenCode session id:
  `{ sessionID, paneId }`.
- The TUI part compares `paneId` with its own `process.env.TMUX_PANE` and
  returns without a toast when they differ. A TUI that is not the target stays
  completely silent.

`TMUX_PANE` is the only per-pane identity an OpenCode TUI can read. AoE injects
no session identity into agent panes (proved below), so there is nothing else
for the TUI to compare against.

The one weakness of the pane id is that it changes when AoE restarts a session
(kill-session plus new-session mints a new pane). The worker therefore resolves
the pane id **immediately before sending**, not when the page is opened. The
durable alternative is in "Hardening" at the end.

## Fact 1: what an AoE agent pane process gets in its environment

### Source

The pane's environment is delivered by a one-shot, mode-0600 file that the pane
shell sources and then unlinks:

- `src/tmux/utils.rs:10` names the file prefix `aoe-pane-env-`.
- `src/tmux/session.rs:2496-2524` creates it (`EphemeralEnvFile::create`) and
  writes only `export KEY=VALUE` lines, one per `PaneEnvMutation`
  (`src/tmux/session.rs:2505-2520`).
- `src/tmux/session.rs:2499-2504` sets mode `0o600` on it.

What goes into those mutations is the operator's static config list, not
per-session state:

- `src/session/instance/execution.rs:1580-1598` builds the pane env from
  `config.environment` (a list of `KEY` or `KEY=VALUE` entries) through
  `resolve_host_environment_pairs`.
- `src/session/instance/launch_command.rs:1195` hands that list to the launch as
  `launch_env.pane`; `src/session/instance/launch_command.rs:1594-1596` is the
  equivalent path when no execution plan exists.
- `src/tmux/session.rs:2441-2456` lists `PANE_OWNED_ENV_KEYS`, which includes
  `TMUX` and `TMUX_PANE`, and `src/tmux/session.rs:2460-2466` filters those keys
  out of the config list. AoE cannot overwrite tmux's own pane identity.

AoE does have a launcher that mints `AOE_*` variables, but it is gated on the
agent having hooks:

- `src/session/instance/hooks.rs:15-43` builds the prefix
  `AOE_PROFILE=... AOE_INSTANCE_ID=... AOE_HOOK_BIN=... AOE_AGENT_PID=$$ AOE_AGENT_BIN=...`,
  but only when `agent.hook_config.is_some() || agent.sidecar_hooks.is_some()`
  (`src/session/instance/hooks.rs:21`).
- The opencode agent definition (`src/agents.rs:669-712`) sets neither, and
  `aoe hooks status` on this machine reports "Agent hooks: not approved" with
  no opencode target file in the list it prints.

### Live probe

Session under test: `e252106fa39f43f8` ("AOE"), tool opencode, path
`/home/zeekhuge/projects/agent-of-empires/latest` (`aoe session show
e252106fa39f43f8`).

Process chain (`ps -o pid,ppid,command`):

```
3058136 3058134  /home/zeekhuge/.opencode/bin/opencode -c
3058134 3058123  /bin/bash /dev/fd/4
3058123 3058122  /bin/bash /tmp/aoe-pane-env-fnGMID
3058122       1  tmux new-session -d -s aoe_AOE_e252106f -c /home/zeekhuge/projects/agent-of-empires/latest exec '/bin/bash' '/tmp/aoe-pane-env-fnGMID' ; ...
```

`/proc/3058136/environ`, the environment of the running OpenCode TUI, contains
verbatim:

```
TMUX_PANE=%0
TMUX=/tmp/tmux-1000/default,3058122,0
TERM_PROGRAM=tmux
TERM_PROGRAM_VERSION=3.4
AI_AGENT=opencode
AGENT=1
OPENCODE=1
OPENCODE_BIN=/home/zeekhuge/.opencode/bin/opencode
OPENCODE_SESSION_ID=ses_dcea2956bffe1IIDUAwV1wJEAO
OPENCODE_TERMINAL=1
```

Grepping that environment for `^AOE` returns nothing, and the same grep over
`/proc/3058123/environ` (the pane shell) and `/proc/3058134/environ` (the
launch wrapper) also returns nothing. The pane process tree has **no**
`AOE_SESSION_ID`, no `AOE_INSTANCE_ID`, and no other `AOE_*` variable.

Caveat that matters for anyone tempted to use `OPENCODE_SESSION_ID`: it is
inherited, not pane-local. The tmux server PID 3058122 started after the
`aoe serve` daemon (PID 3052805) and inherited the daemon's environment, so
the pane carries the daemon's `OPENCODE_SESSION_ID`, which happens to equal the
daemon's own value. That value describes whatever OpenCode conversation the
daemon was launched from, not the conversation running in this pane. Only
`TMUX` and `TMUX_PANE` are set by tmux at pane creation and describe the pane.

## Fact 2: how a plugin worker resolves an AoE session id to a tmux pane id

### The worker is a daemon child

Live `ps`:

```
3052805       1  /home/zeekhuge/bin/aoe serve --no-auth --host 127.0.0.1 --port 8080 --allowed-host ... --allowed-origin ...
3217819 3052805  python3 /home/zeekhuge/.config/agent-of-empires/plugins/dev.zeekhuge.opencode-sessions-proto/./worker.py
```

The plugin worker is a direct child of the `aoe serve` daemon, so it inherits
the daemon's environment and can reach the daemon's HTTP API on
`127.0.0.1:8080`. On this machine the daemon runs with `--no-auth`, so
`GET /api/sessions` answers 200 with no credentials. A daemon that is not
started with `--no-auth` needs `AOE_DAEMON_TOKEN` or a passphrase; the CLI's
`--daemon-url` and `AOE_DAEMON_URL` select the endpoint
(`aoe session show --help`).

The worker also inherits the daemon's `TMUX=/tmp/tmux-1000/default,1363447,19`.
That gives the socket path for free, but only as a convenience: it is the
daemon's launching pane, it is absent when the daemon is started outside tmux,
and its server PID is already stale on this machine (1363447 versus the live
3058122). Treat it as a hint, not as the resolution.

### The daemon API gives the tmux session name, not the pane id

`GET http://127.0.0.1:8080/api/sessions`, row for `e252106fa39f43f8`:

```json
{
  "id": "e252106fa39f43f8",
  "title": "AOE",
  "status": "Idle",
  "agent_pane": { "state": "alive", "tmux_session": "aoe_AOE_e252106f" }
}
```

`agent_pane` is serialized from the instance row
(`src/server/api/sessions/model.rs:62`); its `tmux_session` is the live tmux
session name and its `state` is the pane presence, and callers gate on
`state == PanePresence::Alive` together with `tmux_session`
(`src/server/api/sessions/lifecycle.rs:3854-3860`).

There is no pane id anywhere in the API. `aoe session show e252106fa39f43f8 --json`
returns `id`, `title`, `path`, `group`, `tool`, `command`, `status`, `state`,
`profile` and no pane id either. The `aoe` CLI alone therefore cannot name a
pane; the worker needs tmux for the last step.

The tmux session name is derived from the session id and title:
`Session::generate_name` returns `format!("{}{}_{}", SESSION_PREFIX, safe_title,
truncate_id(id, 8))` (`src/tmux/session.rs:373-376`), with `SESSION_PREFIX` being
`aoe_` in release builds and `aoe_dev_` in debug builds
(`src/tmux/mod.rs:291`). The `_<id8>` tail is the durable handle: it survives
renames, only the title in the middle moves (`src/tmux/mod.rs:902-907`). Use the
API's `tmux_session` value rather than re-deriving it, because a stale title
derives a name that never existed.

### tmux gives the pane id

AoE's own scan is one `tmux list-panes -a` call
(`src/tmux/mod.rs:1434-1443`), parsed into a map keyed by session name
(`src/tmux/mod.rs:1627-1728`). Two filters matter: only sessions whose name
starts with `SESSION_PREFIX` are kept (`src/tmux/mod.rs:1689-1691`), and only
pane index 0 of the first window is the agent pane, because AoE pins
`pane-base-index` to 0 (`src/tmux/mod.rs:1693-1702`).

That is the canonical AoE resolution, session id plus title to the agent pane,
and it is what the daemon itself runs:

```rust
// src/server/api/sessions/ensure.rs:207-216
let panes = crate::tmux::batch_pane_metadata()?;
let Some((name, pane)) =
    crate::tmux::agent_pane_metadata_in(&panes, &instance.id, &instance.title)?
else { return Ok(None) };
if pane.pane_dead { return Ok(None) }
```

`agent_pane_metadata_in` (`src/tmux/mod.rs:1248-1255`) derives the expected
tmux session name, falls back to a shape match on the durable `_<id8>` tail
when the title moved, and returns the `PaneMetadata` that carries `pane_id`
(`src/tmux/mod.rs:1704-1725`). The pane id is therefore resolved correctly
inside AoE; it is simply not exposed over HTTP.

Live, targeted at the session:

```
$ tmux list-panes -t aoe_AOE_e252106f -F '#{pane_id} idx=#{pane_index} dead=#{pane_dead} cmd=#{pane_current_command} pid=#{pane_pid}'
%0 idx=0 dead=0 cmd=bash pid=3058123
```

`%0` is exactly the `TMUX_PANE` value observed in the OpenCode TUI's
environment. The reverse lookup works too:

```
$ tmux display-message -p -t %0 '#{session_name} | #{session_id} | #{socket_path}'
aoe_AOE_e252106f | $0 | /tmp/tmux-1000/default
```

### Socket resolution

`tmux_socket()` (`src/tmux/mod.rs:130-145`) resolves, in order:

1. `AOE_TMUX_SOCKET` set: that path, passed as `tmux -S <path>`
   (`src/tmux/mod.rs:134-138`).
2. Debug and test builds: an isolated socket
   (`src/tmux/mod.rs:151-173`).
3. `tmux.socket_name` in the AoE config: that name, passed as `tmux -L <name>`
   (`src/tmux/mod.rs:139-142`, `src/tmux/mod.rs:176-180`). A name with a path
   separator is refused (`src/tmux/mod.rs:186-200`).
4. Release builds otherwise: tmux's default socket, no flag
   (`src/tmux/mod.rs:128-129`).

Every tmux invocation must go through `tmux_command()`
(`src/tmux/mod.rs:207-225`); a bare `Command::new("tmux")` would hit the
default socket and split state across two servers.

On this machine: `AOE_TMUX_SOCKET` is not in the daemon's environment (grep
count 0), the `[tmux]` block of `~/.config/agent-of-empires/config.toml` has no
`socket_name` (it holds only `clipboard`, `mouse`, `status_bar`, `vt_live`), and
`tmux display-message -p '#{socket_path}'` reports
`/tmp/tmux-1000/default`. So the default socket is in use.

## Fact 3: the OpenCode TUI plugin can read the process environment

The TUI plugin module is imported into the OpenCode TUI process and its
`setup` runs there, in the same Bun runtime that owns the renderer. The
bundled loader in `~/.opencode/bin/opencode` (a Bun single-file executable)
imports the plugin module and calls `setup` with the live context, and the
same module reads `process.cwd()`, so `process.env` in a TUI plugin is the TUI
process's own environment.

The official docs describe that context as holding the renderer and the UI APIs
(`context.ui.toast.show`, `context.ui.router.navigate`,
`context.data.listen`), which only exist inside the TUI process
(https://opencode.ai/v2/docs/build/plugins/cli). The server-part docs show
`process.env` use inside a plugin
(https://opencode.ai/v2/docs/build/plugins/server, `process.env.GITHUB_TOKEN`),
and the local plugin `~/.config/opencode/plugins/td/index.ts:186` reads
`process.env.HOME` the same way.

Consequence: `process.env.TMUX_PANE` inside the TUI plugin is the pane id of
the pane that hosts that TUI, which is the value proved in Fact 1.

## Fact 4: the identity travels through the bridge RPC payload

The RPC contract is ours. `Rpc.define` takes `methods` and `events`, each with
a JSON Schema, and the docs state that event data must be an object
(https://opencode.ai/v2/docs/build/plugins/rpc). The prototype's
`.opencode/plugins/aoe-bridge/rpc.ts` already declares `sessionSelected` with
`additionalProperties: false`, so a new field has to be added to the schema,
not just to the payload.

The relay itself is proven end to end
(`docs/research/opencode-session-listing-plugin.md:507-536`): the server part
registers the RPC and re-emits it as the event, the TUI part listens and
navigates in place. The wire details that cost debugging are recorded at
`docs/research/opencode-session-listing-plugin.md:526-530`:

- the body nests the method input under `"input"`;
- the location is the deepObject query param
  `?location[directory]=<abs dir>`.

The event also carries `location`, and the RPC docs say external clients
receive events from every location, so a subscriber must check `event.location`
when it matters (https://opencode.ai/v2/docs/build/plugins/rpc). That is the
directory-level filter that already exists; the pane id is the finer filter
that is missing.

## The chosen chain

Worker side, in the AoE plugin worker (a child of `aoe serve`):

1. The dashboard click reaches the worker as a plugin action. The firing AoE
   session id is merged into the action params as `session_id`
   (`src/server/api/plugins.rs:499-506`), and the call is forwarded to the
   worker as a JSON-RPC notification (`src/server/api/plugins.rs:508`).
2. Resolve the AoE session's tmux session name:
   `GET http://127.0.0.1:8080/api/sessions` (add `AOE_DAEMON_TOKEN` or a
   passphrase if the daemon is not `--no-auth`), find the row with
   `id == session_id`, read `agent_pane.tmux_session` and `agent_pane.state`.
   Require `state == "alive"`.
3. Resolve the agent pane id with tmux, using the socket rule above:
   `tmux [-S <path> | -L <name>] list-panes -t <tmux_session> -F '#{pane_id} #{pane_index} #{pane_dead}'`,
   and take the row whose `pane_index` is 0. Reject the row when `pane_dead` is 1.
   Validate the server by checking that the session name it answered for ends
   with the expected `_<id8>` tail (`src/tmux/mod.rs:902-907`); if a candidate
   socket does not hold that session, try the next candidate.
4. Call the bridge:
   `opencode api post "/api/rpc/aoe-bridge/selectSession?location[directory]=<abs dir>" --data '{"input":{"sessionID":"<ses id>","paneId":"%0"}}'`.
   The `opencode api` CLI handles the OpenCode server credentials; the RPC
   route answers 401 without them, and the credential lives in
   `~/.config/opencode/service.json`.

Bridge server part (`.opencode/plugins/aoe-bridge/index.ts`):

```ts
selectSession: async (input) => {
  const { sessionID, paneId } = input as { sessionID: string; paneId: string }
  await bridge!.events.emit("sessionSelected", { sessionID, paneId })
  return {}
}
```

The event schema in `rpc.ts` gains `paneId` as a required string.

Bridge TUI part (`.opencode/plugins/aoe-bridge/tui.ts`):

```ts
const stop = context.data.listen(({ details }) => {
  if (!String(details?.type ?? "").includes("sessionSelected")) return
  const paneId = details?.data?.paneId
  if (paneId !== process.env.TMUX_PANE) return   // not for me: stay silent
  context.ui.router.navigate({ type: "session", sessionID })
})
```

What the TUI does when the event is not for it: nothing. No navigation, no
toast, no error. The current prototype toasts on every event
(`.opencode/plugins/aoe-bridge/tui.ts`), which is what makes the broadcast
visible; the targeting version returns before the toast.

## Edge cases

**Dead pane.** `agent_pane.state` is `dead`, or tmux reports `pane_dead == 1`.
The worker refuses before sending and the page says the pane is not alive. If a
stale send slips through, no TUI matches the id, because the TUI process is
gone with the pane. AoE keeps a dead pane around with `remain-on-exit on`
(`src/tmux/session.rs:608-641` calls `respawn-pane -k`, which reuses the same
pane id).

**Respawned pane, new pane id.** AoE's normal restart is kill-session plus
new-session, which mints a new tmux session with a new pane id; tmux pane ids
are monotonic per server and are never reused. The worker resolves the pane id
at click time, so a restart between opening the page and clicking is fine. A
restart between the resolve step and the send leaves a stale pane id, and the
switch silently does nothing. Mitigation: resolve immediately before sending
(the chain above already does), and treat a silent no-op as a signal to retry
once with a fresh resolve.

**tmux server restart.** Pane ids restart from `%0`, so a stale payload could
match an unrelated pane. Mitigation: put the socket path in the payload as well
and compare it with the first field of `process.env.TMUX`
(`/tmp/tmux-1000/default,3058122,0`; the first field is the socket path on
tmux 3.x, the socket name on older tmux).

**Non-tmux structured sessions.** An ACP session has no tmux pane at all:
`aoe ps` lists substrate `acp` rows such as `9aff8051` and `fa897f8c`, whose
process is `aoe __acp-runner ... -- opencode acp`. There is no OpenCode TUI
there and no `TMUX_PANE` to name, so the in-place switch does not exist for
those sessions. The page must detect the substrate (the API row's
`agent_pane.state` is `absent` and there is no `tmux_session`) and degrade
instead of offering a switch.

**OpenCode TUI outside AoE.** A TUI started in a plain terminal has no
`TMUX_PANE`, so it never matches and never switches. That is the desired
behaviour, and it is also why the TUI must compare rather than act blindly.

**Two AoE sessions in the same directory.** They are separate tmux sessions
with separate pane ids, so each TUI matches only its own. This is the case the
ticket is really about, and it is also the case that decides the openSession
close target in the map: the switch and the close both name the same AoE
session, so the page can close to a specific session rather than to "some
session in this directory".

**Bridge missing.** Unchanged from the settled decision: detect and warn.

## Hardening, if the respawn race matters

Carry the durable AoE session id in the payload next to the pane id, and let
the TUI resolve its own identity: `TMUX_PANE` plus the socket from
`process.env.TMUX` give `tmux -S <socket> list-panes -a -F '#{session_name}|#{pane_id}'`,
the row whose pane id equals `process.env.TMUX_PANE` gives the tmux session
name, and the `_<id8>` tail of that name is the AoE session id prefix
(`src/tmux/mod.rs:902-907`). Comparing the id8 tail instead of the pane id
survives a session restart, at the cost of one tmux fork in the TUI per
event. The pane id stays the cheap check; the id8 tail is the durable one.

## Sources

| Fact | Source |
|---|---|
| Pane env file, mode, exports | `src/tmux/utils.rs:10`, `src/tmux/session.rs:2496-2524` |
| Pane env contents, tmux-owned keys | `src/session/instance/execution.rs:1580-1598`, `src/tmux/session.rs:2441-2466` |
| `AOE_INSTANCE_ID` launcher, hook-gated | `src/session/instance/hooks.rs:15-43`, `src/agents.rs:669-712` |
| tmux session name, durable id tail | `src/tmux/session.rs:373-376`, `src/tmux/mod.rs:291`, `src/tmux/mod.rs:902-907` |
| Socket resolution rule | `src/tmux/mod.rs:130-145`, `src/tmux/mod.rs:176-200`, `src/tmux/mod.rs:207-225` |
| AoE's own list-panes scan, agent pane filters | `src/tmux/mod.rs:1434-1443`, `src/tmux/mod.rs:1689-1702` |
| Canonical session id to agent pane resolution | `src/server/api/sessions/ensure.rs:207-216`, `src/tmux/mod.rs:1248-1255`, `src/tmux/mod.rs:1704-1725` |
| API `agent_pane`, no pane id | `src/server/api/sessions/model.rs:62`, `src/server/api/sessions/lifecycle.rs:3855-3863` |
| Plugin action carries the AoE session id | `src/server/api/plugins.rs:499-508` |
| Dead pane respawn keeps the pane id | `src/tmux/session.rs:608-641` |
| OpenCode TUI plugin API | https://opencode.ai/v2/docs/build/plugins/cli |
| OpenCode RPC methods, events, schemas | https://opencode.ai/v2/docs/build/plugins/rpc |
| OpenCode server plugin, `process.env` | https://opencode.ai/v2/docs/build/plugins/server |
| Proven bridge prototype | `docs/research/opencode-session-listing-plugin.md:507-576` |
| Prototype sources | `.opencode/plugins/aoe-bridge/{index,rpc,tui}.ts` |

Live probes, all read-only, run on this machine against
`e252106fa39f43f8`:

| Probe | Result |
|---|---|
| `aoe ps`, `aoe session show e252106fa39f43f8` | session alive, tool opencode |
| `tr '\0' '\n' < /proc/3058136/environ` | `TMUX_PANE=%0`, no `AOE_*` |
| `tr '\0' '\n' < /proc/3058123/environ`, `/proc/3058134/environ` | no `AOE_*` |
| `ps -eo pid,ppid,command` | worker 3217819 is a child of daemon 3052805 |
| `curl -s http://127.0.0.1:8080/api/sessions` | 200, `agent_pane.tmux_session = aoe_AOE_e252106f` |
| `tmux list-panes -t aoe_AOE_e252106f -F '#{pane_id} #{pane_index} #{pane_dead}'` | `%0 0 0` |
| `tmux display-message -p -t %0 '#{session_name} \| #{socket_path}'` | `aoe_AOE_e252106f`, `/tmp/tmux-1000/default` |
| `grep -c AOE_TMUX_SOCKET < /proc/3052805/environ` | 0 |
| `aoe hooks status` | not approved, no opencode target |
