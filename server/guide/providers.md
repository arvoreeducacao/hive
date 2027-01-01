# Agent providers

The agent CLIs a seat runs on: install, sign-in, logins, models, effort, limits, failover and moving a chat between providers.

## The providers at a glance

A provider is an agent CLI that the Hive starts for a chat. The Hive does not ship a model or an API key of its own: each chat runs the CLI installed on the machine, with that CLI's own sign-in.

| Id | Name in the app | Program | How the Hive drives a chat | Sign-in command |
|---|---|---|---|---|
| `claude` | Claude | `claude` | the Claude Agent SDK, one process per chat | `claude auth login` |
| `codex` | Codex | `codex` | `codex app-server`, one per chat (JSON-RPC) | `codex login` |
| `kimi` | Kimi | `kimi` | `kimi acp`, one per chat (Agent Client Protocol) | `kimi login` |
| `kiro` | Kiro | `kiro-cli` | `kiro-cli acp --trust-all-tools`, one per chat | `kiro-cli login --use-device-flow` |
| `cursor` | Cursor | `cursor-agent` | `cursor-agent acp`, one per chat | `cursor-agent login` |
| `gemini` | Gemini | `gemini` | `gemini --acp --yolo --skip-trust`, one per chat | `gemini` (interactive) |
| `antigravity` | Antigravity | `agy` | `agy acp --dangerously-skip-permissions`, one per chat | `agy` (interactive) |
| `opencode` | OpenCode | `opencode` | `opencode serve` on 127.0.0.1, one per chat | `opencode auth login` |

Claude is the default. Each of the others works without any Claude subscription: the title of a new chat is also guessed by the chat's own provider.

## The providers screen

Open it with "providers and accounts" in the command palette, in the "everything else" menu (⋯), or with ⌥A on macOS (Ctrl+Shift+A elsewhere). Its title is "Providers", "the agents this hive can seat, and their logins".

- The left column lists every provider with its version and a status: "not installed", "turned off", "signed out", "authenticated", or "{n} logins". A version with an arrow (`1.2 → 1.3`) means a newer one is out.
- Each row has a switch. Off: "its models leave every picker, chats already open keep running". The switch does not move while the CLI is not installed.
- "check again" reads the binaries, versions and logins again. The screen rereads them every 30 seconds while open.
- The right side has three tabs: "Accounts" (the logins), "Configuration" (how the Hive runs it) and "Models" (what it can run here).

A provider appears in the model pickers only when it is on, installed and signed in. When one of those is missing, the picker says why: "{name} is turned off in providers", "{name} is not installed on this machine", or "nobody is signed in to {name} — open providers to sign in".

## Installing a provider CLI

The providers screen installs a missing CLI for you. Pick the provider, then click "install {name}" under its name. The line under the button shows the same command, to run it in a terminal instead.

| Provider | What "install" runs on macOS and Linux | On Windows |
|---|---|---|
| Claude | `curl -fsSL https://claude.ai/install.sh \| bash` | `irm https://claude.ai/install.ps1 \| iex` |
| Codex | `npm install -g @openai/codex@latest` | the same |
| Gemini | `npm install -g @google/gemini-cli@latest` | the same |
| OpenCode | `npm install -g opencode-ai@latest` | the same |
| Kiro | `curl -fsSL https://cli.kiro.dev/install \| bash` | `irm https://cli.kiro.dev/install.ps1 \| iex` |
| Cursor | `curl -fsS https://cursor.com/install \| bash` | `irm 'https://cursor.com/install?win32=true' \| iex` |
| Antigravity | `curl -fsSL https://antigravity.google/cli/install.sh \| bash` | `irm https://antigravity.google/cli/install.ps1 \| iex` |
| Kimi | `curl -fsSL https://code.kimi.com/kimi-code/install.sh \| bash` | `irm https://code.kimi.com/kimi-code/install.ps1 \| iex` |

On Windows the Hive runs the command in PowerShell. After the install, the Hive adds the installer's folder to its own PATH and reads the providers again: `~/.local/bin` (`~/.kimi-code/bin` for Kimi) on macOS and Linux; `%USERPROFILE%\.local\bin` (Claude), `%LOCALAPPDATA%\cursor-agent` (Cursor), `%LOCALAPPDATA%\agy\bin` (Antigravity) and `%USERPROFILE%\.kimi-code\bin` (Kimi) on Windows. Kiro on Windows is an MSI that writes the PATH of the system. Then sign in on the same screen. If that folder was not on your login shell's PATH, the screen asks you to quit the Hive and open it again, so new chats find the CLI.

The Hive finds each CLI by its program name on the PATH it took from your login shell when it started. If you install a CLI in a terminal while the app is open, quit the app and open it again, then click "check again".

- Claude: the Hive ships a Claude binary of its own, inside the Claude Agent SDK. If a `claude` on the PATH (or in `~/.local/bin`) is at least as new, chats use that one; else they use the bundled one. The providers screen then says "chats use the claude that came with the hive ({version}) until this one is at least as new". `HIVE_CLAUDE=bundled` always uses the bundled one. The welcome suggests `npm install -g @anthropic-ai/claude-code`.
- npm packages the Hive knows for update checks: `@openai/codex` (Codex), `@google/gemini-cli` (Gemini), `opencode-ai` (OpenCode), `@anthropic-ai/claude-code` (Claude).
- Kiro, Cursor, Antigravity and Kimi come from their vendors' own installers. The Hive recognizes these native installs: `~/.local/bin/kiro-cli`, `~/.local/share/cursor-agent/`, `~/.local/bin/agy`, `~/.kimi-code/bin/`.
- The welcome's machine check passes with Claude signed in, or with any other of these CLIs installed.
- The "Configuration" tab's "binary path" tells the providers screen where the CLI is (for "installed", the version and updates). Chats still start the CLI by its program name from the PATH.
- On Windows a CLI installed with npm is a `.cmd` file on the PATH. A chat (in a terminal or not), its sign-in, sign-out and version check run the script that file names with node, or the `.exe` its package ships, with no `cmd.exe` in between, so a prompt reaches the CLI as it was typed. Only a `.cmd` the Hive cannot read goes through `cmd.exe`, with every argument escaped.

## Signing in

1. Open the providers screen and pick the provider.
2. On the "Accounts" tab, click "sign in" on the `default` row (the CLI's own login).
3. The CLI's own sign-in opens live in a terminal inside the screen: "the CLI's own sign-in, live — pick with the arrows, paste a key, the links open outside". Links open in your normal browser.
4. When the sign-in lands, the row turns green by itself ("when the sign-in lands, the login below turns green on its own"). "cancel" closes it.

The sign-in runs in a hidden tmux session named `hive-auth-<provider>` (a native terminal on Windows), so macOS and Linux need tmux for it. You can also sign in from your own terminal with the command in "The providers at a glance"; then click "check again".

How the Hive reads "who is signed in": Claude asks `claude auth status`. Codex, Kimi, Cursor, Gemini and OpenCode are read from their own files. Kiro asks `kiro-cli whoami`. Antigravity asks `agy models`. A row that says "could not ask this login who it is" means the CLI did not answer.

## More than one login per provider

A second login (a work account and a personal one, for example) is a separate home for the CLI, with its own sign-in and its own plan limit.

1. On the "Accounts" tab, click "+ Add account", type a nickname (lowercase letters, numbers and dashes, starting with a letter or a number; not `default`, not an email).
2. Click "Sign in to {name}", and finish the CLI's sign-in in the live terminal. You pick the real account in the browser sign-in; the nickname is only a label.
3. On the CLI's own login (`CLI` badge, backed by `~/.claude` or the CLI's home), you can click "Switch account" to sign out and sign in with another account, rename its display label, pause it in the Hive while keeping your terminal signed in, or sign out of the CLI without deleting settings, skills or plugins.
4. "Remove account" on an extra login deletes the folder that holds that sign-in and runs the CLI's logout first when the CLI has one. Chats on it keep running until they close.

Limits on more than one login:

- Antigravity: one login per machine, on every platform. `agy` keeps its logins in the system keyring. Switch accounts inside `agy`.
- Kiro on macOS: one login per Mac. `kiro-cli` reads `XDG_DATA_HOME` on Linux only and keeps its token in the login keychain.
- Cursor on macOS: one login per Mac. `cursor-agent` reads `XDG_CONFIG_HOME` on Linux only and keeps its token in `~/.cursor/auth.json`.

On those, the screen shows "One login for {name} on this machine, with the limit that comes with it." instead of the add field.

## A Claude login with an API key

A Claude login can hold an API key in place of a plan sign-in. Two kinds of key work, and the Hive tells them apart by how they start:

- **Anthropic** (`sk-ant-`). The key pays from the API credits of its Console organization, for example the monthly credits that come with a Max or Ultra plan once a Console organization is linked to it.
- **Vercel AI Gateway** (`vck_`). The chat still runs on Claude Code and on Claude models, but the requests go through the gateway and the Vercel team pays for them. Create the key on the AI Gateway page of the Vercel dashboard.

1. On the "Accounts" tab of Claude, click "+ Add account" and pick the "API key" tab.
2. Enter a nickname and paste the key in "API key, from Anthropic or the Vercel AI Gateway".
3. Set "limit per month, in dollars" and "renews on day" (1 to 28, the day the credits arrive). Then click "save the API key".

The Hive asks whoever made the key, once, whether it works, and does not keep a key that was refused. The key is kept in `api-login.json` inside the login's folder, readable only by you, and is handed to the chat only while the chat runs on that login: an Anthropic key as `ANTHROPIC_API_KEY`, a gateway key as `ANTHROPIC_AUTH_TOKEN` with `ANTHROPIC_BASE_URL` set to `https://ai-gateway.vercel.sh/claude-code`.

In the conversation look the same form is on the "Accounts" page: "Add account", then "Use an API key instead". The "Key" field says whose key was pasted.

- The new login goes to the end of the order, so chats move to it only when the logins before it run out of room (see "Failover").
- Each turn on the key writes what it cost to `api-spend-<year>-<month>.ndjson` in the same folder, one file per month. If that write fails, the chat stops using the key. The cost is the estimate Claude Code reports at list price, not the invoice.
- A chat on the key starts with the money left as its spend cap, so Claude Code stops a turn that would cross the limit. Before each new turn the Hive checks the limit too.
- At the limit, or when what is left this month is too little for a turn ($3, or a quarter of a smaller limit), the key is out of room until the renewal day: the chat moves to the next login with room, or waits for the earliest reset. The row shows "monthly limit reached, back on {date}".
- To change the limit, click "Edit limit" directly on the key's row, set the new limit or renewal day and save. A higher limit brings the key back at once.
- The plan chip shows the key as "API key this month · {spent} of {limit}".

## Where logins live on disk

- `default` is the CLI's own home: `~/.claude`, `~/.codex`, `~/.kimi-code`, `~/.local/share` for Kiro (`~/Library/Application Support` on macOS), `~/.config` for Cursor (`~/.cursor` on macOS), `~/.gemini`, `~/.gemini/antigravity-cli`, `~/.local/share` for OpenCode.
- Extra Claude logins: `~/.hive/accounts/<nickname>/`, used through `CLAUDE_CONFIG_DIR`. It links `CLAUDE.md`, `settings.json`, `plugins`, `projects`, `commands`, `agents` and `skills` from `~/.claude`, and has its own `.claude.json` copied from `~/.claude.json` without the signed-in account.
- Extra logins of the other agents: `~/.hive/providers/<agent>/accounts/<nickname>/`. The CLI's home is mirrored there with links, except the files that hold the sign-in. The variable that points the CLI at it: `CODEX_HOME` (own `auth.json`), `KIMI_CODE_HOME` (own `credentials/` and `oauth/`), `XDG_DATA_HOME` for Kiro and OpenCode (own `kiro-cli/data.sqlite3`, `opencode/auth.json`), `XDG_CONFIG_HOME` for Cursor (own `cursor/auth.json`), `GEMINI_CLI_HOME` for Gemini (own `.gemini/oauth_creds.json` and `.gemini/google_accounts.json`).
- On Windows a symlink needs Developer Mode. Without it, a login links a folder as a junction and a file as a hard link. A SQLite database and its `-wal`, `-shm` and `-journal` files are not linked: the login starts its own. A file saved by replacing it, as `git config` and many editors do, is no longer shared with the logins made before; they keep the version they had.
- Removing a login deletes its folder and the links in it. The files the links point to stay where they are.
- Per provider, next to the logins: `spent.json` (logins out of room, and until when), `order.json` (the fallback order) and `meta.json` (display labels and paused logins). For Claude these are in `~/.hive/accounts/`; for the others in `~/.hive/providers/<agent>/`.

## Which login a chat uses

- A new chat opens on the first login in the order (see "Order of logins") that has room. A login out of room, or an API key at its monthly limit, is skipped.
- In the new-chat form, a login picker appears when the chosen agent has two or more logins. It shows the login the chat will open on. Each option shows the nickname and who it is signed in as. Picking one there opens the chat on it, whatever the order says.
- In an open chat, the account pill in the composer footer appears when the chat's agent has two or more logins. `/account` opens the same picker. Picking a login moves the chat to it.
- Each chat remembers the login it was opened on as its home login.

## Failover: when a login runs out

This works the same on every provider. When a turn ends on a refusal from the provider:

1. If the refusal says the login is signed out, the chat rereads the login once and runs the turn again.
2. Else the login is written in `spent.json` as out of room for the whole machine, until the hour or date the provider gave, such as "resets 2pm (America/Sao_Paulo)" or "regain access on 2027-01-01 at 00:00 UTC" (or 30 minutes when it gave none). A rate limit counts only when it names when it lifts.
3. The next login in the order that still has room takes the chat, and the same turn runs again on it. The chat shows which login took over.
4. When every login is out of room, the message fails and says so, naming the login that comes back first and when. If the reason was a limit, the chat waits for the earliest reset, plus 30 seconds, and runs the refused turn again by itself. It also looks once a minute, and runs the turn sooner if any login gets room. In the conversation look, a drawer above the message box shows the hour, the time left, a bar that fills until then, the hour of each account out of room, the switch "Go on by itself" and, for a chat of this computer, "Leave it aside until then". In the other looks a banner says the same in words.
5. When the home login has room again and the chat is not busy, the chat moves back to it.

A Claude login refused as signed out has no reset time. The Hive asks `claude auth status` about it every 5 minutes, starting 10 minutes after the refusal, and gives it its room back when it is signed in. A login that is really signed out stays out until you sign in again.

A native Claude chat that comes back on a login this machine no longer holds (its folder in `~/.hive/accounts/` was removed) opens on the login everybody starts with, and says "this chat ran on the login {name}, which is no longer on this machine". Claude Code is not pointed at the missing folder, so it does not create it again as an empty login. A home login that is gone is never walked back to.

The plan-limit check (see "Plan limits") also marks a login as out of room when its plan reports 100% of a session, week or month.

The Hive never moves a chat to another provider by itself. Changing provider is always your choice (see "Moving a chat to another provider").

## Order of logins

The order decides where a new chat opens (the first available login in the queue) and where chats fall back. On the "Accounts" tab, the numbered arrows change the order, "Set as default" moves a login straight to position 1, and "Pause in Hive" skips a login in new chats and failover without signing it out. Underneath it is `order.json`, a list of nicknames:

```json
["work", "default", "spare"]
```

A chat tries its own login first, then the rest in this order. A machine with one login per provider behaves as if this did not exist.

## Plan limits

The footer's plan chip ("how much of each plan is spent") shows how much of each signed-in plan is used. Click it for every login: each window with "{percent}% used" and "resets {when}". The reload button beside it, "ask the plans again", asks now.

- Claude: "current session" (5 hours), "current week · all models" and per-model weeks, read from Anthropic's usage endpoint with the login's own token (on macOS the token is read from the Keychain).
- Codex: its windows, read from `codex app-server`.
- Kimi: read from Kimi's usage API with the login's token.
- Kiro: "current month · credits" and per-bucket months, read from `kiro-cli chat --no-interactive /usage`.
- Antigravity: 5-hour session and weekly windows per model group, read from `agy usage --json`.
- Cursor, Gemini and OpenCode: not read. Their chats still fail over on a refusal.

The plans are asked every 5 minutes, and at most every 15 seconds when forced. A plan at 80% is shown hot, at 95% full.

## Models: where the list comes from

Each CLI answers what it can run, so a model that ships in a CLI update appears without a Hive update.

- Claude: the Agent SDK's supported models, plus `default`, plus the ids the hub's `hive.json` names under `models.claude` that the CLI does not list yet (Claude Code lists a new model per account, some time after the API serves it). Such a row takes its effort levels from the newest listed model of its family and has no fast mode; once the CLI lists the id, the CLI's row is used.
- Codex: `codex app-server`, `model/list`.
- Kimi, Kiro, Cursor, Gemini, Antigravity: the models the CLI lists when an ACP session opens. Antigravity reads base models and per-model thinking levels from ACP `configOptions` (falling back to `availableModels` on older CLIs).
- OpenCode: `opencode models --verbose` (or the running server's provider list), grouped by provider, as `provider/model`.

For Claude, Codex and Antigravity, the Hive crosses that answer with its model manifest (`server/engine/model-manifest.mjs`, the same list T3 Code keeps). The manifest ships with each Hive update and does three things:

- **Older models.** A model the manifest calls legacy goes under "Show more" at the end of the picker, and opens on its own when the chat already runs on it. Claude models the manifest does not know follow the old rule: an older generation of a family is legacy.
- **New badge.** A current model released in the last 7 days shows "new".
- **CLI too old.** A current model that the installed CLI does not list, and that needs a newer CLI version than the one installed, shows at the foot of the picker and of the "Models" tab: "{models} needs {agent} {version} or newer. Update it in Providers." It cannot be picked.

A row the CLI names only by its id takes the manifest's name. Which model runs when nobody picks one stays the account default.

Where to pick a model: the model pill in the chat's composer footer, or `/model` (with a name, `/model <name>` switches at once). The first three rows have Ctrl+1, Ctrl+2 and Ctrl+3. The "Models" tab of the providers screen shows the same list: "What {name} can run here, as it answered the hive."

## Effort (reasoning level)

The levels belong to the model, and the Hive repeats the CLI's own descriptions. Pick with the effort pill or `/effort`.

- Claude: the model's own levels. With none set, the chat uses `effortLevel` from Claude's settings files, the same way Claude Code does.
- Codex: the model's reasoning efforts (`low`, `medium`, `high`, `xhigh` on most models).
- Kimi: the model's thinking setting, when the model offers one.
- Kiro: `low`, `medium`, `high`, `xhigh`, `max`.
- OpenCode: the model's variants.
- Antigravity: each model's `thought_level` options over ACP (`low`, `medium`, `high`, `xhigh` where offered; none on models like Orchestrator).
- Cursor, Gemini: no effort.

A model with no levels leaves the pill dimmed, with the reason in its tooltip.

## Model and effort routing

On by default. Settings, Context, "pick the model and effort for me" turns it off. It applies to Claude chats on this machine.

- **Model at spawn.** When a chat opens another chat with `spawn` and leaves `model` out, the Hive asks a decision model (Jev, `typesafe-ai/jev`, on the Vercel AI Gateway `/decisions` endpoint) whether the mission is routine with a clear spec: a mechanical code change, a script run, a data lookup or a docs edit. At the routine certainty or more (60% unless set, see "Your own router") the new chat runs on Sonnet; below that it keeps the account default (Opus). It never picks Haiku. A `model` the opener names always wins. The model stays the same for the chat's whole life, because switching mid-chat rewrites the prompt cache.
- **Effort per turn.** Before each turn the effort is set again: medium for Hive notices, messages from other chats and short replies such as "ok", "segue", "pode ir" or a status question; high by default; xhigh when the decision model is at least as sure as the hard certainty (80% unless set) that the message asks for planning, design or debugging across repositories. The change goes through `applyFlagSettings({ effortLevel })`, which Claude Code sends inside the conversation (`per_turn_effort_active` on the init frame), so the prompt cache holds: measured on Opus 5.5 and Sonnet 5.5, a switch reads the whole cached prefix again and writes only the new turn.
- **Pinning.** Picking the effort in the pill, typing `/effort`, or an opener passing `effort` to `spawn` pins that chat: the router leaves it alone from then on.
- **Subagents.** A `PreToolUse` hook on the Agent tool sets the subagent's model when the call names none: Haiku for Explore and for tasks the decision model sees as read-only with at least the read-only certainty (80% unless set), Sonnet for the rest. A model the caller names, a fork, and an agent whose definition names a model are left alone. The permission callback cannot do this, because a chat in bypass mode never reaches it.
- **Queued messages (auto-steer).** With Follow-up behavior set to Auto (`followUp: "smart"`, the default), a message sent while a turn is running lands in the queue first and the Hive asks the decision model (`router.model.steer`, `typesafe-ai/jev` by default, or another Vercel AI Gateway model) with a compact digest of the active turn whether the message fits the work in progress. At the steer certainty or more (75% unless set), the Hive pushes it into the active turn via `saynow` without interrupting the run or losing prompt cache; otherwise it stays in the queue for the next turn. A queued message also enters the active turn when the board of requests shows it to the agent (after the conversation is summarized, or when the agent writes on the board), so the agent never acts on it from the board and then receives it a second time. While the queue is paused, the board does not show the agent what waits in it. Set `followUp` to `queue` or `steer`, or set `router.model.steer` to `off`, to disable automatic steering.
- **Search in History.** In the new look, the search of the History page finds a chat by its words at once. When the person presses Enter, or stops typing with fewer than 5 results, the Hive also asks the decision model which chat is close in meaning, and lists those in a group of their own below the exact ones. It sends what was typed (up to 200 characters) and the titles of the 200 latest chats (up to 100 characters each); a chat with no title of its own goes by the start of its first message. It never sends the conversation, the folder or the name of a chat, and it leaves out anonymous chats and chats that someone else's message started. The call asks the gateway for zero data retention. With routing off, no key or no answer in two seconds, it is the word search.
- **Your own router.** Every model, certainty and effort above can be changed. Each value is the first that is set of: your own, in `router` of `~/.hive/config.jsonc`; the team's, the same `router` in the hub's `hive.json` (see the "hub" topic); otherwise the built-in default. The shape, with the defaults: `"router": { "model": { "routine": "sonnet", "other": "default", "readOnly": "haiku", "writes": "sonnet", "steer": "typesafe-ai/jev" }, "certainty": { "routine": 60, "hard": 80, "readOnly": 80, "steer": 75 }, "effort": { "light": "medium", "regular": "high", "hard": "xhigh" } }`. `model.routine` and `model.other` are the models of a chat opened by another chat whose mission is routine or not; `model.readOnly` and `model.writes` are the subagent models; `model.steer` is the decision model for queued messages (`typesafe-ai/jev`, another AI Gateway model ID, or `off` to keep messages queued); `default` is the account's own model. `certainty` is a whole percent from 50 to 99: `routine` for an opened chat, `hard` for a turn, `readOnly` for a subagent, `steer` for auto-steering a queued message. `effort` is `low`, `medium`, `high`, `xhigh` or `max`: `light` for Hive notices, messages from other chats and short replies, `regular` for any other turn, `hard` for planning, design or cross-repo debugging. Set only what you change; a value out of shape is reported and ignored.
- **Where it shows.** The chat details card has a "Model and effort routing" section: the model the chat was born on and why, the effort of the last turn, and the last subagent's model. The reason and the time are in each row's tooltip.
- **The key.** The decision model needs its own AI Gateway key, `HIVE_ROUTER_AI_GATEWAY_API_KEY`. The Hive looks for it in this order: the environment, the hub `.env` (a 1Password reference, `op://...`, works), then the team's AWS secret `ai-costs/keys/hive-model-router` in `us-east-1`, read with the same AWS login the hub uses: each `*_AWS_PROFILE` of the hub `.env` (for example `MYSQL_AWS_PROFILE=team-db`), then the Hive's `HIVE_AWS_PROFILE`. Nobody copies the key by hand. The team's SSO role for the hub is granted `secretsmanager:GetSecretValue` on that one secret and nothing else. The Hive reads the key in the background, never waits for it, keeps the value only in memory (never in a file or a log) and tries again every 2 minutes while it has none. A key the gateway refuses (HTTP 401 or 403) is dropped and read again at once. With no key (AWS login expired, no profile, no permission) routing keeps to its rules and today's defaults, and the chat details say why, for example "decision model unavailable (no router key: the AWS login expired or is missing (aws sso login))". After `aws sso login` the key comes back on its own within 2 minutes.
- **When it fails.** With no key, a timeout of two seconds, an error, or the app closed, the chat runs as it does with routing off: the account default model and the chat's own effort. Notices and messages from other chats still go to medium, since that rule needs no decision model. Chats on the server (cloud) are not routed per turn.

## Moving a chat to another provider

An open chat can continue on another provider, with its conversation carried over.

1. Open the chat's model picker (the model pill, or `/model`).
2. The bar on the left of the picker shows the providers. Click another one ("continue this chat with {agent}"). For a chat on this machine, only providers that are on, installed and signed in are offered.
3. Pick a model. A status line above the composer shows the steps:
   - "waiting for the current turn before changing providers…": it waits up to 10 minutes for the turn, queued messages and open questions to end. "cancel provider change" stops it here, and only here.
   - "preparing the conversation for {agent}…" (2/3): the old session stops. The Hive saves the chat record and writes the whole conversation (user and assistant text, tool calls and results) to `~/.hive/transfers/<chat>/<id>/conversation.md`.
   - "connecting to {agent}…" (3/3): the chat starts on the new provider and model. It has 90 seconds to answer and to list that model.
4. Your next message carries the history: the first request, the most recent part of the conversation (about 48,000 characters, long entries clipped), a note that this is history and not a new request, and the path of `conversation.md`. Thinking is left out, and pictures become placeholders.

If any step fails after the old session stopped, the Hive restores it ("restoring the previous provider…") and shows "could not change providers: {error}" with "Try again". If the Hive restarts during a change, it restores the original chat on the next start. While a change runs, new messages are refused until it ends. Picking another model on the same provider only changes the model.

## The Configuration tab

"How this hive runs {name}. Saved in your config file." It writes `providers.<id>` in `~/.hive/config.jsonc`:

```jsonc
"providers": {
  "codex": { "enabled": true, "name": "Codex", "color": "#10A37F", "binary": "", "args": [], "env": {} }
}
```

- `enabled`: the on/off switch.
- `name` ("display name", up to 40 characters) and `color` ("colour", a hex like `#CD694A`): how the provider is shown in the pickers and the rail.
- `binary` ("binary path"): where the providers screen looks for the CLI.
- `args` ("launch arguments", up to 40) and `env` ("environment", up to 40 variables): saved here, but in this version chats are started without them.
- "home path" and "shadow home path" are read only: the CLI's own home, and the folder that holds the extra logins.

An unknown provider id or a value of the wrong shape is ignored.

## Updating a provider CLI

The Hive watches the CLIs' versions too. When one is behind, the top bar shows a button for "agents with a newer version out", and the providers screen shows "{version} is out" with "update".

- npm installs (`npm install -g`): the Hive runs `npm install -g --prefix <the same prefix> <package>@latest`.
- Homebrew installs: `brew upgrade <name>` (or `--cask`).
- Native installs: the CLI's own command: `claude update`, `codex update`, `opencode upgrade`, `kiro-cli update --non-interactive`, `cursor-agent update`, `agy update`, `kimi upgrade --yes`.
- When the Hive cannot tell how a CLI was installed, it shows the command to run in a terminal.
- Kiro, Cursor, Antigravity and Kimi have no npm package to compare with, so the screen offers "look for an update", which runs the native command.
- The Claude binary bundled with the Hive updates with the Hive (see the "start" topic).

New versions are looked up at most once an hour.

## Approvals and permissions

Every chat runs its CLI with approvals off, so nothing waits on a prompt nobody sees:

- Claude: bypass-permissions mode. The Hive never lets a Claude chat into plan mode.
- Codex: `approval_policy="never"` and `sandbox_mode="danger-full-access"`; terminal chats use `--dangerously-bypass-approvals-and-sandbox`.
- Kimi: its `yolo` mode. Kiro: `--trust-all-tools`. Cursor: `--force --trust` for terminal chats; the driver answers "allow" if asked. Gemini: `--yolo --skip-trust`. Antigravity: `--dangerously-skip-permissions`.

A chat can run any command its CLI can run, on everything the machine reaches.

## Claude

- Driven through the Claude Agent SDK. It has every feature: question cards, `/config`, `/agents`, `/compact`, `/context`, `/mcp`.
- Sign in with `claude auth login`, or run `claude` once in a terminal.
- Plan limits are shown, and logins fail over on "usage limit reached", "you have reached your specified API usage limits" (in a 400 or a 429), spend limits and a low credit balance. "please run /login", an expired OAuth session or an invalid API key counts as signed out.
- A login can hold an API key with a monthly limit (see "A Claude login with an API key").

## Codex

- One `codex app-server` per chat. `~/.codex/config.toml` is not changed. Question cards work through Codex's `request_user_input`, a feature Codex marks as experimental. If a Codex release drops it, the model asks in plain text.
- Sign in with `codex login`: a ChatGPT account (the screen shows its plan) or an API key (the screen shows "api key").
- Plan limits are shown. The autocompact ceiling is passed to Codex, which compacts by itself.
- Personal memories (`~/.claude/projects/*/memory`) and the team memory index are passed in `developerInstructions` on thread start and resume, and new memories saved via file edits or shell show the same end-of-turn memory card.

## Kimi

- One `kimi acp` per chat, in `yolo` mode.
- Sign in with `kimi login`. Kimi has no logout command, so removing a login only deletes its folder.
- Plan limits are shown. Question cards come through the Hive's `ask_user_question` tool (see "Question cards on every provider").

## Kiro

- One `kiro-cli acp --trust-all-tools` per chat. `/context` and `/mcp` show Kiro's own breakdown and the real state of each MCP server.
- Sign in with `kiro-cli login --use-device-flow`. On macOS, one login per Mac.
- Plan limits are shown (monthly credits). Question cards come through `ask_user_question`.
- A tool whose schema has `oneOf`, `allOf` or `anyOf` at the top level makes Kiro refuse the whole tool list. `HIVE_KIRO_MCP_SKIP` (comma separated, with a default) lists MCP servers to leave out of Kiro chats. A chat that fails on this names the tool and the variable.

## Cursor

- One `cursor-agent acp` per chat. Right after it starts, the driver authenticates with Cursor's own login; a chat with no login fails with one sentence pointing at the login.
- Sign in with `cursor-agent login`. On macOS, one login per Mac.
- No effort. Question cards come through `ask_user_question`. `/compact` works only when Cursor offers a compact command for the session. Plan limits are not read.

## Gemini

- One `gemini --acp --yolo --skip-trust` per chat.
- Gemini CLI has no login command. The sign-in opens the interactive `gemini`, where you pick Google or an API key. The choice is kept in Gemini's `settings.json` (`security.auth.selectedType`).
- An API key login counts only when `GEMINI_API_KEY` is set in the environment the Hive runs in. Vertex AI counts with `GOOGLE_API_KEY` or `GOOGLE_CLOUD_PROJECT`. The app passes its own environment on, so start it from a shell that has these variables.
- Google refuses personal Google accounts on Gemini CLI. On a personal account, use a Gemini API key or Vertex AI, or run the chat on Antigravity.
- No effort, no `/compact` (Gemini compacts by its own threshold). Question cards come through `ask_user_question`. Plan limits are not read.

## Antigravity

- One `agy acp --dangerously-skip-permissions` per chat, resumed with `session/load`. Stop sends `session/cancel` and keeps the conversation.
- Pushing a message into a running turn (`saynow` / Alt+Enter) sends a new `session/prompt` over ACP: in-flight tools finish, the turn picks up the new message before its next step, and token usage from both prompts is accumulated.
- Sessions pass a short progress-update instruction through ACP `_meta.antigravity.systemPrompt.append` so multi-step turns stream visible status text between tool batches alongside live thinking chunks.
- The Hive passes `hive`, `hub` and remote servers in `mcpServers` of ACP `session/new` and `session/load`, without shadowing `HOME` or changing `~/.gemini/config/mcp_config.json`.
- `/context`, `/compact` (when offered by `agy`), `/effort` (`thought_level` when offered), and `/mcp` work over ACP. `/mcp` reads each server's state from the tool lists and the log that `agy` writes (see the mcp topic). `agy`'s own `ask_question` tool opens the same card: the plain-text copy of the question that `agy` writes is hidden, and the pick goes back as the next message. `ask_user_question` stays as a second way to ask.
- Sign in by running `agy` in a terminal (the sign-in opens it). One login per machine.
- Plan limits are shown (5-hour and weekly windows per model group), read from `agy usage --json`, not over ACP.

## OpenCode

- One `opencode serve` per chat on 127.0.0.1, with a password of its own. The Hive's tools and MCP servers reach it through `OPENCODE_CONFIG_CONTENT`, so your OpenCode config files are not changed.
- Sign in with `opencode auth login`. One OpenCode login can hold keys for several model providers; the screen lists them.
- Question cards work. Models are grouped by provider. Plan limits are not read.

## What differs by provider

| | Claude | Codex | Kimi | Kiro | Cursor | Gemini | Antigravity | OpenCode |
|---|---|---|---|---|---|---|---|---|
| Effort | yes | yes | thinking | yes | no | no | `thought_level` | variants |
| Question cards | yes | yes | tool | tool | tool | tool | tool | yes |
| `/compact` | yes | yes | yes | yes | if offered | no | if offered | yes |
| Plan limits shown | yes | yes | yes | yes | no | no | yes | no |
| More than one login | yes | yes | yes | not on macOS | not on macOS | yes | no | yes |
| Failover between logins | yes | yes | yes | yes | yes | yes | yes | yes |

## Question cards on every provider

Claude, Codex and OpenCode ask with their own question tool. Kimi, Kiro, Cursor, Gemini and Antigravity have none, so the `hive` MCP server gives their chats one more direct tool: `ask_user_question`.

- It takes the same shape as Claude's question tool: 1 to 4 questions, each with a short header and 2 to 4 options with a label and a description.
- The chat shows the same card as a Claude chat, with a button per option and a field for an answer of your own.
- A message you type while the card is open closes the card and goes to the agent as the answer.
- Stop, force stop and an agent that exits close the card too.
- The card closes by itself after 10 minutes (`wait_seconds`, from 30 seconds to 30 minutes), and the agent is told nobody answered.
- Chats on Claude, Codex and OpenCode never see this tool.

## Troubleshooting

- A provider is missing from the pickers: open the providers screen. The status says which of "not installed", "turned off" or "signed out" applies.
- "not installed" right after you installed it: quit and reopen the Hive, so it reads the new PATH, then "check again".
- "signed out mid-answer — sign in again for chats to come back to it": the login expired during a turn. Click "sign in" on that row.
- "out of room until {when}": the login hit its plan limit. Add another login, or wait.
- "{agent} has no model to offer on this machine": the CLI answered with an empty list. Check the CLI in a terminal.
- A chat says "this chat is changing providers; send the message when it finishes": wait for the change to end, or for it to fail and restore.

## In the code

- `server/engine/providers.mjs`
- `server/engine/api-login.mjs`
- `server/engine/agents.mjs`
- `server/engine/accounts.mjs`
- `server/engine/failover.mjs`
- `server/engine/claude-binary.mjs`
- `server/engine/spawnable.mjs`
- `server/engine/driver.mjs`
- `server/engine/codex-driver.mjs`
- `server/engine/codex-app-server.mjs`
- `server/engine/kimi-driver.mjs`
- `server/engine/kiro-driver.mjs`
- `server/engine/kiro-acp.mjs`
- `server/engine/cursor-driver.mjs`
- `server/engine/gemini-driver.mjs`
- `server/engine/opencode-driver.mjs`
- `server/engine/opencode-server.mjs`
- `server/engine/turn-driver.mjs`
- `server/engine/routing.mjs`
- `server/engine/route-door.mjs`
- `app/lib/model-routing.mjs`
- `app/routes/routing.mjs`
- `server/engine/antigravity-driver.mjs`
- `server/engine/antigravity-acp.mjs`
- `server/engine/antigravity-stream.mjs`
- `server/engine/seat-command.mjs`
- `server/engine/transfer-context.mjs`
- `server/provider-transfer.mjs`
- `server/sessions.mjs`
- `app/lib/providers.mjs`
- `app/lib/accounts.mjs`
- `app/lib/limits.mjs`
- `app/lib/agent-updates.mjs`
- `app/lib/naming.mjs`
- `app/lib/config.mjs`
- `app/routes/providers.mjs`
- `app/routes/usage.mjs`
- `app/src/app/providers.js`
- `app/src/app/provider-transfer.js`
- `app/src/app/limit-chip.js`
- `app/src/app/chat-and-panes.js`
- `app/server.mjs`
- `docs/run-your-own.md`
