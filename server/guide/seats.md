# Chats (seats)

How a chat opens, runs, talks to other chats, compacts, changes provider, fails, closes and comes back, and where its files live.

## What a chat is

A chat is one agent session in the Hive. The code and the tools call it a seat. It has a name, a provider (claude, codex, kimi, kiro, cursor, gemini, antigravity or opencode), a model and a folder.

- A **native chat** is driven by the Hive: markdown, cards, instant commands, questions as buttons. Most features in this topic (queue, provider change, sleep, context window) need a native chat.
- A **TUI chat** is the provider's own terminal program, shown as a live terminal in the tile.
- A **terminal** seat is a plain shell (see "The terminal and shell lines").

The name is the chat's address: other chats and the phone reach it by name. A name is lowercase letters, digits, `-` and `_`, starts with a letter or digit, and has at most 80 characters. `hub` is reserved. The Hive refuses a second chat under a name that already runs ("a second window with that name would share its mailbox"). When you open a chat from the app, a taken name gets `-2`, `-3` and so on.

On macOS and Linux, local chats run in the tmux session `hive-local` (env `HIVE_LOCAL_SESSION`), one window per chat, named after the chat. On Windows there is no tmux: the app runs the chats itself.

Rex (the terminal multiplexer) is an experimental option on a Mac. Turn on **Settings > Experimental > run chats and terminals in Rex**, or write `"multiplexer": "rex"` in `~/.hive/config.jsonc`, and restart the Hive: local chats then run in Rex, and the session `hive-local` and one tab per chat show up in the Rex app. It is off by default (`"tmux"`), even with Rex installed. The switch stays off while Rex is not installed. With the switch off, the Hive still starts on Rex while Rex holds windows of the Hive's session (`hive-local`), so chats opened in Rex never vanish from the rail; the Experimental tab says so, and closing those chats and restarting goes back to tmux. The app finds the `rex` command by itself (in `PATH`, in `~/Library/Application Support/com.superlogical.rex/RexServer/Versions/Current/`, or inside `Rex.app`). The server log says which one it took (`multiplexer: rex (rex is on in Settings, Experimental)`). Rex is reached through a `tmux` command of the Hive's own, in `~/.hive/rex-tmux/bin`, that speaks the part of tmux the Hive uses; anything else goes to the real tmux. Chats that were already open in tmux stay there until they close, and the Hive lists both. The terminal panel of a chat in Rex reads the screen again a few times a second instead of streaming it, because Rex has no public live stream yet; the Rex app shows it live. The same switch lists the hosts you set up in Rex as hosts of a new chat; see "Reach a machine through Rex" in the team and cloud guide.

Cloud chats run on the server in the tmux session `hive` (see the "team-and-cloud" topic). Every chat process carries the env vars `HIVE_SEAT=<name>`, `HIVE_SIDE=local|cloud` and `HIVE_STATE_DIR`.

## Opening a chat

1. Open the new-chat box with the new-chat key (see the "interface" topic). A tile "New chat" appears with "a chat with nothing in it yet".
2. Under "Where it runs", pick "local · your machine", "remote · server" or "anonymous".
3. Under "How it opens", pick "native chat" or "the TUI".
4. Use the pills under the text box to pick the model, the effort and the account.
5. Write the first message. Enter opens the chat ("The seat opens on the first send"). Shift+Enter breaks the line. Esc on an empty box discards the draft.

The box remembers the provider, model, place and kind for the next new chat. While the chat starts, its tile says "opening the chat" or "naming the mission…". If it fails, the tile says "did not start" with the reason.

A chat can also open chats with the `spawn` tool (see "Opening chats from a chat").

On macOS and Linux a local chat needs tmux. Without it the Hive says "this machine has no tmux, and a local worker lives inside it — create it on the pod (cloud) or install tmux".

## Provider, model, effort and account

- **Provider**: only a provider that is installed, turned on and signed in can be picked. Install and login are in the "providers" topic.
- **Model**: "the account default", or a model the provider's CLI reports ("asking {agent} what it can run…"), crossed with the Hive's model manifest (see "Models: where the list comes from" in the "providers" topic).
- **Effort**: the levels come from the model. A model with no levels drops the level. At birth the effort is passed to native Claude, native Kimi and Codex (native and TUI).
- **Account**: which login of that provider the chat uses. Only local chats pick one; "cloud seats use the server's sign-in".

In a running native chat, click the pills or type `/model <name>`, `/effort <level>` or `/account`. An unknown model name gets "no model here goes by …". A Claude chat refuses an account change mid-turn: "this chat is mid-turn — stop it or let it finish, and the login changes after that". A model of another provider in the picker moves the chat to that provider (see "Moving a chat to another provider").

## Opening a file or a folder from the Finder (macOS)

- **Any file**: in the Finder, right-click it, **Open With**, **Hive**. A new chat on this computer opens with the file in the box and the cursor ready, and nothing is sent until the person sends it. Several files selected together go into the same chat. The chat gets the path of the file itself, so the agent reads and changes that file and not a copy. A picture goes in as an image, the same as one dropped on the box.
- **A file inside a project of the hub** opens the chat in that project. Anything else opens it in the hub folder, with the path in the message.
- **Code files on a double click**: Settings, "This computer", "open code files in the Hive". It makes the Hive the default app of 76 code extensions (`.js`, `.ts`, `.py`, `.json`, `.md`, `.yml`, `.sql` and so on). Pictures, PDFs, videos, `.html`, `.svg`, `.csv` and `.txt` keep the app they have. Turning it off gives each type back the app it had, kept in `~/.hive/finder.json`. A type that had no app before stays with the Hive.
- **Right-click a folder**: Settings, "This computer", "new chat on a folder". It adds "Open a Hive chat here" to the menu of a folder, as the service `~/Library/Services/Hive - new chat.workflow`. The folder of a project opens the chat in that project; any other folder goes into the message, and the chat keeps the rules, the skills and the tools of the hub.

Both switches are off until the person turns them on, and they show only in the installed Mac app. An open box with something written stays as it is: the file goes into another new chat.

## Which folder a chat opens in

- **Local chat**: the hub folder, `HIVE_HUB` in `~/.hive/config` (see the "hub" topic). The chat can go into worktrees on its own (see "Worktrees per chat").
- **Cloud chat**: the server makes a git worktree at `/workspace/worktrees/<repo>/<name>` from `/workspace/repos/<repo>`, on a new branch from `origin/main`. The repo field defaults to the hub's repo. An empty branch field gives `<owner>/-/<name>`. A repo that is not on the server gets "there is no <repo> on this server — clone it into /workspace/repos first". The root is `HIVE_WORKSPACE` (default `/workspace`).
- **Anonymous chat**: a new temporary folder.
- **Resumed chat**: its old folder. If that folder is gone, the hub.

## Races: one mission in several chats

A race opens the same mission in 2 or 3 chats, through the `spawn` tool, which takes `count` from 1 to 3. A race needs a mission.

Each chat gets this line before the mission: "[hive] race: you are chat i of n on the same mission. Work in a git worktree of your own (EnterWorktree), never on the shared checkout, and open a PR when you are done". With a name, the chats are `<name>-1`, `<name>-2`, and so on. All of them share one errand label. The person compares the results and keeps one.

## Anonymous chats

Pick "anonymous" under "Where it runs". The box says: "Runs on this mac and leaves nothing behind. No hub rules, skills or memories. The other chats, the phone and the summaries never see it, and closing it erases it."

- It is always a native Claude chat on this machine, in a new temporary folder, named `anon-<6 characters>`.
- It gets no preamble, no MCP servers, no settings files, and its session is not saved.
- It never sleeps and cannot be archived.
- Closing asks "Close and erase this chat?": the conversation and the files it made are deleted.

## The composer: images, files, drafts and the queue

- **Images and files**: paste a screenshot (Cmd+V or Ctrl+V) or drop files on the chat or on the new-chat box. One drop takes up to 6 files, 24 MB per file and 32 MB in total. Programs (exe, dmg, deb, apk, jar and similar), empty files and folders are refused. An image becomes an `[Image #n]` mark in the text; another file goes in as its path. Files land in `~/.hive/shots/<chat>/` (the new-chat box uses `<hub>/.hive/assets/`) and are deleted once the chat is closed and they sat untouched for `cleanupAfterDays` (7 by default).
- **Prefixes**: `/` a command, `@` a file in the hub, `#` "the name of another chat, to hand it over to the one you are writing to", `~` "someone's name, to hand their hive over. They see any question before it lands", `!` a shell line (see "The terminal and shell lines").
- **Terminal keys**: the chat box, the new-chat box and the box that edits a message move the cursor like a terminal prompt. Ctrl+E goes to the end of the line. On Linux and Windows, Alt+B and Alt+F jump a word back and forward; letters and digits make a word, so `_`, `.` and `/` split one. On macOS, ⌥ types a character, so use ⌥← and ⌥→. While the cursor is in one of these boxes, these keys belong to it, not to a shortcut bound to the same keys.
- **Drafts**: text you typed and did not send is kept per chat in `~/.hive/drafts.json` (up to 20,000 characters, up to 300 chats). It comes back after a restart and on a paired phone.
- **Queue**: a message sent while the chat works waits as "queued". Its buttons are "push it into the turn now — no waiting" and "take it back into the box — it will not be sent (↑ in the empty box)". A message that already went into the turn "cannot be taken back". ⌘Enter (Ctrl+Enter) in the box stops the turn and sends right away, without the queue.
- **Edit a message**: right-click one of your own messages in a native Claude chat and pick "Edit and redo from here". In the classic looks, hover the message and press the pencil beside "copy". The message turns into a box in its place: Enter or "redo from here" sends the new words, Esc or "cancel" leaves it as it was. The chat forgets everything after that message and answers again from there; files on disk stay as they are. A chat that is working stops first ("stop and redo"). Messages from another chat, messages from before the conversation was compacted, anonymous chats and chats on other providers cannot be edited.
- **Questions**: a question from the chat shows as buttons. If you type a message instead, the question is dropped and your text is the answer ("dropped — you said it in the chat instead").

## Commands inside a native chat

| Command | What it does |
| --- | --- |
| `/model [name]` | changes the model, or opens the model picker |
| `/effort [level]` | changes the effort, or opens the effort picker |
| `/account` | opens the account picker |
| `/context` | shows what fills the context window |
| `/compact [focus]` | sums up the conversation now, or after the current turn |
| `/fresh` | starts the chat over in a new session of the same provider, with an extract of the old one |
| `/mcp` | lists the chat's MCP servers and their state |
| `/agents` | lists the subagents the session knows (Claude only) |
| `/config` | sets Claude options: autoCompact, thinking, verbose, recap, checkpoints, turnDuration, outputStyle, language (Claude only) |

Other slash commands come from the provider itself. If a chat answers "this seat's driver is older than the native commands", close it and reopen it with the same name: resume keeps the conversation.

## Naming and renaming a chat

- With no name, the Hive takes the first four words of the mission as the name. A small model then writes a title in the background. Until it lands, the tile says "naming this chat in the background — the first words hold the seat until the name lands".
- If the model is unsure of the subject, the Hive asks once more after the first turn ends. It never writes over a name a person gave.
- To rename, double-click the chat's name, or use "rename…" in the seat menu. Enter saves, Esc cancels. An empty name gives the seat name back. A title has at most 60 characters.
- "regenerate title" in the seat menu asks the model again from the whole chat, in every layout. The `retitle` shortcut does it for the focused chat (no key by default; bind one in Settings, "Keyboard"). While the model works, the chat's title glimmers, and a second ask is ignored. A new title replaces a name a person gave.
- A chat renames itself with the `rename` tool, with an optional `now` line for what it does at the moment. Called without a title, `rename` asks the model again from the whole chat, as "Regenerate title" does, but it never replaces a name the person wrote by hand.
- Settings › The conversation › Titles keeps your own instructions for titles, such as "start with the ticket": one for all projects and one per project. A project's own instructions take the place of the ones for all projects. They go into the request for new and regenerated titles. In the settings file they are `titleInstructions`, with `all` and `projects` (project folder → text, up to 2000 characters each).

## Linking a pull request to a chat

- The Hive finds a chat's pull request on its own, from the links in the chat and on its screen.
- Right-click a pull request link in a chat and choose "Link to this chat" to make that pull request the chat's own. It takes the place of the ones the Hive found, and stays after the pull request merges.
- "Unlink from this chat" on the same link gives the chat back the pull request the Hive finds on its own, if there is one.
- A chat does the same with the `link_pr` and `unlink_pr` tools (operate). The choice lives in `<hub>/.hive/pr-links.json`, one pull request per chat.
- Titles live in `<hub>/.hive/titles.json`. For a native chat the title is also in `~/.hive/sessions/<name>.json`.

## Closing a chat

Use "close the seat" in the seat menu or the close button on the tile. The dialog says "The window closes and whatever runs in it stops. A chat keeps its transcript: <history key> brings it back with its whole context."

- **Leftover processes**: processes that carry `HIVE_SEAT=<name>` (dev servers, watchers) are listed ("It also stops the process the chat left running:"). They get SIGTERM, then SIGKILL after 3 seconds. This is not done on Windows or for cloud chats.
- **Worktrees** (local only): "Its worktree {tree} is clean and goes away with it." A worktree with uncommitted files, unpushed commits or a lock stays, unless you tick "delete it anyway". If git refuses, the Hive says "The seat closed, but a worktree stayed".
- A chat closes itself or a chat it opened with the `close` tool. Other chats are refused: "a chat closes only itself and the chats it opened".
- A closed chat goes to "Past sessions". Its event log stays on disk.

## Reopening the chat you just closed

Press ⌘⇧T on macOS or Ctrl+Shift+T on Linux and Windows (`reopenChat`), like a closed tab in a browser. The last chat you closed comes back with its name, conversation, pictures and place on the screen. Press it again for the one before. The command palette has it too: "reopen the last closed chat".

- It counts the chats you closed or archived yourself, on this machine or on a server. A chat closed by another chat, by itself or by the quiet sweep does not count, and neither does a terminal or an anonymous chat.
- The Hive keeps the last 25, in `<hub>/.hive/closed-seats.json`, so it works after the app restarts.
- The chat comes back idle: a turn that the close cut does not start again by itself.
- A chat that is open again, or that was deleted for good, is skipped.
- If a chat cannot come back, the Hive says why and the next press goes to the one before. That chat is still in "Past sessions", or in "Archived chats" if you had archived it.
- With the focus inside the right panel, the same keys bring back the last tab closed there first.

## Archiving a chat

"archive" in the seat menu (or the archive key, unbound by default) stops the chat and parks it. The "Archived chats" panel lists it: "archiving a chat frees its slot and parks it here".

- "revive" "brings the chat back with the same name, model and conversation". If the name is taken now, the chat gets a free name and keeps its title.
- The list is in `<hub>/.hive/archived-seats.json`.
- Anonymous chats cannot be archived.
- The Hive also archives a chat by itself when it cannot bring it back, with the reason: "it came back and died again within ten minutes", or "nothing here can resume it — no transcript id, or a name, path or model this hive will not run".

## Past sessions: resuming an old conversation

The "Past sessions" panel (the history key, see the "interface" topic) lists old conversations: Claude transcripts in `~/.claude/projects/`, and the Hive's own record of chats on the other providers.

1. Search by title, prompt or folder.
2. Click "preview" to "read the conversation before reviving it".
3. Click "revive". Pick "native chat" or "classic TUI" in "How should it come back?".

The chat opens in its old folder with the whole conversation. A native Claude chat shows "replayed the last {n} of {total} messages — the model remembers all of it". On a cloud Claude row, "continue here" copies the transcript off the server and continues on this machine. The panel can also sync transcripts to a private GitHub repo (see the "team-and-cloud" topic).

## Quiet chats and other cleanup

These sweeps run once an hour on local chats. Env `HIVE_NO_SWEEP` turns them off. Set them in Settings, "The conversation", or in `~/.hive/config.jsonc`.

- **`closeQuietAfterDays`** ("close a chat after it sits quiet for"): default 2, 1 to 90, `0` never closes. A chat closes when nobody wrote to it and it did nothing for that many days. A chat that is working or waiting for you is never closed. It closes the same as a close by hand: it goes to "Past sessions", not to the archive.
- **`cleanupAfterDays`** ("clear by itself what sat untouched for", Settings › The conversation › Storage): default 7, 1 to 365, `0` off. Once a day, and when the Hive opens (counting a day from the last clean-up in `~/.hive/cleanup.json`, so a computer that was off catches up), the Hive clears what sat untouched that long in the folders switched on in **`cleanupFolders`** (`{ "events": true, "videos": true, "shots": true, "scratch": true, "worktrees": false, "traces": true }` by default). Nothing from an open chat is cleared. `events` is the screen history of a closed chat, and it goes only when the chat can come back: a Claude chat whose conversation is folded on this machine or already on GitHub through cloud-sessions, or a Codex chat; Kimi, Kiro, OpenCode and Cursor chats are never cleared. `scratch` is the draft folder Claude Code gives each chat (`/tmp/claude-<uid>/<folder>/<session>`): it goes a day after the chat closed and nothing in it moved. `worktrees` is off until somebody turns it on: a copy of a repository goes once it sat untouched for 3 days, no open chat works in it, git says every commit is on the remote, no file is loose, nothing ignored is there that an install or a build would not make again (an `.env` counts only when it is the same as the one in the main folder), git has not locked it, and no other copy borrows its packages through a link. While `events` is on, the same daily pass folds what a closed Claude chat left once it sat quiet for 2 days: `~/.hive/events/<name>.ndjson` becomes `<name>.ndjson.zst`, and, when cloud-sessions is off, the conversation in `~/.claude/projects/<folder>/<id>.jsonl` becomes `<id>.jsonl.zst`. A folded file takes about a fifth of the room and loses nothing: opening, previewing or bringing the chat back unfolds it first, and the past sessions and the usage read it folded. A folded conversation is kept for 90 quiet days, past the 30 days Claude Code keeps a plain one. To open one by hand, run `zstd -d <file>`. The dictation model (`stt`) is never cleared. With no `shelf` repository set, the same section offers "delete the copy" for an old `shelf` clone, which nothing reads. A config that still has the old `pruneDiariesAfterDays` keeps its value as `cleanupAfterDays`.

Other tools:

- "hide until…" in the seat menu takes a chat off the screen. "it finishes" brings it back when its turn ends or it needs you; "it works again" brings it back when it starts a turn. A hidden chat comes back to the block it left when that block has room.
- The rail lists every chat with no place on the grid under "off screen", with the reason: back when it finishes, back when it works, waiting for somebody's answer, parked till a date, opened by another chat, or in a window of its own.
- A parked chat (the `park` tool, see the "tools" topic) is never closed by the quiet sweep.
- The doctor check "processes of chats that are gone" lists processes tagged with a chat that is closed, and offers to stop them.

## What a chat knows when it starts

A native chat gets a short preamble from its driver. On Claude it is added to the system prompt; on the other providers it comes before the first message. The preamble says:

- the chat's seat name and its side (`local` or `cloud`), and that other chats run beside it;
- that other seats can message it, and that it answers them by name with `peers`, `message`, `ask` and `peek`;
- to talk to a peer when the peer owns the thing it is about to guess at, and to report to the person otherwise;
- that the chat is named on its own, so it starts on the work at once and uses `rename` only when the subject turns;
- to call the `guide` tool for anything about the Hive itself before it reads the Hive's source or guesses.

It also gets the `hive` MCP server with the Hive's tools (peers, message, ask, peek, spawn, close, rename, guide and more; see the "tools" topic), and the hub's MCP servers (see the "mcp" topic). The first message is the mission. A TUI chat gets no preamble. An anonymous chat gets neither the preamble nor MCP servers.

A message from another chat arrives as a turn that starts with `[hive] message from seat <name> (<side>). Answer it by name with the hive tools — or say nothing to it if it does not need an answer.` A TUI chat gets it typed into its terminal as `[hive] from <name>: <text>`.

## Chats talking to each other: peers, message, ask, peek, read_chat

These are tools of the `hive` MCP server. A seat is named whole or by an unambiguous prefix.

- **`peers`**: the other chats now, with name, place and what each works on.
- **`message`** (`seat`, `text`): sends a message. It lands in that chat as a turn and the person sees it. If the target is busy, it waits in the queue. The reply arrives later as a message.
- **`ask`** (`seat`, `question`, `timeout_seconds`): asks and waits for the answer. Default 180 seconds, 15 to 270. The answer comes back as the tool result and does not interrupt the conversation. With no answer in time, the tool returns. The answer arrives later as a normal message. A TUI chat cannot wait: its question goes as a message.
- **`peek`** (`seat`, `lines`): reads the last lines of a chat without writing to it. Default 30, 5 to 200.
- **`read_chat`** (`seat`, `after`): reads a chat's conversation from its first message, one page at a time: what the person wrote, what the chat answered and the tools it called. Each page ends with the `after` of the next one. Long tool results are cut. A TUI chat gives its screen and scrollback instead. It never writes to that chat.

How the answer hold works: while an `ask` waits, the asking chat holds the target's next message. The tool collects it within 30 seconds. If nobody collects it, it goes into the chat as a normal message.

## Opening chats from a chat: spawn, births, errand, ceiling, finish notice

The `spawn` tool opens a chat with a mission. The new chat starts cold, so the mission must stand on its own. Its fields are `mission` (required), `name`, `title`, `errand`, `where` (`local` or `cloud`, default the caller's side), `repo` (for cloud chats), `model`, `effort`, `agent`, `account` (local only), `ceiling` and `count`. Without `agent`, the child runs on the caller's provider. On a provider other than Claude, the Hive reads that provider's models on this machine before it opens a local child: a `model` that names exactly one model in part (`hydrogen` for `gemini-4-hydrogen`) becomes that model. A `model` that matches several models is refused with the ones it matches, and a `model` the provider does not run is refused with the list of the ones it runs. If the list cannot be read, the `model` goes through as written. `effort` is one word the model offers (`low`, `medium`, `high`, `xhigh`, `max`). Claude, Codex and Kimi take it at birth, and the others ignore it (on Antigravity the level is part of the model id). Without it, the child uses its provider's default.

- **Births**: a chat opens at most 3 chats per round. The budget comes back with the person's next message. A chat opened by a chat can open its own the same way. When it is spent: "this chat has opened 3 of 3 chats this round, and nothing was opened now".
- **Errand**: the person's request in their words, the same line on every chat opened for it. Without one, the child takes the errand of the chat that opened it. Errands live in `~/.hive/errands.json`, with the opener in `by`.
- **Ceiling**: what the child may do through the Hive's tools. `read` only looks (peers, peek, guide, screenshots). `operate` also messages, asks, browses and closes. `full` also spawns. The child gets the caller's ceiling or a narrower one, never a wider one. Ceilings live in `~/.hive/ceilings.json` (default `full`). A blocked tool says `this chat runs with a "read" ceiling, and spawn needs "full"`.
- **Finish notice**: the opener is owed an answer after the mission and after each message it sends the child. When a native child ends a turn that is owed, the app sends the child's last reply to the opener as a message from the child: "(the hive, for <child>: it finished the turn you were waiting on and sent you nothing itself, so here is its last reply)". A pending `ask` takes it as the answer. The notice waits 3 seconds after the turn ends, and it waits while the child is working or has a question open for the person. If the child already used `message` to the opener, the turn is marked told and nothing is sent. Turns the person starts by typing in the child do not ping the opener. The reply is cut at 12,000 characters. The last turn told is kept as `told` in `~/.hive/errands.json`. A terminal (TUI) child sends no notice. The app checks every 5 seconds while a chat opened by a chat is still open, with or without the window on screen, so the app must be running.

## Compaction and the context window

Compaction sums up a long conversation and carries on from the summary.

- **Ceiling**: the first of these that is set. Your own: the `autocompact` key in `~/.hive/config.jsonc`, or Settings, "The conversation", "sum up the conversation at", `100k` to `1000k`. The team's: the `autocompact` key in the hub's `hive.json` (see the "hub" topic), which the team changes without a new release of the app; `auto` there leaves it to the agent. Otherwise `400k`. An empty field (`auto` in your config) takes the team's value, which the field shows as its placeholder. Why 400k: Claude on a 1M window otherwise compacts near the end of the window and rereads up to 800k on every turn; on one machine 400k cost about 17% less at about 650 compactions a month, 250k saved 21% but tripled the compactions, and under 200k it cost more. A chat takes a new ceiling when it comes back, not while it runs.
- **Which chats take it**: native chats on Claude, Codex, Kimi, Kiro, Cursor, Antigravity and OpenCode. Gemini compacts by its own rules and posts a warning. A TUI chat takes it only on Claude. On Kimi, Kiro and Cursor, if the summary is still above the ceiling, the chat says so and stops compacting on its own until it reopens. On Antigravity, `agy` reports its usage late, so the chat measures on the turn after the compaction: the line reads `{pre} → ? tokens`, and only if that next turn is still above the ceiling does the chat say so and stop compacting on its own until it reopens.
- **By hand**: `/compact [focus]`.
- **Starting fresh**: `/fresh` starts the chat over in a new session instead of summing it up. It runs like a provider change to the same provider: "waiting for the current turn before starting fresh…", "saving the conversation for the fresh start…", "starting a new session…". The chat keeps its name, folder, model, effort and account. The chat says "started fresh", with the path of the saved conversation. Your next message carries an extract (the first request and the recent conversation) and the path of `conversation.md`, which the agent searches with `rg` when it needs more. If it fails, the old session comes back ("restoring the previous session…").
- **The chat sees how full it is**: the `contextUsage` key in `~/.hive/config.jsonc`, or Settings, "The conversation", "tell a Claude chat how full it is". Off by default. On, every Claude chat on this machine starts with `CLAUDE_CODE_ENABLE_TOKEN_USAGE_ATTACHMENT=1` and reads `Token usage: <used>/<total>; <left> remaining`. The total is the ceiling minus what Claude keeps for the reply (200k gives 180000). A chat takes it when it comes back. Cloud chats do not take it. The setting is internal to Claude Code, so a CLI update can change it.
- **Context window**: the gauge in a native chat's composer runs `/context`. The chat details show "{pct} of {size} context" under "Last turn".

## Code Mode

Code Mode is an experimental Claude Code feature: Claude writes a piece of JavaScript that makes the tool calls, and the chat shows each call under its usual name.

- **Turn it on**: the `codeMode` key in `~/.hive/config.jsonc`, or Settings, "Experimental", "start Claude chats in Code Mode". Off by default.
- **Which chats take it**: new native Claude chats on this machine. The driver opens the session with `CLAUDE_CODE_EXPERIMENTAL_CODE_MODE=1` in the `env` of the SDK `settings` option, the only place where `claude -p` and Agent SDK apps read it. Cloud chats, TUI chats and anonymous chats do not take it.
- **A chat keeps the mode it was born with**: the driver writes `codeMode` to `sessions/<chat>.json` when the session starts and reads it back on every resume. A revive from "Past sessions" opens under a new name and takes the mode from the chat that held the conversation, and a fork keeps the mode of the chat it came from. Claude Code refuses to resume a Code Mode session with the mode off, and a session born without it resumes without it. A change in Settings reaches only new chats, `/fresh` included.
- **No remote control**: Claude Code turns Code Mode off, with no warning, when the session has `--remote-control`. A Code Mode chat opens without it.
- **Logins it can resume on**: Claude Code does not resume a Code Mode session on a login by API key. When the plan of a Code Mode chat runs out, the chat skips the API key logins in the order and waits for the next reset if no other login has room. Moving it to an API key login by hand is refused: "this chat runs in Code Mode, and Claude Code does not resume a Code Mode chat on a login by API key".
- **When Claude Code refuses**: the chat posts Claude Code's own line, for example `Code Mode (experimental) isn't available: ...`, and runs with the ordinary tools. Requirements: Claude Code 2.1.323 or newer, a subscription, Console or cloud-provider login (not a gateway), and Opus 5.5, Sonnet 5.5, Haiku 5.5 or Fable 5.2.

## Sleep and idle compaction on long silence

Both apply to native Claude chats only.

**Warm chat**: while the new chat screen is open, one Claude process waits already started, and the first message lands on it. So the first word comes sooner. There is never more than one. It leaves by itself after 5 minutes without a message, or after 2 minutes when the machine is short of memory, and it leaves when the Hive closes. It uses no model while it waits. It is never in the list of chats, in the fleet file or in the history. A chat takes the normal road when it asks for something else: another folder, a new worktree, another account, an anonymous chat, another agent or the server. The same happens when a settings file changed after the process started, when the Mac is in low power mode, and when the memory is full. In the events of a chat, `spare_worn` says it was born on the waiting process, and `spare_dropped` says why it was not. `HIVE_WARM_CHAT=0` turns it off.

**Sleep**: an idle chat goes to sleep after 30 minutes while someone watches it, or after 15 minutes when nobody does. Asleep, it frees the agent and keeps its session. The next message wakes it on the same conversation. When the Hive updates, a sleeping Claude chat moves to the new version within two minutes, still asleep, so it wakes up on it. It never sleeps during a turn, with a queued message, an open question or a background task. To put resting chats to sleep at once, use the memory popover (see "Memory and disk on this machine" in the "tools" topic). Env vars: `HIVE_SLEEP_AFTER_MS` and `HIVE_SLEEP_UNWATCHED_MS` (`0` turns sleep off), and `HIVE_SLEEP_REBIRTH=0` keeps the same process while asleep.

**Idle compaction**: after an hour of silence, the prompt cache expires and the next message costs a full cache write. So the chat compacts a little before that, while the cache is still cheap. Rules:

- The conversation has at least 200k tokens (`HIVE_IDLE_COMPACT_MIN_TOKENS`) and uses the one-hour cache.
- It fires at 90% of the cache life after the last turn (54 minutes), or after `HIVE_IDLE_COMPACT_AFTER_MS`.
- It runs once per quiet stretch, and only if real work happened since the last compaction.
- A busy chat waits and tries again each minute, until the cache has gone cold.
- A sleeping chat wakes to compact and goes back to sleep.
- `HIVE_IDLE_COMPACT=0` turns it off.

## Moving a chat to another provider

A native chat can continue on another provider. Open the model picker and pick a model of another provider.

1. If the chat is working, it waits for the turn to end: "waiting for the current turn before changing providers…". Use "cancel provider change" to stop. After 10 minutes it gives up.
2. "preparing the conversation for {agent}…": the Hive stops the old driver and writes the history.
3. "connecting to {agent}…": the new provider starts in the same folder.
4. The chat says "continued with {agent} · {model}".

The new provider gets an extract: the first request, the recent conversation, and the path of the full saved history. Messages sent during the change are refused: "this chat is changing providers; send the message when it finishes". If the change fails, the Hive restores the old provider ("restoring the previous provider…") and offers "Try again". A Hive restart during a change also restores the old provider. The files are in `~/.hive/transfers/<name>/`: `current.json`, and per change `source.json`, `conversation.md` and `context.md`.

## Subagents

When a native chat runs subagents (the Agent or Task tool), each one shows as a card in the chat with its own steps. For local chats the Hive reads each subagent's transcript from `~/.claude/projects/<folder>/<session-id>/subagents/agent-<id>.jsonl`. A subagent counts as running while it is not finished and wrote in the last 2 minutes.

## Turns, checkpoints and file changes

**Turn checkpoints** are for local chats with a worktree (not the repo's main checkout).

- After each turn, the Hive saves a snapshot of the worktree as the git ref `refs/hive/checkpoints/<chat>/<n>`. The commits and branches stay as they are. The last 60 are kept. The first one is the baseline "start".

**Chat details** (a chat open alone) show:

- "Where": repo, worktree or folder, and branch.
- "Changes · not committed": each file with its diff. "Accept" marks it reviewed ("only here, git does not change"). "Discard" puts the file back to the last commit; a new file is deleted. "Open in editor" opens the file.
- "Commits ahead of {base}", and "Last turn".

For a local chat, "Open in editor" uses the first editor found: cursor, code, windsurf, zed, then the system opener. For a cloud chat it uses the Hive's own editor, which saves the file on the server.

## Worktrees per chat

A local chat starts in the hub folder. To work on its own branch, it makes a git worktree (Claude's EnterWorktree, or `git worktree add`). A race tells each chat to do this. A cloud chat always opens in a worktree of its own (see "Which folder a chat opens in").

The Hive tracks the folders each chat works in and finds the worktrees in them. Closing a local chat removes its clean worktrees and asks about the others (see "Closing a chat"). The "Worktrees on this machine" panel lists every worktree. A worktree is idle after 1, 3, 6 or 24 hours. Sweeping deletes only the folder: "the branch and its commits stay where they are". A worktree with a chat in it, a file nobody committed, a commit nobody pushed or a lock is never swept. A second button sweeps only the worktrees untouched for 3 days or more. A chat holds a worktree only while the worktree was touched in the last 3 days.

## The terminal and shell lines

- **Shell line**: in a native chat, `!<command>` runs the line in the chat's folder, in a login shell: `$SHELL` (else `/bin/sh`), Git Bash on Windows, and `cmd.exe` only when Windows has no Git Bash. The output lands in the chat without going through the model. `!!<command>` runs it without keeping it in the chat's history. Limits: 4,000 characters, 120 seconds, 64 KB of output (the middle is cut). At 120 seconds the line and every process it started are stopped. A process the line leaves running in the background does not hold the answer on Windows: it comes when the shell is done.
- **Run button**: when the chat answers with a code box that holds one shell line (`! <command>` or `!! <command>`), the box shows "run" beside "copy". Pressing it runs the line in that chat, as if you typed it. "copy to chat", between the two, puts the line (`!` included) in the chat's box instead, so you can edit it before Enter; Ctrl+Z (⌘Z) brings back what was in the box. The button hides while the answer is still coming in, and in a chat mirrored from another machine.
- **Terminal seat**: the new-terminal key (see the "interface" topic) opens a plain shell in the hub folder, titled "Terminal". It closes when its shell ends ("the shell ended, so this seat closed").
- **TUI chat**: the tile is the real terminal of the provider's program. Seat menu items: "type in this session", "take the keyboard back", "kill session".
- **Driver output**: a native chat's driver runs in the chat's tmux window and prints one short line per event. To read it, run `tmux attach -t hive-local` and pick the window with the chat's name.

## When an account runs dry

If a provider refuses a turn because a limit is spent ("you've hit your … limit", "usage limit reached", "you have reached your specified API usage limits", "credit balance is too low"):

1. The Hive marks that login as spent for the whole machine, until its reset time (or 30 minutes if the message gives none).
2. The next login with room, in the provider's order, takes the turn over: "{gone} had no room left — {here} picked the turn up from here".
3. If every login is spent: "every login on this machine is out of room — {gone} comes back {when}". The chat plans to run the turn again at the earliest reset plus 30 seconds: "it picks the turn up again by itself at {when}". If any login gets room before that (a new sign-in, a mark that was cleared, a login you added), the chat runs the turn on it within a minute.

## When an answer stops or a chat does not open

These two are for the conversation look. The other looks show the text of the error.

- **The answer stopped midway**: a turn that ended on an error that is not a limit or a login says why in common words. "Continue" sends "Go on from where you stopped". "See the error" opens the text the provider gave, with "Copy". Once the chat goes on, the block shrinks to one line, still with the error behind it.
- **The chat did not open**: the message stays where you sent it, with an outline. "Try again" asks for the chat once more, "Edit" brings the message back to the box with its pictures and files, and "See the error" opens the reason.
4. When its own login has room again, the chat moves back to it: "{here} has room again, so this chat is back on it".

An expired login is read again once: "{gone} answered with an expired login — this chat reopened it and is trying once more". If it is still expired: "the login on {gone} expired — sign in again in Settings, then send the message again" (see the "providers" topic).

The spent list is `~/.hive/accounts/spent.json` for Claude and `~/.hive/providers/<provider>/spent.json` for the others. The login order is in `order.json` in the same folder.

## A chat that fails, stops answering or will not start

- **Will not start**: "{agent} closed the window as soon as it opened — the agent did not start: <last lines of its window>". A missing CLI says "<program> is not installed on this machine" (see the "providers" topic).
- **Turn error**: "what it left for you" in the seat menu shows the last turn. "the turn ended in an error", or "it stopped on {stop}, not on its own". Driver warnings and errors show as lines in the chat.
- **Stuck turn**: stop the turn (see the "interface" topic). A stop that waited more than 60 seconds is dropped: "press stop again if the turn still needs it".
- **The screen does not update**: "reconnect" in the seat menu connects the view to the chat again.
- **A crashed chat**: its window closes. Every 20 seconds the Hive brings back the local chats listed in `<hub>/.hive/fleet.json`, with their conversation. A chat that dies again within ten minutes of coming back goes to "Archived chats".
- **Lost conversation**: if the stored session id has no conversation, the chat says "there is no conversation stored under <id> to pick up, so this seat starts one".
- **Not recorded**: "the events file stopped taking writes — the transcript is no longer being recorded (<file>)". Fix the disk, then reopen the chat.
- **Restart by hand**: close the chat, then revive it from "Past sessions" or "Archived chats". The conversation comes back.

## Where a chat's files live on disk

`~/.hive` is `HIVE_HOME`. `<hub>` is the hub folder.

| Path | What it holds |
| --- | --- |
| `~/.hive/events/<name>.ndjson` | the event log: one JSON line per event, with `seq` and `ts` |
| `~/.hive/sessions/<name>.json` | session id, folder, model, effort, mode, title, account, births, sleep state |
| `~/.hive/sock/<name>.sock` | the native chat's control socket |
| `~/.hive/shots/<name>/` | images the chat received or produced |
| `~/.hive/transfers/<name>/` | provider changes and fresh starts |
| `~/.hive/drafts.json`, `errands.json`, `ceilings.json` | unsent text, errand labels, tool ceilings |
| `<hub>/.hive/prompts/<name>.md` | the first message of a local chat |
| `<hub>/.hive/fleet.json` | the chats the Hive brings back after a restart |
| `<hub>/.hive/archived-seats.json` | archived chats |
| `<hub>/.hive/closed-seats.json` | the last 25 chats you closed, for reopening |
| `<hub>/.hive/titles.json` | chat titles |
| `<hub>/.hive/pr-links.json` | the pull request linked to each chat by hand |
| `~/.claude/projects/<folder>/<session-id>.jsonl` | the Claude transcript |
| `~/.hive/config.jsonc` | `autocompact`, `contextUsage`, `closeQuietAfterDays`, `cleanupAfterDays`, `cleanupFolders`, `titleInstructions` |

To watch a chat's events live, run `tail -f ~/.hive/events/<name>.ndjson`.

## In the code

- `server/seats.mjs`
- `server/sessions.mjs`
- `server/worktree.mjs`
- `server/idle-compact.mjs`
- `server/sleep.mjs`
- `server/provider-transfer.mjs`
- `server/shell-line.mjs`
- `server/terminal.mjs`
- `server/engine/protocol.mjs`
- `server/engine/seat-core.mjs`
- `server/engine/seat-command.mjs`
- `server/engine/driver.mjs`
- `server/engine/turn-driver.mjs`
- `server/engine/leftovers.mjs`
- `server/engine/failover.mjs`
- `server/engine/accounts.mjs`
- `server/engine/transfer-context.mjs`
- `server/peer/peer.mjs`
- `server/peer/peer-tools.mjs`
- `server/peer/ceilings.mjs`
- `app/routes/seats.mjs`
- `app/routes/archive.mjs`
- `app/routes/checkpoints.mjs`
- `app/routes/changes.mjs`
- `app/routes/drafts.mjs`
- `app/lib/naming.mjs`
- `app/lib/titling.mjs`
- `app/lib/quiet-seats.mjs`
- `app/lib/diary-prune.mjs`
- `app/lib/turn-checkpoints.mjs`
- `app/lib/opener-notice.mjs`
- `app/lib/fleet.mjs`
- `app/lib/race.mjs`
- `app/lib/errands.mjs`
- `app/lib/drafts.mjs`
- `app/lib/config.mjs`
- `app/src/app/draft-seat.js`
- `app/src/app/new-chat.js`
- `app/src/app/opened-files.js`
- `app/main/open-files.js`
- `app/main/finder.js`
- `app/src/app/seat-menu.js`
- `app/src/app/provider-transfer.js`
- `app/src/app/history.js`
- `app/src/app/archived.js`
- `app/src/app/seat-changes.js`
- `app/server.mjs`
