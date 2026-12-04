# Bridge-alive detection: how the AOE page learns that the aoe-bridge is usable

Ticket: `.aoe/wayfinder/tickets/T2-bridge-alive-detection.md` (wayfinder map
`.aoe/wayfinder/map.md`). Live machine: OpenCode v2.0.25, background service
`http://127.0.0.1:49374`, live location
`/home/zeekhuge/projects/agent-of-empires/latest`.

Both the wayfinder directory and the sibling research note
`docs/research/opencode-session-listing-plugin.md` live outside this branch:
`.aoe/` is git ignored and the sibling note is untracked in the `latest`
worktree. The citations to them point at the local checkout.

Every probe below is read only. No `selectSession` call was fired with a real
session id on the live location, and nothing was switched, restarted or
killed.

## 1. Verdict

| Question | Answer |
| --- | --- |
| Cheapest reliable probe | `GET /api/plugin?location[directory]=<dir>`, find the `aoe-bridge` entry, read `state.status` and `features` |
| Cost, warm | 1.4 ms min, 2.1 ms median, 66 ms max over 20 samples; 10,947 byte response, 90 entries |
| Cost, cold location | 63 ms to 1.0 s for the first probe of a directory the server has not loaded yet |
| Cost through the CLI | 0.17 s to 0.21 s per call, because every `opencode api` call spawns the CLI |
| Can the worker see "TUI part not loaded"? | No. Nothing on the HTTP surface reports it |
| Can the worker see "bridge absent"? | Yes, definitively |
| Recommended cadence | Probe on page open, cache per directory for 60 s |

## 2. The three server-side states, and what each looks like

The OpenCode API splits the bridge into two independent parts
(`docs/research/opencode-session-listing-plugin.md:507-536`): a server part
that registers the `aoe-bridge` RPC, and a TUI part that listens for the
`sessionSelected` event and navigates the running TUI. The server part loads
per location; the TUI part loads once per TUI client, at TUI startup
(`docs/research/opencode-session-listing-plugin.md:531-533`).

The three states a worker can hit, and the exact wire shape of each.

### 2.1 Bridge absent at this location

```
GET /api/plugin?location[directory]=%2Ftmp
```
```json
{"location":{"directory":"/tmp"},"data":[]}
```

HTTP 200, zero plugin entries. The same route for the live location returns 90
entries, one of which is the bridge, so the list is location scoped.

### 2.2 Bridge present, server part healthy

```
GET /api/plugin?location[directory]=%2Fhome%2Fzeekhuge%2Fprojects%2Fagent-of-empires%2Flatest
```
```json
{"id":"aoe-bridge",
 "source":{"type":"local","path":"/home/zeekhuge/projects/agent-of-empires/latest/.opencode/plugins/aoe-bridge/index.ts"},
 "features":{"server":true,"tui":true,"rpc":true},
 "state":{"status":"active"}}
```

`features.rpc: true` means the plugin package exposes an RPC,
`features.tui: true` means it exposes a TUI part, and `state.status: "active"`
means the server part finished loading. Together they imply the `aoe-bridge`
RPC is registered at this location, because the registration happens inside
the server part's `setup`
(`.opencode/plugins/aoe-bridge/index.ts:16-22`).

### 2.3 Bridge present, server part failed to load

`Plugin.State` has exactly two variants in the running server's own OpenAPI
document (`GET http://127.0.0.1:49374/openapi.json`,
`components.schemas.Plugin.State`; the newer published document at
`https://opencode.ai/docs/openapi.json` has the same two variants):

```json
{"status":"active"}
{"status":"failed","error":"<message>","ref":"<reference>"}
```

So a broken bridge is visible, with the load error, from the same route.

### 2.4 The RPC route as a second opinion

```
POST /api/rpc/aoe-bridge/<method>?location[directory]=<dir>
Content-Type: application/json
{"input":{}}
```

Three observed answers, all HTTP 400:

| Situation | Body |
| --- | --- |
| RPC registered at the location, method unknown | `{"_tag":"RpcError","type":"rpc.method_not_found","message":"Unknown RPC method: aoe-bridge.__aoe_probe__"}` |
| RPC not registered at the location | `{"_tag":"RpcError","type":"rpc.unavailable","message":"RPC is unavailable: aoe-bridge"}` |
| Location has no bridge at all | `{"_tag":"RpcError","type":"rpc.unavailable","message":"RPC is unavailable: aoe-bridge"}` |

The second row was produced with a made-up rpc id
(`POST /api/rpc/__no_such_rpc__/x`), the third with the real rpc id at
`/tmp`.

The first row is the safe way to ask "is the RPC registered here". The method
name must not be `selectSession`: the bridge defines `selectSession` as its
only method (`.opencode/plugins/aoe-bridge/rpc.ts:13-23`), so a name that
cannot exist resolves nothing and no handler runs. Measured cost, warm:
1.4 ms min, 1.6 ms median, 15 ms max over 20 samples, 106 byte response.

A real `selectSession` call answers `{"output":{}}` with exit code 0, recorded
by the prototype worker at
`~/.config/agent-of-empires/plugin-workers/dev.zeekhuge.opencode-sessions-proto_3abe3ba6-eef6-4315-adbd-6c71e350beaf.log`:

```
selectSession ses_de1c9e907ffeFRypVoWVwQWW0v -> exit 0: {"output":{}}
```

That call has a real side effect: the TUI navigates. It is not a probe.

## 3. Fact 2: "server part up, TUI part not loaded" is invisible from outside

The ticket asks whether the worker can tell "server part registered but no
TUI part running" from "plugin absent entirely". The answer splits in two.

**"Plugin absent" is visible.** The plugin is missing from `/api/plugin`, and
the RPC route answers `rpc.unavailable`. That case is definitive.

**"TUI part not loaded" is not visible.** Three independent lines of evidence.

1. No HTTP route reports TUI client state. The running server serves its own
   OpenAPI document at `GET /openapi.json` (118 paths, the 2.0.25 contract).
   Its plugin surface is `/api/plugin`, `/api/plugin/check` and
   `/api/plugin/update`, and no path in it mentions a client, a connection or
   a TUI. The newer published document
   (`https://opencode.ai/docs/openapi.json`, 161 paths, adds
   `/api/plugin/gui` and the experimental tree) has no such route either. The
   TUI-side plugin list (`plugins.list()` in
   `~/.opencode/node_modules/@opencode-ai/plugin/dist/tui.d.ts`, returning
   `{id, source, spec, target, enabled, active}`) is an in-process API. The
   TUI plugin guide documents the same split: the TUI part is "the `./tui`
   part of a plugin package"
   (`https://opencode.ai/v2/docs/build/plugins/cli`, "Publish and load").

2. `features.tui` describes the package, not a live client. `Plugin.Features`
   is a set of optional booleans (`server`, `tui`, `rpc`), while
   `Plugin.State` is where load status lives. The bridge reports
   `features: {"server": true, "tui": true, "rpc": true}` and
   `state: {"status": "active"}` whether or not any TUI has loaded the TUI
   part.

3. The server part never waits for the TUI. The handler emits the event and
   returns immediately (`.opencode/plugins/aoe-bridge/index.ts:17-21`):

   ```ts
   selectSession: async (input) => {
     const { sessionID } = input as { sessionID: string }
     await bridge!.events.emit("sessionSelected", { sessionID })
     return {}
   },
   ```

   The TUI part is a separate subscriber
   (`.opencode/plugins/aoe-bridge/tui.ts:21-35`). If no TUI client is
   subscribed, the emit reaches nobody and the call still returns
   `{"output":{}}`. A successful `selectSession` and a successful `selectSession`
   that switched nothing are byte for byte identical to the caller.

**Consequence for the warning.** The case the warning has to cover is not
"bridge missing", which is detectable. It is "bridge installed and its server
part healthy, but the OpenCode TUI in front of the user started before the
bridge existed, so the TUI part is not loaded". That case looks exactly like
success from outside. The warning must therefore be worded as a possibility,
not as a diagnosis.

## 4. What the log says, and why it cannot answer the question

`~/.local/share/opencode/log/opencode.log` holds both `role=server` and
`role=cli` lines.

A TUI start logs a plugin reconciliation with a count. For the live location,
run `29b0feda`, which started as `args="[\"-c\"]"` at `11:15:42`:

```
timestamp=2026-12-04T11:15:44.156Z level=INFO run=29b0feda message="plugin reconciliation started" component=plugin id=1 role=cli
timestamp=2026-12-04T11:15:44.511Z level=INFO run=29b0feda message="plugin reconciliation completed" component=plugin id=1 durationMs=354 plugins=15 role=cli
```

The two TUI clients in `/home/zeekhuge` (runs `e7795b7d` and `a6f047d6`) log
`plugins=14` for the same message. The count is per location: the live
location has one extra local plugin package, the bridge. It is not the server
side list length, since the home location has 89 plugins and logs 14, and it
is not the number of plugins that expose a TUI part, since the home location
has one. The arithmetic fits plugin packages: the home location's 3 local
packages plus 11 others, and 15 in the live location once the bridge's
package is added.

The count names no plugin and no part, so it cannot say whether the bridge's
TUI part loaded. It is also a client side log line: the worker cannot tell
which run id belongs to the TUI the user is looking at. The server side logs
the plugin load itself (`message="loading plugin" id=.../aoe-bridge
entrypoint=file://.../index.ts`, plus file watchers on `index.ts` and
`rpc.ts`), which says the server part is up and nothing about TUI clients.

Log reading is not a probe. It is a file read outside the API contract, it
rotates, and it cannot answer the only question that matters.

## 5. Transport: raw HTTP beats the CLI for a probe

The background service URL and password live in
`~/.local/state/opencode/service.json`:

```json
{"id":"8ab82e42-...","version":"2.0.25","url":"http://127.0.0.1:49374","pid":3781572,"password":"..."}
```

Basic auth with the username `opencode` and that password returns 200; any
other username, or a bearer token, returns 401. The OpenAPI document declares
no security schemes, so this is a local implementation detail.

The CLI works too, but with two traps.

Trap one, the location parameter. The CLI ignores `--param`, in both
spellings, and defaults the location to the server's own working directory:

```
$ cd /home/zeekhuge/projects/agent-of-empires/latest
$ opencode api get /api/plugin
{"location":{"directory":"/home/zeekhuge"},...}
```

The query string has to be part of the path instead, which is what the
prototype did (`~/.config/agent-of-empires/plugins/dev.zeekhuge.opencode-sessions-proto/worker.py:39`):

```
$ opencode api get "/api/plugin?location[directory]=/home/zeekhuge/projects/agent-of-empires/latest"
{"location":{"directory":"/home/zeekhuge/projects/agent-of-empires/latest"},...}
```

Trap two, the cost. Every CLI call spawns the process: 0.17 s to 0.21 s for
`opencode api get`, 0.10 s to 0.38 s for `opencode api post`, against 1.4 ms
to 2.1 ms for the same request over raw HTTP.

A third reason to prefer raw HTTP for the probe: `opencode api` may start the
background service when none is healthy
(`https://opencode.ai/v2/docs/api`). A liveness probe should not be able to
spawn the thing it is probing for.

The CLI exit behaviour the worker can rely on: exit 0 with the body on stdout
for 200, exit 1 with the error body on stdout and `HTTP 400 Bad Request` on
stderr for 400.

## 6. Cost table

All timings from the live service, warm location, 20 samples each unless
noted.

| Probe | Transport | Latency | Bytes |
| --- | --- | --- | --- |
| `GET /api/plugin?location[directory]=<dir>` | raw HTTP | 1.4 ms min, 2.1 ms median, 66 ms max | 10,947 |
| `POST /api/rpc/aoe-bridge/<unknown method>` | raw HTTP | 1.4 ms min, 1.6 ms median, 15 ms max | 106 |
| `GET /api/location?location[directory]=<dir>` | raw HTTP | 0.8 ms to 1.0 ms | 148 |
| `GET /api/info` | raw HTTP | 0.8 ms warm, 43 ms cold | 138 |
| `GET /api/plugin?location[directory]=<dir>` | `opencode api` | 0.17 s to 0.21 s | 10,947 |
| `POST /api/rpc/aoe-bridge/<unknown method>` | `opencode api` | 0.10 s to 0.38 s | 106 |

Cold location, the first probe of a directory the server has not loaded:
63 ms to 73 ms for `/api/plugin`, 1.01 s for the RPC route. The location is
then loaded and later probes cost 1.4 ms to 2.1 ms.

Cheaper status routes exist but carry no plugin information:
`GET /api/info` returns only version, pid and urls; `GET /api/location`
resolves the directory and its project id; `POST /api/plugin/check` is
"Check one or all package plugins for available updates", a network round trip
to the package registry, and not a liveness signal.

## 7. Chosen probe and its exact wire shape

```
GET http://127.0.0.1:<port>/api/plugin?location%5Bdirectory%5D=<urlencoded abs dir>
Authorization: Basic base64("opencode:" + <password from ~/.local/state/opencode/service.json>)
Accept: application/json
```

200 response, the shape to look for:

```json
{
  "location": {"directory": "/abs/dir"},
  "data": [
    {
      "id": "aoe-bridge",
      "source": {"type": "local", "path": "/abs/dir/.opencode/plugins/aoe-bridge/index.ts"},
      "features": {"server": true, "tui": true, "rpc": true},
      "state": {"status": "active"}
    }
  ]
}
```

Decision table the worker applies to the result:

| `/api/plugin` result | Meaning | Page state |
| --- | --- | --- |
| no entry with `id` `aoe-bridge` | bridge not installed for this OpenCode | warn "not installed" |
| entry with `state.status` `failed` | server part threw while loading | warn "failed to load" and show `state.error` |
| entry with `state.status` `active` and `features.rpc` true | server part is up; TUI part state unknown | soft hint, worded for the ambiguity |
| entry with `state.status` `active` and no `features.rpc` | plugin loaded but exposes no RPC | warn "not a bridge build" |

The directory in `location[directory]` is the active AoE session's directory.
The worker gets it from the host's `sessions.list`, whose rows carry
`project_path` (`src/plugin/host_api.rs:207`, `src/plugin/host_api.rs:475-506`).

One correction to the ticket's framing: the production bridge is a global
plugin, stowed at `~/dotfiles/opencode.v2/.config/opencode/plugins/`, next to
`btw-extensions`, `notify-user` and `td`. A global plugin loads at every
location, so once the bridge is installed its entry appears in the
`/api/plugin` list of every directory. "Absent from the list" therefore means
"not installed at all", not "not installed for this directory".

## 8. Warning wording

The wording has to hold for the case fact 2 found: the server part is healthy
and the TUI part may or may not be loaded. A definitive "restart OpenCode"
would be wrong when the TUI part is already loaded, and a silent page is wrong
when it is not. So the page says what it knows and what it cannot know.

Bridge absent:

> **OpenCode bridge not installed.**
> The aoe-bridge plugin is not present in this OpenCode install. Install it
> and restart OpenCode. Switching OpenCode sessions from this page stays
> unavailable until then.

Bridge present but the server part failed:

> **OpenCode bridge failed to load.**
> The aoe-bridge plugin is installed, but its server part failed to load:
> `<state.error>`. Restart OpenCode. If it keeps failing, check the OpenCode
> logs for the plugin.

Bridge present and healthy, TUI part state unknown:

> **OpenCode may need a restart.**
> The aoe-bridge plugin is installed and its server part is running, but
> OpenCode loads the bridge's TUI part only when OpenCode starts. If this
> OpenCode instance was already running when the bridge was installed or
> updated, switching a session will do nothing. Restart OpenCode once to pick
> it up.

The third wording is the one the ticket asks for. It names the two things the
worker actually knows (the plugin is installed, the server part is running),
states the thing it cannot know (whether the running TUI loaded the TUI part),
and gives the fix that is correct in both cases.

## 9. Removing the ambiguity, since the bridge is ours

The bridge is a plugin pair this project ships
(`.aoe/wayfinder/map.md`, "Settled before this map"), so the ambiguity does
not have to survive. Two additions to the bridge remove it.

1. The server part keeps a per directory set of TUI clients that announced
   themselves, and exposes a `status` method on the `aoe-bridge` RPC:

   ```
   POST /api/rpc/aoe-bridge/status?location[directory]=<dir>
   {"input":{}}
   200 {"output":{"tui":true,"clients":1}}
   ```

2. The TUI part announces itself at startup, through the client it already
   has (`context.client`, documented in the RPC guide at
   `https://opencode.ai/v2/docs/build/plugins/rpc`, "Call" and "Plugin"), and
   passes its own directory so the server part files it under the right
   location.

The announcement goes stale when a TUI dies without unannouncing, so the
server part needs a TTL or a heartbeat. A TTL of a few minutes, refreshed by
the TUI, is enough for a warning whose fix is "restart OpenCode".

With that in place the third warning becomes two: "no TUI client has the
bridge loaded, restart OpenCode" when the count is zero, and no warning at
all when it is not.

## 10. Cadence

Probe on page open, and cache the result per directory for 60 s.

Reasons:

- The state changes only when the bridge is installed or updated, or when
  OpenCode restarts. All three are rare and user initiated.
- The cold cost of the first probe for a directory the server has not loaded
  is 63 ms to 1.0 s. Caching keeps that off the page open path.
- The warm cost of 1.4 ms to 2.1 ms is negligible over raw HTTP, but 0.17 s
  to 0.21 s over the CLI, which is visible as a page delay.
- 60 s is short enough that a user who restarts OpenCode and reloads the page
  sees the warning clear without a manual refresh cycle, and long enough that
  navigation inside the dashboard does not re-probe.
- Do not probe per row or per render. One probe per directory per TTL window.

## 11. What was not tested

- A bridge whose server part fails to load was not produced. The `failed`
  variant of `Plugin.State` is cited from the running server's OpenAPI
  document, not observed.
- The `announce` and `status` additions in section 9 are a design, not a
  measurement. They are not part of the shipped probe.
- Version drift beyond 2.0.25 was not checked. The running server's OpenAPI
  document (118 paths) is the 2.0.25 contract; the published document (161
  paths) is newer. Both agree on `/api/plugin`, on the `Plugin.Info`,
  `Plugin.State` and `Plugin.Features` shapes this probe relies on, and on
  `/api/rpc/{rpcID}/{method}`. The published one adds `gui` to
  `Plugin.Features` and adds `/api/plugin/gui`, neither of which the probe
  depends on.
