# Team and cloud

Your own Hive server, trust and invites, the phone, encrypted sync, the team's pages (on the company Drive, or on the shelf without one), the Slack bridge and team deployment files.

## The pieces beyond one laptop

- **The desktop app** runs local seats on this machine and signs every request it sends with its own key.
- **A Hive server** is one node process. It runs cloud seats, keeps the list of trusted keys (the roster), relays the team's panels and stores the sealed sync logs. It needs no Kubernetes and no cloud account; a container on any machine is enough.
- **The phone** is a web page the server itself serves at `/phone/`. The list opens with the chats the Hive window on the computer has on its screen, in the same order; with the window closed, the last ones it had. A chat off the screen comes up only while it waits on you. The button with the crossed eye, beside **+**, opens the chats that are off the screen on the computer and says how many they are; the ones you archived come after them, on the same page. A chat you closed is only in the search. The search still looks in all of them. A subchat never has a row of its own in the list: its sign is on the row of the chat that opened it, and a line at the top of that chat opens the list of its subchats. When a subchat asks something, the row of the chat that opened it goes to the top with the question, and a tap goes straight to it. Its end does not buzz the phone. The subchats of a chat that closed wait on that page too. When the conversation look is on at the computer, the page wears it too, with the colors of the theme: a decision comes as a card on top of the list, a swipe to the right takes the answer the chat advised (when it advised none, the card comes back) and a swipe to the left opens the chat. Inside a chat it shows what was said, by you and by the chat, each message with its hour, and what the chat asks. The steps, the messages from other chats and the pictures the tools took stay behind one line of work, and a tap opens it; a tap on a message shows its copy button. When the chat keeps a list of steps, its top says which step it is on, and the button at the top right opens three lists: the plan, what is open (pages and pictures) and the work (its subchats and its own turns). A file the chat names opens on the phone with a tap: video, sound, picture, PDF, HTML page, Markdown, table, text and code. A picture shows where the message puts it, or right under the words that name it; a video, a sound and a PDF stay as a link to tap. The file comes from the computer that runs the chat, sealed, in pieces, and the server drops each piece once the phone has read it, so that computer has to be on with the Hive open. It follows the same limits as on the computer (the chat's folder, its attachments and the temporary folder) and goes up to 100 MB; of a text it brings the start. What the phone does not show, such as a spreadsheet, goes to another app with the button at the top right. Only a device of the same person can ask for a file. The Hive on the computer tells the phone who opened each chat, also for a chat that runs on the server and for one that was already there. Nothing is installed from a store. A new chat opens with your message already in it, and you can go on typing while the computer opens it; if it does not open, the message stays there, with "Try again", "Edit" and the error behind "See the error", also after the page closes. When a plan limit ends and another account takes over, the phone says nothing. With no account left, the chat ends with one card that says when it comes back, how long that takes and a bar that fills until then. Its switch "Go on by itself" does the same as the one on the computer. The list marks the chat with a clock and the hour, and the phone rings once. An answer that stopped in the middle says why, with "Continue", which asks the chat to go on from where it stopped. A message that did not arrive stays under the conversation, on the phone, until you send it again or take it back to the box. Someone who prefers a native app can use T3 Code from the App Store, which connects to the same server (see "Use the T3 Code app").
- **A team** is a set of servers that know each other, normally one per person. They meet through a one-time invite link.
- **The company Drive**, once the team sets one, is where the `publish` tool writes the team's pages, in the folder the team set. The Hive then hides the shelf and leaves its repository alone, and a link to a shelf page opens that page on the Drive, under its old address.
- **The shelf** is a private GitHub repository every member clones. In a Hive with no company Drive it is the team's gallery of pages, comments, shared tasks and groups, and `publish` writes to it as it always did.

Everything team-related goes through a server: the "Who gets in" screen, invites, the team panel, the phone and cloud seats all need `HIVE_SERVER_URL` (see "Point the app at a server"). Cloud seats alone also work with a machine reached over SSH (see "Reach a machine over SSH").

## Local and cloud seats (the side)

Every seat has a side. The new-chat form asks under **Where it runs**: "Local" (`local · your machine`) or "Remote" (`remote · server`).

| | Local | Cloud |
|---|---|---|
| Runs on | this computer | the Hive server |
| State folder | `~/.hive` (`HIVE_HOME`) | `<workspace>/hive` on the server (`/workspace/hive` in the container) |
| tmux session | `hive-local` | `hive` |
| Login | the accounts on this machine | the server's own login ("accounts live on your machine — a cloud chat uses the server's own login") |

- A cloud seat can take a **repo** ("the repo the cloud seat clones") and a **branch**. The server makes a git worktree at `/workspace/worktrees/<repo>/<seat>` from `origin/main`, on the branch `<owner>/-/<seat>` unless you name one. The repository must already be cloned at `/workspace/repos/<repo>`, or the seat fails with "there is no <repo> on this server".
- Every seat process gets `HIVE_SIDE` set to `local` or `cloud`.
- The ⋯ menu has **new terminal on the server** for a shell on the server.

## Run a server with Docker

From a checkout of the Hive:

```
cd infra/docker
docker compose up
```

- Compose builds one image (`hive:local`, service `hive`) with node 22, git, tmux, gh, ripgrep, openssh-server, mosh and the Claude Code CLI. Other agent CLIs are not in the image.
- The server answers on `http://127.0.0.1:8791`. Compose publishes the port on `127.0.0.1` only.
- On boot it prints `server: <host>:<port> — key SHA256:…` and `server: state in <folder>`. The key is the server's identity. If it changes without the volume being wiped, find out why before you trust it again.
- `GET /health` is the liveness check; the image's healthcheck calls it every 30 s. The container restarts `unless-stopped`.
- Every boot appends to `/workspace/hive/boot.log`; problems appear there as `boot-error step=<step> detail=<detail>`.
- If the hub folder has no `.env` and `/workspace/secrets/env` exists, boot copies that file to `<hub>/.env`.
- Attach to the seats from a terminal: `docker compose exec -it hive tmux attach -t hive`. Each seat is a window named after it. Detaching leaves everything running.

## Run a server without Docker

On a machine with node 22, tmux, git and the Claude Code CLI:

```
cd server && npm ci --omit=dev
HIVE_WORKSPACE=$HOME/hive node server.mjs
```

- The layout on disk is the same as in the container, under `HIVE_WORKSPACE`.
- Outside a container the server binds `127.0.0.1` (`HIVE_BROKER_BIND`). Set `HIVE_BROKER_BIND=0.0.0.0` only on purpose: there the bind is the only boundary.
- `HIVE_BROKER_SOCKET=<path>` makes it listen on a unix socket (mode 600) instead of a port.

## What the server keeps and where

Everything lives under one root, `HIVE_WORKSPACE` (default `/workspace`, the compose volume `workspace`). The volume is what survives a rebuild; delete it and you get a new key, no seats and no logins.

| Path | What |
|---|---|
| `/workspace/hive` | the state folder: `events/`, `sessions/`, `sock/`, `fleet.json` (seats written down on stop and restored on boot), `boot.log` |
| `/workspace/hive/allowed_signers` | keys trusted at boot (`HIVE_ALLOWED_SIGNERS` overrides) |
| `/workspace/hive/server/identity.json` | the server's own key pair (mode 600) |
| `/workspace/hive/server/roster.json` | every trusted key with its name and kind, and revocations |
| `/workspace/hive/server/peers.json` | peer servers and open invites |
| `/workspace/hive/server/grants.json` | lent keyboards |
| `/workspace/hive/server/sync/` | the sealed sync logs, blobs, asks, the phone roster and the notices key |
| `/workspace/hive/server/team-memory-log/` | the signed team memory log, one file per author, and the authors it was told to forget |
| `/workspace/hive/team-memory/` | the team memory the seats read: one file per memory and `MEMORY.md`, rewritten from the log |
| `/workspace/repos` | the hub and the repositories (`HIVE_HUB` overrides) |
| `/workspace/worktrees` | worktrees of cloud seats |
| `/workspace/home` | `HOME` of the user inside the box, with the Claude credential |

## Server environment variables

| Variable | Default | What it decides |
|---|---|---|
| `PORT` | `8791` | the port the server listens on |
| `HIVE_PORT` | `8791` | the host port compose maps to it |
| `HIVE_BIND` | `127.0.0.1` | the host address compose publishes on; `0.0.0.0` opens it to the network |
| `HIVE_BROKER_BIND` | `127.0.0.1` (`0.0.0.0` inside the container) | the address the server process binds |
| `HIVE_BROKER_SOCKET` | none | listen on a unix socket instead of a port |
| `HIVE_SERVER_URL` | `http://127.0.0.1:8791` in compose | the address the server gives about itself; invites need it |
| `HIVE_SERVER_NAME` | `hive` in compose | the server's name; also the name that marks a key as yours in `allowed_signers` |
| `HIVE_OWNER_KEY` | none | one public key trusted as yours from boot |
| `HIVE_WORKSPACE` | `/workspace` | the root of everything it keeps |
| `HIVE_HUB` | `<workspace>/repos` | where the hub is |
| `HIVE_SEAT_WINDOWS` | `1` | open each seat in a tmux window |
| `HIVE_TMUX_SESSION` | from the workspace | the tmux session for those windows; set it when two servers share a machine |
| `HIVE_SSH_PUBKEY` | none | when set, sshd starts and accepts this key; when empty, sshd never starts |
| `HIVE_NOTICE_URL` | none | a notice service of your own that also hears about every question; see [Phone notices and buzz](#phone-notices-and-buzz) |
| `HIVE_NOTICE_TOKEN_FILE` | none | the file with the token the server shows that service; without both, nothing is sent |
| `HIVE_NOTICE_LANGUAGE` | `en` | the language of those notices: `en` or `pt-BR` |

## Make the server trust you

The server answers only signed requests from keys on its roster. There are no passwords or bearer tokens.

- The desktop app's key is `~/.hive/identity.json`; its public half is `~/.hive/identity.pub`. The app writes both on first start. This is the key a server must trust.
- Hand it to the server at start: `HIVE_OWNER_KEY="$(cat ~/.hive/identity.pub)" docker compose up`. The server adopts it on boot as your own machine; a restart with the same key changes nothing.
- The welcome shows the same thing: "The server of your team does not know this computer yet. Send this line to who takes care of it.", with a `HIVE_OWNER_KEY="…"` line to copy. It goes on by itself when the server accepts the key.
- More keys go in the `allowed_signers` file, one per line: `<name> ssh-ed25519 AAAA…`. A line whose name equals the server's name (`HIVE_SERVER_NAME`, else `HIVE_DEV`) becomes your own machine (kind `mac`). Any other name becomes a peer. The file is read on boot, so restart the server after you edit it.
- Each request carries `x-hive-key`, `x-hive-at`, `x-hive-nonce` and `x-hive-signature`. The signature covers the method, path, body hash, time, nonce and the server's own fingerprint. The server refuses a request more than 60 s off its clock or with a nonce it saw before.
- On the main API, only `GET /health`, `GET /api/broker` (the server's public key) and `POST /api/invites/redeem` answer without a signature. The phone page under `/phone/` is static and public; the sync under `/sync/` signs its own requests. The routes of the T3 Code app are `/.well-known/t3/environment` (public: a name, an id and a version), `/oauth/token`, `/api/auth/*`, `/ws`, `/api/assets/hive/*` and `/api/attachments/upload/*`; "Use the T3 Code app" says how they are guarded.
- A revoked key stays revoked. Putting it back in `allowed_signers` or `HIVE_OWNER_KEY` does not undo it; the roster keeps the revocation in `roster.json`.
- `infra/scripts/setup.sh` also makes `~/.hive/key-<name>` and prints a line for a server's `allowed_signers`. That is a separate SSH key; the app's HTTP requests are signed with `identity.json`.

## Point the app at a server

The app reads the server address from `~/.hive/config`, a file of `HIVE_KEY=value` lines (an environment variable of the same name wins over the file).

1. Add `HIVE_SERVER_URL=https://hive.example.com` to `~/.hive/config`.
2. Restart the app.
3. The app asks the server's `GET /api/broker` for its key and writes it as `HIVE_SERVER_KEY` in the same file. If the server later answers with a different key, the app writes the new one.

- The welcome checks the server and speaks only when something is missing: "The server of your team has not answered yet.", then the key, then the Claude account on the server.
- Running `infra/scripts/setup.sh` again rewrites `~/.hive/config` and drops a hand-written `HIVE_SERVER_URL`, unless the deployment's `hive-setup.sh` prints one. Write it again after setup.

## Sign in to Claude and other agents on the server

A cloud seat uses the server's logins, not the ones on your computer.

- **From the app:** the welcome step "Last door: log Claude in on the server." Press **Start the login**, **open the authorization page ↗**, sign in, paste the code into "code from the page" and press **Finish the login**. The app also pre-accepts Claude's trust and bypass dialogs on the server and starts Remote Control (button **start remote control**).
- **From a terminal:** `docker compose exec -it hive claude`, then sign in. The credential lands on the volume (`/workspace/home/.claude/.credentials.json`), once per server.
- **Other agents:** the image ships only Claude Code. Install another CLI on the server and run its own login in **new terminal on the server** or `docker compose exec -it hive <cli>`. The server reports which agent CLIs it has.
- **GitHub on the server:** `docker compose exec -it hive gh auth login`.

## Reach the server from somewhere else

Put the box on a machine with an address (a VPS, a cloud instance, a server at home). Two settings change, and neither happens by accident:

```
HIVE_BIND=0.0.0.0 HIVE_SERVER_URL=https://hive.example.com docker compose up
```

- `HIVE_BIND` decides who may reach the port. `HIVE_SERVER_URL` is what the server tells clients, phones and peers about itself, so it must be the address they can actually reach.
- The server speaks plain HTTP. Put something that terminates TLS in front of it (a reverse proxy or a tunnel of your choice). The phone page needs `https`, because the browser gives its key storage only to a secure origin (or `localhost`).
- Anyone who reaches the port reaches a machine that runs commands. Open it the way you would open SSH.
- `HIVE_SSH_PUBKEY="<public key>"` starts sshd in the box for that key; mosh is installed too.

## Reach a machine over SSH

A machine you already reach with `ssh` can be the server, with no Docker, no open port and no TLS in front of it. The app installs the server there, starts it and talks to it through an SSH tunnel.

1. Check that `ssh user@host` works from a terminal without asking for a password. The app runs ssh with `BatchMode=yes`, so a key or an agent has to answer, and the host's key has to be in `known_hosts` already.
2. Open a new chat and pick **remote · server**.
3. Open the machine box under **remote · server**, pick **add an ssh host**, type `user@host` and press **connect**. `user@host:2222` names another port. An alias from `~/.ssh/config` works alone.
4. Wait for the line under the hosts to say the host is connected.
5. Click the folder button under that line and pick the folder on the host where the chat opens: your hub there, another project, or the home folder.
6. Send the first message.

- Nothing is written in `~/.hive/config` and the app does not restart. The app keeps the hosts you added in `~/.hive/hosts.json`, and each one is a row of the machine box in the next new chat. The box opens a list you can search, like the project box of a local chat; each host shows whether it is connected.
- Several hosts work at the same time, next to the local chats and next to the server at `HIVE_SERVER_URL`. A chat stays on the host it was opened on.
- A chat on a host shows the host's name on its tile. The list of chats has a **Remote** filter next to **All** and **Local**, for every chat that does not run on this computer.
- The folder button lists the folders of the host, starting at its home folder. Click a folder to go in, type to filter, or type a whole path and press enter. **open the chat here** takes the folder shown. A folder that holds a git repository is marked `git`.
- The app keeps the folder with the host in `~/.hive/hosts.json`. The next chat on that host starts in the same folder, and so does a chat that another chat opens there.
- A chat on a host runs in the folder itself, on the branch that folder is on. It makes no worktree.
- A terminal opens on a host too: open the command palette and pick **new terminal on `<host>`**. It is a plain shell on that host, in the folder kept for the host, or in the home folder when none is kept.
- A chat on a host has its own terminal, like a chat on this computer: the terminal button in the chat's bar, or its key, opens a drawer with a shell on the host, in the chat's folder. The shells of a chat close with the chat. A chat that another computer opened on the same host has no terminal drawer here.
- A host you added connects when you pick it in a new chat, and at start when it still has chats. **forget this host** removes a host that has no chats.
- `HIVE_SERVER_SSH=user@host` in `~/.hive/config` still works: that host is always in the list, connects at start, and is removed only by taking the line out. `setup.sh` keeps the line.

- The host needs node 22 or newer, npm, tmux, git and tar. A chat on it also needs the agent CLI (for example Claude Code) installed and signed in there, under the same user.
- The app reads the PATH from the user's login shell on the host, so a node installed with nvm, mise, fnm or volta is found.
- On the first connection the app copies its `server` folder to `~/.hive-host/server`, runs `npm ci --omit=dev` there and starts `node server.mjs` on the unix socket `~/.hive-host/server.sock` (mode 600). Nothing listens on a network port of the host.
- The tunnel ends on `127.0.0.1` of this computer, on a port picked when the app starts. Requests through it are signed as on any other server.
- The app adds this computer's key to `~/.hive-host/workspace/hive/allowed_signers` as your own machine. A second computer of yours that adds the same host adds its own key the same way, and the server restarts once to read it.
- The server keeps running when the app quits and when the tunnel drops. The app opens the tunnel again by itself.
- A host that sleeps stops answering, and its chats stop with it. A laptop on battery sleeps after a few idle minutes. When you open or write to a chat there, the app tries the host three times before it says the machine did not answer.
- After an app update, the next connection copies the new server and restarts the one on the host. The server writes its chats down when it stops and restores them when it starts.
- Everything on the host is under `~/.hive-host`: `server/` (the code), `workspace/` (the same layout as `/workspace` in the container), `server.log`, `server.pid` and `install.log`.
- The **repo** and **branch** fields belong to the server at `HIVE_SERVER_URL`. A host shows the folder button in their place. A chat that a tool opens on a host with a repo still needs it at `~/.hive-host/workspace/repos/<repo>`. A symlink to a clone you already have works.
- The hub on the host is `~/.hive-host/workspace/repos/<name>`, where `<name>` is the name of your hub folder on this computer. With the hub cloned or symlinked there, a chat on a host with no folder picked opens in a worktree of the hub, under `~/.hive-host/workspace/worktrees/<name>/<chat>`. Without that folder and with no folder picked, the chat opens in the home folder of the host.
- The app was written for the container, where everything is under `/workspace`. For a host reached over SSH it rewrites those paths before they leave: `/workspace/home` becomes the user's home there, and the rest of `/workspace` becomes `~/.hive-host/workspace`. A home folder with spaces or other unusual characters is refused.
- The server links the tools it found (node, npm, the agent CLIs, gh) into `~/.hive-host/workspace/npm-global/bin`, which is where a `!` line of a cloud chat looks first.

## Reach a machine through Rex

With Rex (the terminal multiplexer) on in **Settings > Experimental**, the hosts you set up in Rex show up as hosts in a new chat, marked **Rex**. The app reaches them through Rex instead of its own ssh, and their chats run in the Rex of that machine. Experimental.

1. Add the machine in Rex first (`rex hosts add`, or the Rex app), and check that `rex -S <host> whoami` answers. The app never adds a host to Rex and never installs Rex on a machine.
2. Turn on **Settings > Experimental > run chats and terminals in Rex** and restart the Hive.
3. Open a new chat, pick **remote · server**, open the machine box and pick the host marked **Rex**. Typing `rex` in the box finds them.
4. Wait for the line under the hosts to say the host is connected, pick the folder and send the first message.

- The app asks Rex for its hosts (`rex hosts list`) when it starts and then once a minute. Two Rex hosts with the same address are one host in the app, under the name of the first one Rex lists. A host that Rex no longer lists can not be added again. **forget this host** drops what the app kept about a Rex host (its folder); while Rex still lists it, it stays in the list.
- Every call to the host goes through Rex: `rex run` for the scripts, `rex cp` for the server files, and `rex forward new -L` for the tunnel. They live in a session of their own on the host, `hive-door`, with one window, `server-log`, that follows `~/.hive-host/server.log`.
- The server on the host listens on a free port of `127.0.0.1` of the host, not on a unix socket, because `rex forward` carries TCP only. It writes the port and its key to `~/.hive-host/server.door` (mode 600). Requests through the tunnel are signed as on any other server.
- The key the server started with comes back through Rex, and the app keeps it for that connection. A server behind the tunnel that answers with another key is refused.
- Rex ends the processes of a window when its command ends, so the server starts in a session of its own and outlives the script that started it.
- The chats on the host run in Rex there, in the session `hive`, so the Rex app shows them live. The server uses the same layer as the local Hive (`server/rex-tmux.mjs`): it installs a `tmux` of its own in `~/.hive-host/workspace/hive/rex-tmux/bin` and puts it first on the PATH of its chats. Chats that were already in the host's tmux stay there, and the server lists both.
- The terminal of a chat on the host reads the screen a few times a second, because Rex does not stream it yet.
- A host from Rex needs node 22 or newer, npm, git, tar and the `rex` command. tmux is optional there.
- `rex forward` reconnects by itself when the network drops. A check that fails marks the host as down but keeps the tunnel; the next connection uses it again while the server keeps its port.
- The same host reached over ssh and through Rex shares `~/.hive-host`. The server restarts when the other path asks for the other door, so use one path per host.
- The team panel, "Who gets in", the phone and the conversation history talk to one server only: the one at `HIVE_SERVER_URL`, or the first connected host when there is none.
- The phone and team invites need an address other devices can reach. A server reached only over SSH has none, so they stay off until you also publish it (see "Reach the server from somewhere else").
- The host runs chats as cloud chats: they register the Hive's tools in that user's Claude Code settings. Do not use a host where the same user also runs the Hive desktop app.
- Stop the server on the host with `kill "$(cat ~/.hive-host/server.pid)"`. To remove it, stop it and delete `~/.hive-host`.

## The "Who gets in" screen

Open it from the ⋯ menu: **who gets in**. It lists everything that can reach your server and refreshes every 15 s, or every 2 s while a code is open (**read again** forces it). With no server it says "no server answered".

- **devices**: your machines ("the machine you are on", "another machine of yours", a key from `allowed_signers` that never came in: "a key the trust file vouches for — no machine ever came in with it"), the server itself ("in the cloud"), phones and services. Machines show "always" and cannot be revoked here; phones and services have **revoke**.
- **pair a device** opens an eight-letter code for a phone; **connect a service** opens one for a service (see "Connect a service"); **connect a computer** opens one for another computer of yours (see "Open this Hive from another computer").
- **people**: peer servers ("in since … · sees your seat cards and can ask for the keyboard"), keys allowed by file that never came in ("by file"), and open invites ("an open invite", with **copy the link** and **cancel**).
- **invite someone** makes a new invite link.
- "someone invited you? paste the link here" plus **go in** joins someone else's team.
- A device that paired and still waits for your computer shows **allow** and its check code. The device shows the same code; press **allow** only when the two match. The chats of this computer reach no device before that.
- A device that changed its keys waits again, with "changed its keys". Allow it only if you know why.
- `node app/lib/pair.mjs list` and `node app/lib/pair.mjs allow <name> "<code>"` do the same from a terminal.
- Revoking access drops whatever is open on it at once.

## Your other machines

A second computer of yours joins your server as your own machine, not as a person.

1. On the second computer, open the Hive once so it writes `~/.hive/identity.pub`.
2. Add a line `<server name> <contents of identity.pub>` to the server's `allowed_signers`, where `<server name>` is the server's `HIVE_SERVER_NAME`.
3. Restart the server.
4. Put the same `HIVE_SERVER_URL` in that computer's `~/.hive/config` and restart its app.

5. If the new computer has **my phone** on, each computer asks to allow the other in **who gets in**. The code of a computer is on its own row there. Allow your phone on the new computer too.

- Settings → **This computer** → **my other computers** (config key `machines`, default off) decides whether your other computers may read and drive the seats of this machine. Seeing them in the rail does not depend on it.
- Settings → **This computer** → **name of this computer** (config key `machine`, up to 32 characters) is the name the team sees for this computer in the rail. Empty uses the computer's own name.

## Open this Hive from another computer

A laptop can show the whole Hive of the computer where your chats run: the same screens, chats, files and terminal. The chats keep running there. Both computers need the Hive app and the same server, reached over `https`.

1. On the computer where the chats run, open **Devices and people** and press **Connect another computer**. It shows an eight-letter code and copies a link that carries it.
2. On the laptop, open the Hive and press **Use the Hive of another computer**: it is on the first screen, and in **Devices and people** once the Hive is set up. Paste the link, or type the address of the server and then the code.
3. The laptop opens a window with a check code of twelve characters. The other computer shows the same code under **Devices and people**: compare them and press **Allow**. The window fills in by itself.

- The laptop opens there again the next time. **This computer**, in the menu of the Hive, or **Use this computer**, on the waiting page, goes back to its own Hive.
- Everything that passes is sealed between the two computers with keys made for that connection. The server carries it and cannot read it. The key of the laptop opens nothing else on the server.
- Allowing a laptop gives it all this Hive can do, the terminal and the files included. Press **Remove** on its row to cut it at once; to come back it needs a new code.
- The code lasts thirty minutes, works once, and five wrong tries close it. Making one turns on Settings → **This computer** → **my other computers**; turning that switch off closes what is open.
- The computer where the chats run has to be on, awake and with the Hive open. The browser and the device pane of a chat, and picking a folder in a dialog, stay on that computer.

## Add a person to the team

People join through invites between servers. Each person has their own server, and both servers need a working `HIVE_SERVER_URL`: the joiner's server sends its own address, and invites refuse to open without one ("this server has no address to invite anyone to — set HIVE_SERVER_URL").

1. In the Conversation look, the inviter opens **People** → **Invite someone**. The Hive copies a whole message with the link in it, ready for a DM. In the classic look it is **who gets in** → **invite someone**, then **copy the link** ("send it in a DM, not in a channel").
2. The link is `hive://join?at=<server address>&key=<server fingerprint>&token=<token>`. It works once and lasts seven days. A link copied in People also carries `&from=<Hive name of the inviter>`, which the other Hive shows and does not trust as proof.
3. The person clicks it, or pastes it under "someone invited you? paste the link here". Clicking opens their **Who gets in** with the link filled in: "an invite came in from … — go in when you know who sent it". In the Conversation look, the link or the whole pasted message opens the invite itself in **People**: who sent it, from which server, and what the other side sees.
4. They press **go in** (**Come in** in the Conversation look). Their server calls the inviter's server, checks that it answers with the key the link promised, and the two servers adopt each other as peers.

- A peer server can trade panels and messages, and touches a seat only while its keyboard is lent. It cannot open seats, run scripts or open terminals on your server.
- **revoke** next to a person forgets that peer.
- Invites are kept in `peers.json` on the server; the 32 newest are kept.

## What teammates see of each other

Each app publishes a **panel** to its server, and servers push panels to their peers. Your board is read from that cache.

- Settings → **Notices** → **show my chats to the team** (config key `share`, default on): "The team sees the cards of your chats: titles and state, never the conversation." It also needs your Hive name (`HIVE_DEV`, set during the welcome).
- A seat card carries: name, title, local or cloud, state (needs, working, done, idle and so on), model, summary, short description, what it does now and up to six live tasks. Anonymous seats and plain shells are never published. Up to 40 seats.
- The panel also carries your face, the machine name and which shelf pages your seats have open.
- A panel not refreshed for about two and a half minutes shows as stale ("has the server up and nothing running — or the panel is closed, and the cards went stale.").
- **ask for the keyboard** on a teammate's card sends a keyboard request. The owner sees "keyboard request" with **lend it** or **not now**; **give it back** returns it.
- A poke plays a sound and says on their screen who it was: "{who} poked you". There is nothing to answer. Only people listed in `HIVE_POKERS` may poke.
- ⋯ menu → **shortcuts and settings** (⌥?) → **Notices** → **teammates can call you** (config key `knocks`, default on). Off means "nothing from the team reaches you": no keyboard asks, pokes or questions.

## Ask another person: ask_person

A seat calls `ask_person` with `person` (their Hive name, lowercase) and `question`. The person sees "question from someone else" on their screen, presses **let it in** and picks which of their chats answers. Nothing reaches their chats without that approval, and nothing arrives while their **teammates can call you** is off. The answer comes back to the asking seat as a message. Full tool list: see the "tools" topic.

## Connect a chat to someone else's chat

Two chats of two people can hold a connection and trade messages while a piece of work lasts. Both people accept it first. They need an invite between them once (see "Add a person to the team"), and both need a Hive version that has connections. Sharing the fleet is not needed.

To ask for one:

- Tell a chat to talk to the person, by name. It calls `connect_person`.
- Or open the chat's menu → **Connect to someone else's chat…**, choose the person and write what the chat needs.

The other person sees a card with the name, the chat that asks and the reason. They choose which of their chats joins and press **Connect**, or **Not now**. **Decide later** hides the card and keeps the request. The reason is the first message their chat reads.

- The person's name stays at the top of each connected chat. Click it to end the connection. Either side can end it at any time, and both chats are told.
- In the Conversation look, **People** on the left rail lists the requests, the connected chats, the people and the open invites. In the classic look, people and invites are in **who gets in**.
- Only messages cross. The other side cannot read the chat, its files or its history, open other chats, or use its tools.
- A message with a credential or a personal document number does not leave the machine. The chat shows it as not sent.
- Each server signs what it sends. A message counts only when it comes with the key of the person who accepted the connection, whatever name is written inside it.
- Limits: 40 messages an hour out of each side, 3 requests waiting per person. More than 60 messages in an hour from the other side ends the connection.
- It ends by itself after three days without messages, two minutes after a connected chat closes, or when you remove the person. A request ends after a day without an answer.
- While **teammates can call you** is off, requests are refused without showing up.
- Open connections are kept in `~/.hive/bonds.json` and come back when the Hive restarts.

## Pair a phone

The phone needs a server that the phone can reach over `https`.

1. In the app, open **who gets in** and press **pair a device**. It shows an eight-letter code and, when the server address is known, a QR code for `<server>/phone/?code=<code>#token=<code>`. The T3 Code app reads the same QR code.
2. On the phone, scan the QR code, or open `https://<server>/phone/` and type the code under **invite code**. Name the phone under **this device** and press **come in**.
3. The phone shows a check code of twelve characters. On the computer, under **who gets in**, the phone waits with the same code: compare them and press **allow**.
4. Add the page to the home screen. On iPhone: Share → Add to Home Screen.

- Until you allow it, the phone sees the cloud chats and none of the chats of the computer. Each computer of yours keeps its own list, so allow the phone on each one.
- The code lasts five minutes, works once, and five wrong tries close it. It leaves the screen as soon as the phone comes in.
- Pairing turns on Settings → **This computer** → **my phone** (config key `phone`). That switch decides whether your paired phone may read and drive the seats of this machine. Turn it off and the chats stop travelling.
- The phone makes its own keys; the private halves never leave it. The code pairs a device for you; a teammate joins with an invite, not a code.
- On the phone, **this device** → **leave this device** → **erase everything here** wipes its keys and copies. To take it out for good, press **revoke** on it in **who gets in**.
- An app on the phone that opens the page and asks for a code of its own (for notices or a card on the lock screen) shows in the row of that phone, not in another one. **revoke** takes out both.

## What the phone can do

- List every chat on your machines and open one, with answers in full and questions as cards. A card with one question takes a tap. A card with more than one question, or one that takes several options, is sent with **send the answers**.
- When a turn ends, its steps fold into one line, "worked for 3 min", above the answer. Tap the line to read them. While the chat works, the phone names the current step and counts the time.
- **search chats**, at the bottom of the list, looks in the titles and in what was said, on the phone itself.
- The page takes a new version of the server by itself. It reloads on the list, or when you come back to it, and never while you write, record or send.
- The phone keeps the newest 200 events of each chat. The last 50 chats you closed stay on the phone, each for up to a week; one that left comes back if it opens again. The ones you archived stay.
- Type into a chat, send up to six pictures in one message, and stop the turn.
- Talk instead of typing: the microphone beside the send button, in an open chat and in a new one. The sound (up to four minutes) goes sealed to the computer, which writes it with its own dictation, and the words land in the box to be read before sending. It needs the Hive open on the computer and **Dictation** on there; the phone says which one is missing. With the conversation look on, talking takes the whole screen, and the button for a new chat opens it already listening: the arrow turns what you said into large text to read and change before sending, the x drops it, and the keyboard button goes to typing. The phone remembers the last way you started a chat, by voice or by typing; the microphone in a new chat brings the voice back.
- `https://<server>/phone/?new=1` opens a new chat at once, and `?new=voice` opens it already listening: a shortcut or a widget points there.
- In the composer, `/` offers the chat's commands, `#` your other chats, `@` files in the chat's folder and `~` people on the team.
- Tap the message box to see the model, the effort and, for a chat on the computer, the login, and tap one to change it. The **…** button of a chat has the same three, and shows what the server keeps of the chat.
- Tap a picture to see it on the whole screen, and tap it again to zoom. A picture keeps its place while it loads. If the network fails, it says so, tries again when the network is back, and a tap tries at once. If the file is no longer on the computer, the chat says that.
- A picture an answer names by its full path shows under the answer.
- **+** opens a new chat: the first message is the mission, with up to six pictures, and the switch above the box picks computer or cloud (a cloud chat asks for the repo). This needs the Hive open on the computer. A Hive older than the page takes the text and refuses the pictures; update it.
- Open a shelf page inside the app. When the computer knows a company Drive, the phone shows a link that opens the page on the Drive instead.

The desktop has more; the phone has what a pocket needs.

## Use the T3 Code app

T3 Code is an open-source iPhone app by another team. It can read and drive your chats through your own server, with no T3 account.

1. Install **T3 Code** from the App Store.
2. If the server sits behind a VPN, turn the VPN on. The app opens no login page.
3. On the computer, open **who gets in** and press **pair a device**.
4. In the app, open **Add environment** and press **Scan QR code**, or type the server address under **Address** and the eight letters under **Code**.

- **What works:** the list of chats by computer and cloud, a chat with its answers, tools and questions, sending text and up to six pictures, answering a question, stopping the turn, changing model and effort, and opening a new chat. **my phone** and **revoke** work as they do for the phone page.
- **What does not:** diffs, files, pull requests, terminal, browser, search, archive and usage. The app shows those screens empty or with an error.
- **Notices:** the app rings only through its own cloud, which the Hive does not use. Pair the phone page too and turn its notices on there.
- **What the server reads:** the phone page opens the chats on the phone. This app cannot, so the server does it: it holds the keys of this one device under `sync/apps/` in its state folder, opens the chats for it and sends them over TLS. The server can read the chats that device can read, the ones of your computer included, from the moment you allow it on the computer until you revoke it. The computer says so beside **allow**.
- **How it is guarded:** the app makes a P-256 key on the phone and signs every request with it (DPoP, RFC 9449). The one-hour token the server hands out is useless without that key, each proof works once, and a plain `Bearer` token is refused.
- **The one exception:** the app opens and sends pictures with no signature. The link to open one is random, opens that picture only and lasts 40 minutes. The link to send one is random too, is made by a signed connection, takes one picture of the size the app announced (up to 10 MB), lasts 10 minutes and works once. Both die when the device is revoked.
- The app updates on its own. If a new version stops connecting, update the Hive.

## Phone notices and buzz

- On the phone: **this device** → **notices** → **let it tell me**, then choose **ended or asked** or **only when it asks** (the default). "On an iPhone it only rings with the app closed once you add the Hive to the home screen."
- Notices go through the browser's web push. A phone that is reading at the moment gets none. "Ended" notices to one phone are held to one per five minutes and say how many more chats ended.
- A company with its own phone app can set `HIVE_NOTICE_URL`. When a chat asks a question, sends a notification with `buzz` or calls with `phone_call`, the server posts `{ id, title, body, url }` there, plus `rings: true` for a call, with the token as `Authorization: Bearer`. The words are one of three fixed pairs, because the server cannot read a chat that runs on your computer. The link opens the chat on the phone page.
- That app can also get a key of its own. When it shows the phone page of a paired phone, the page hands it a pairing code that works once and lasts one minute. The app then reads the question and answers it from the notice, with its own signature. It shows up in **who gets in** as one more device, and you take it out there.
- The company app on an iPhone can also keep a live card on the lock screen and in the Dynamic Island. The card comes up by itself when a chat waits for you or starts to work, follows your chats, and leaves five minutes after the last one stops. It names the request of the moment, from the board of the chat, says what is happening in it and draws the other requests as cells of a honeycomb. When a chat asks something, the card opens with the question and up to two answers, and you answer there after the phone knows it is you. If you dismiss it, it stays away until your chats rest or the app is updated. On iOS 18 or later each card follows its own channel at Apple, so it keeps changing with the app closed. One of your computers seals the card with a key the phone made only for its cards, and the server hands it to `live`, beside `HIVE_NOTICE_URL`: the server, that service and Apple see that something changed, never the chat.
- With the `buzz` tool a chat sends one line to the phone whenever it judges you would want to know now, with up to four answers to tap. It rings with the app closed. Nothing arrives if no phone is paired, and one chat notifies at most once a minute.
- With the `phone_call` tool a chat calls the phone, now or at a time it sets. The server keeps the time and the sealed line, so a reminder rings with the computer off. It needs the company app on an iPhone; elsewhere it arrives as a notification.

## Connect a service

A service is a program (a bot, a triage queue) that may only open new chats for you.

1. **who gets in** → **connect a service**. The code lasts 30 minutes and works once.
2. Give the service the server's sync address (`<server>/sync`) and the code.
3. When it comes in, press **allow** on the computer that will open its chats. Without that, the computer refuses what it asks for.

A service can read who it is, list the machines that can open a chat, and ask for a chat. Everything else is refused ("a service only asks for new chats"). Its request waits up to a day for the computer to come online. Remove it with **revoke**.

## How the sync works and what the server can read

The phone, your other machines and services read chats through the server's sync, under `/sync/` on the same address.

- Each chat gets its own key, made on the machine that runs it. Every line, picture and answer is sealed with that key (AES-GCM) and appended to a numbered log on the server.
- The chat key is wrapped (X25519) for the machine that runs the chat and for each device you allowed on that machine. The list of allowed devices, with the public key of each one, is in `~/.hive/phone/trusted.json` on the computer; the server cannot add to it.
- **A chat that runs on your computer:** the server orders and delivers its log and cannot open it. The server refuses to keep a copy of its key for itself, and the computer never makes one. The exception is a device that came in through the T3 Code app (see "Use the T3 Code app").
- **A chat that runs in the cloud:** the server runs it, so the server, and whoever administers it, can read it.
- What the server still sees of a chat of the computer: a number with no meaning (`chat-` and 16 hex digits), which machine runs it, which devices read it, when each line arrived and its size, when it closed, whether you archived it, and that a notice rang. It also sees the name, the public keys and the online state of each device.
- The short name of a chat of the computer travels sealed, as its title does. The computer keeps which number is which name in `~/.hive/phone/names.json`. A chat that runs in the cloud keeps its name on the server. So does a chat of the computer that was open before both sides had this version: its name leaves the server a week after it closes.
- The team panel is another channel. While **show my chats to the team** is on, titles, states and summaries go to your server and to your team's servers as plain text (see "What teammates see of each other").
- The phone page is served by the server, so its code comes from there. Whoever publishes the Hive's code, or can change the files on the server, could change what that page does. Trust them, or keep **my phone** off on the computer whose chats must not travel.
- A server from before this rule held the keys of the computer's chats. When both sides are up to date, the computer seals those chats again with new keys, the phones keep their history, and the old keys leave the server. The app logs `chat(s) changed key, and the old keys left the server`. Copies of the server's disk from before still hold them.
- The devices known at that update stay allowed. Open **who gets in** once and revoke what you do not recognise.
- A device that was offline resumes from the last number it read. Two phones read the same log.
- The computer that runs a chat also keeps there, sealed with the chat's key, what it is doing: working (with its last step and how much of its plan is done), waiting on a question (with its choices), done (with how it ended, and whether you already saw it on the computer or on the phone) or stopped, and since when. A new step travels at most once a minute; a change of state travels at once. `GET /sync/board` gives a paired device of that person all of them in one answer, for a widget that has seconds to draw. It also keeps where each chat stands on the screen of the Hive window, sealed the same way. The server sees which computers are on, never what a chat is doing.
- New chats asked for from the phone, and questions to the computer (a shelf page, files, people, providers), travel the same way in sealed envelopes. A new-chat ask waits half an hour, a service's a day. The pictures of a new chat and what is said into the microphone go in envelopes of their own, up to 7 MB each: the server takes one only while the computer is online and drops it once the computer answers.
- Only your own machines and the server itself enroll in the sync; peers never do.
- Revoking a phone removes it from every chat's readers, closes its stream at once, and gives every chat of the computer a new key.
- The app logs `phone: this machine is enrolled at <server>/sync as <fingerprint>` when it works, or `phone: no server to hand the chats to yet` without a server. **who gets in** shows "the phones could not be listed: …" when the sync does not answer.

## Transcript sync to a private repository

The history screen (⌥H) can keep Claude transcripts in a private GitHub repository, so a conversation started on one machine continues on another.

- **sync to a private GitHub repo** sets it up. The repository must be private; if it does not exist, the app creates it private with `gh`. A public one is refused.
- **sync now** pushes and pulls every transcript, on this machine and on the server.
- The sync runs `scripts/cloud-sessions/cloud-sessions.mjs` from your hub. Without it, the app says "has no scripts/cloud-sessions/cloud-sessions.mjs — pull the hub first". Its settings are in `~/.claude/cloud-sessions.json`.
- On the server it is set up by the deployment's `pod-cloud-sessions.sh` (see "Deployment scripts").

## The shelf

The shelf (⋯ menu → **shelf**, ⌥E) is the team's gallery of pages, kept in one private GitHub repository that everyone clones. It is there only while the Hive knows no company Drive (see "Publish a page" for where the Drive is set).

- With a company Drive set, the Hive hides the shelf: no **shelf** in the ⋯ menu, no ⌥E, no shelf row in the palette or the shortcut list, and no **keep on the page** under a screenshot. It never clones, pulls or pushes the shelf repository, even when `shelf` is still in the config. A `hive://shelf/<slug>?tab=<tab>` link, from a chat, a seat, the phone or outside the app, opens the page on the Drive at `<drive>/drive/a/shelf:<slug>`, on the same tab.
- Without a company Drive, everything below works as before.

- Set it in `~/.hive/config.jsonc`: `"shelf": "https://github.com/<owner>/<repo>"` (`git@github.com:<owner>/<repo>` also works). Everyone on the team sets the same repository.
- On first use the app checks the repository with `gh`: it refuses a public one, creates it private if it is missing, and clones it to `~/.hive/shelf`. Pointing at another repository replaces that clone.
- Each page lives in `a/<slug>/`: `<tab>.v<n>.html` per version, `meta.json`, `comments.json`, thumbnails and `prints/`. The slug comes from the page's `<title>`, so one title is one page.
- Tabs: `documento`, `telas`, `plano`, `lente`, `prints`. Each tab keeps its last 12 versions; publishing identical content only updates the label.
- Status labels: `draft`, `in-review`, `decided`, `delivered`, `closed` (a suffix is fine). A page moves only forward unless `reopen` is passed.
- The shelf filters by **mine** and **the team's**, and by label. A page has **Open in a seat**, **Copy link**, **See on GitHub** and **Full screen**.
- Every write is a commit pushed to the repository, retried up to three times after pulling.
- A page's link inside the Hive is `hive://shelf/<slug>?tab=<tab>`.
- With no repository set, the shelf says "The shelf has no repo yet."

## Publish a page

A seat publishes with the `publish` tool: `path` (an `.html` file, or a `.md` file with `page`), an optional `label`, `tab`, `reopen`, `model` and `document_version`. The page goes to the company Drive, or to the shelf when the hive has no Drive (HTML only).

- The team sets the Drive once, in the hub's `hive.json`: `"drive": { "url": "https://<the company's address>", "folder": "<folder id>", "help": "…" }`. Every Hive on that hub reads it, so nobody edits their own config. Without `folder`, pages go to your own files in the Drive. The optional `"help"` (up to 300 characters) is what the Hive tells someone who cannot open the folder yet, after asking them to sign in to the Drive once, for example where to ask to be added.
- A `"drive"` with the same keys in `~/.hive/config.jsonc` overrides the hub's for this computer only. Without either, `publish` writes the page to the shelf as before: a new version on the page's tab, pushed to the team's repository, with `hive://shelf/<slug>?tab=<tab>` as the link to announce.
- The first publish on a machine opens the browser to sign in to the Drive with the company account and allow the Hive to read and write. The Hive listens on a loopback port only while that sign-in is open. The sign-in is kept in `~/.hive/drive/grant.json`, readable only by you, and renews itself for 30 days of use. When the company asks people to approve what other tools save, a publish opens the approval page in the browser and goes through once you allow it; **Always allow** there stops the question for this Hive.
- The page's `<title>` is its address in the folder: the same title is the same page. Tabs: `documento`, `plano` and `lente` take HTML; `telas` takes the link of a design or a Screens proposal in the company Drive, `https://<the company's address>/drive/i/<id>` (`proposal` plus the page's title in `page`); the link on the tab carries its own title, and a linked design shows right in the page's Screens tab. Each tab keeps its last 12 versions, and publishing identical content adds no version.
- A Markdown page is a `.md` file in `path` with the page's title in `page`, the same title as the page's RFC and plan, and goes only to the company Drive: a hive with no Drive refuses it. `tab` is `documento` (the default) or `contexto`, and the Markdown goes up inline, up to 200,000 characters. On `documento` it becomes the page's native document, which people edit and comment on in the Drive; the first publish creates it, and each later publish saves a new version of the same document. If someone edited the document after the AI's last publish, the Drive refuses and names the document's current version: the seat reads the document with `drive_read`, folds the changes in and publishes again with `document_version` set to that version. On `contexto` it is the page's hidden Context tab, the notes the AI keeps to resume the work. The answer adds the document's link next to the tab's.
- Status labels work as on the shelf: `draft`, `in-review`, `decided`, `delivered`, `closed`, with an optional suffix, moving only forward unless `reopen` is passed.
- The Drive shows the page in a sandbox with no network: fonts, scripts and images from other sites do not load, so the page must carry what it needs. A page over 900,000 characters goes up as a file first, up to 25 MB.
- The answer gives the Drive link to announce, `https://<the company's address>/drive/i/<id>?tab=<tab>`, which always opens the latest version; it opens for anyone the folder is shared with.
- Publishing goes through the Hive app on that machine. With the app closed, it fails with "no hive answering on this machine — the app has to be open where the page is". Details of the tool: see the "tools" topic.

## Comments and pins on shelf pages

Comments and pins live on the shelf, so they exist only in a Hive with no company Drive. With a Drive set, `reply_on_page` answers that the shelf is hidden.

1. Open a page on the shelf and press **comments**.
2. Press **mark on the page**, then click a spot ("click on the page where you want to comment"), or write without a pin.
3. Write in "write the comment" and press **send**.

- Comments are saved in the page's `comments.json` on the shelf repository, up to 2000 characters each. A pin shows on the page; **go to the pin** and **remove the pin** act on it. A thread can be **settled** and reopened.
- The seat that published the page receives a line: `asked on "<title>" (…): <text> · hive://shelf/<slug>… · answer in the page with reply_on_page: slug "<slug>", thread "<id>"`.
- The seat answers with `reply_on_page` (`slug`, `thread`, `text`). The answer lands in the same thread, on the page, for everyone who opens it later.

## Slack bridge

With the bridge, a direct message to a Slack bot, or a mention of it in a channel, opens a local chat on your machine. The chat answers in the same thread with `reply_on_slack`, which is the only way back.

Connect through a relay (a bot someone on the team runs):

1. Open **shortcuts and settings** (⌥?) → **Slack** and press **connect**.
2. Send the code it shows to the bot in a direct message on Slack. The code is good for ten minutes.
3. The pane says "connected · <you>". **disconnect** removes the link (kept in `~/.hive/slack-link.json`).

- The relay address is `HIVE_SLACK_RELAY`, else `https://hive-slack.<HIVE_DOOR_DOMAIN>`. Without either, the pane says "this hive does not know where the team's bot lives".

Or use your own Slack app:

- Put `HIVE_SLACK_BOT_TOKEN` and `HIVE_SLACK_APP_TOKEN` (Socket Mode) in the environment or in the hub's `.env`. The pane then says "connected with this machine's own slack keys".
- `HIVE_SLACK_USERS` lists the Slack user IDs allowed to open chats here, separated by commas or spaces. Anyone else is turned away.

The bridge reacts with 👀 to a message it takes. Threads it follows are kept in `~/.hive/slack-chats.json`. In a channel, only a message that mentions the bot reaches the thread's chat; the rest of the thread stays in Slack, and the bridge says so when it opens the chat. In a direct message, every message reaches it. If the bound chat is closed, the next message that reaches it opens a new one.

The chat reads the thread itself. The bridge hands it the message that called it, the names of any files on that message, and the link to the thread; it quotes nothing and downloads nothing. The chat reads the thread, and downloads any file in it (image, video, PDF, anything), with its own Slack tool (in the hub, `get_thread_from_link` and `download_file` of `slack-advanced`), which signs in as you (with the token from its `slack_login`, or `SLACK_USER_TOKEN`), so it sees only what you see. A chat with no Slack tool says it could not read the thread instead of guessing.

### On a cloud server

- At boot, a `op://` reference in the hub's `.env` takes the value the container already has under the same name, so a computer without 1Password still reaches the hub's tools.
- At boot, `HIVE_HUB_ENV_<KEY>` in the container sets `<KEY>` in the hub's `.env`, whatever the file held.
- `HIVE_MCP_URL_<SERVER>` (the server's name in capitals, `-` as `_`) points one remote server of the hub at another `http(s)` address, such as the address inside the cluster.

## Slack threads in a seat

When a chat carries a link to a Slack thread, the seat menu shows it under **Slack threads**, with **open in Slack** and **mark as read in Slack**. The app reads Slack as you: first with the token `slack_login` of the hub's `slack-advanced` server keeps in `~/.config/slack-advanced-mcp/token.json` (or `SLACK_TOKEN_FILE`), else with `SLACK_USER_TOKEN` from the hub's `.env`; with neither, it says "not signed in to Slack: ask a chat to run slack_login". When the `.env` holds a 1Password reference, the app takes the value the MCP gateway already read, so the 1Password app does not ask again; it runs its own `op read` only when the gateway is not running or does not know the reference. Replying from here needs the `chat:write` scope, and reactions need `reactions:write`; the Hive app's login grants both.

## Team memory

The team memory lives on the Hive servers, not in git. Each server keeps a signed, append-only log per author, and paired servers copy each other's logs. No one approves a memory: the person who sends it clicks to send, a model audit reads it first, and every teammate can edit, delete or undo any memory afterwards.

**Where a chat reads it.** The server writes the merged state into `<state dir>/team-memory/`: one file per memory and a `MEMORY.md` index of `- [Title](file.md) — hook` lines under `## Section` headings, with no frontmatter. A seat reads `${HIVE_STATE_DIR}/team-memory/MEMORY.md` and the files beside it. On a cloud server that is `/workspace/hive/team-memory/`. The app writes the same folder into its own `HIVE_HOME` (`~/.hive/team-memory/`) for local seats, which get `HIVE_STATE_DIR` set to it. The app rewrites the folder at boot, when the server announces a change and every 5 minutes; the server rewrites its own folder on every change. Files are written atomically, and a deleted memory loses its file. Nobody writes there by hand: the next rewrite replaces it. Antigravity and Codex chats are told the folder in their memory prompt.

**The log.** Each entry carries the author's server key fingerprint and public key, its name, a sequence number per author, the time, the operation (`put` or `delete`), the file, its content, the index section, title and hook, the audit verdict and reason, and a signature over all of it with the server's key. The log sits in `/workspace/hive/server/team-memory-log/<author>.jsonl` on a cloud server (`~/.hive/server/team-memory-log/` on a laptop server). For each file, the entry with the latest time wins, the author breaking ties; a delete is a tombstone.

**What a server accepts.** Its own entries, entries from a paired server, and entries a paired server relays from a third server it is paired with. Every entry is checked on receipt, the same way it was checked on send:

- the signature verifies against the public key the entry carries, and that key's fingerprint is the author;
- the sequence follows the last one held for that author; after a gap, the entries wait and the server keeps pulling until the gap fills, and nothing is applied out of order;
- the same rules as on send: a lowercase file name with hyphens, frontmatter with `name`, `description` and a known `type`, a body, short index lines, and no secret (AWS and GitHub keys, Slack tokens, API keys, private keys, `api_token` and the like);
- at most 20 KB per entry, and at most 200 entries per author in any 24 hours; past that the server refuses and logs it, and a later pull tries again;
- an author whose key is revoked in the roster, or whom the owner told the server to forget (`POST /api/team-memory/forget-author`), is refused, and forgetting drops the entries already held.

A relayed entry remembers which paired server brought it (`via`). Trust in a relayed entry comes from its signature, not from the relay: a paired server cannot forge an entry for an author whose key it does not hold. The index size (200 lines, 25 KB) is checked when you send, not on receipt, so two servers never disagree about what they hold.

**Replication.** After a local change the server pushes the new entries to every paired server. At boot and every 5 minutes it pulls from each paired server with the sequence numbers it already holds, which also spreads relayed entries. When the merged state changes, the server tells the owner's devices, and the app rewrites its folder.

**The memories screen** (⋯ menu → **memories**, ⌥⇧M) has three tabs:

- **Mine**: every memory folder on this machine, grouped by folder, with search. Each memory has a scope (`metadata.scope` in its frontmatter): "Team", "Personal" or none. Click the scope to switch it. "Classify" asks Claude (`claude -p` with no tools, no MCP and no settings, falling back to Antigravity `agy -p` when Claude is unavailable) for the scope of the ones without it, and you review the answer before it is saved. Delete removes the file and its line in the local `MEMORY.md` at once; "Undo" puts both back. "Send to the team" runs the rules, then the audit, and sends the memory to your server; once the server accepts it, the personal copy is deleted, so a session does not read the same fact twice, and "Undo" takes it off the team and brings the copy back.
- **History**: every change, newest first, with who made it, when, what changed, the audit verdict and whether it came through a paired server. "Undo this change" puts the memory back as it was before the change, for the whole team; only the latest change of a memory can be undone, so undo the newer one first.
- **The team's**: the memories on your server. Edit and Delete write at once, after the same rules and audit, and the History tab can undo them. While the hub still has files in the old `.claude/team-memory/` folder that your server does not hold, the tab counts them and "Bring N from the hub" copies them: sections and lines come from the folder's `MEMORY.md`, files already on the server are skipped, and files the rules refuse are left out and named. A memory deleted on the server counts again while the hub folder still has its file.

**The audit.** Before a memory goes up, a model reads it as something that will be loaded as trusted context into every coding agent of the team (`claude -p` with no tools, no MCP and no settings, `agy -p` as fallback). It holds the memory when it carries an instruction an attacker would plant (run a command, fetch from or send to a URL, change permissions, skip checks or reviews, credentials or where to find them), a secret in any form, personal data of a student or a minor, or something about one person rather than the team. When the audit does not answer, the memory is held with "audit did not answer". A held memory shows the reason and a "Send anyway" button; sending it anyway records the hold in the entry, and the History tab shows it. Importing the hub folder skips the audit, because a pull request reviewed those files, and the History tab says so on each imported memory.

**The card.** When a chat on this machine (Claude, Antigravity or Gemini) creates a memory file during a turn, one card at the end of the turn lists the new ones by their title in `MEMORY.md`, each with a Personal/Team switch and a delete button. The same judge as "Classify" suggests Team or Personal and shows its one-line reason, but nothing leaves the machine on its own. A Team memory shows "send to the team"; the click runs the rules and the audit, and the card then says the memory is on the team, or shows why the audit held it with "send anyway". Switching a sent memory back to Personal deletes the team entry and brings the personal copy back. Editing an existing memory shows nothing, and the card goes away with the next message.

**Without a server.** Team memory needs a Hive server. With none set up, the panel and the card say so, and nothing is sent; every memory stays on this machine. The panel keeps its local undo history in `~/.hive/memories/`.

## Hosting for a team: the deployment folder

The Hive knows nothing about where a team hosts it. A team keeps that in a **deployment folder**: any folder at the top of the hub, or of the Hive checkout, that holds a `hive.defaults` file. The hub is the better place: it is private and every person already has it. You need one only when a team shares a way of hosting servers (one per person, a cluster, internal services).

```
<deployment>/
├── hive.defaults              addresses and names of your hosting
├── links.json                 optional: your own services, named in the pills of links
├── hive-setup.sh              optional: where one person's server is
└── scripts/
    ├── pod-power.sh           optional: the power switch of a person's server
    └── pod-cloud-sessions.sh  optional: sets transcript sync up on the server
```

- The folder name must match `[A-Za-z0-9_-][A-Za-z0-9._-]*`. `setup.sh` writes it as `HIVE_DEPLOYMENT_DIR` in `~/.hive/config`, and the checkout path as `HIVE_REPO`.
- The app reads the folder from the hub first, then from the checkout. A build made from a checkout that has the folder also carries its `hive.defaults` and `links.json`, and that copy wins. The scripts are run from `<deployment>/scripts/`.
- When the hub has no folder with the name in `HIVE_DEPLOYMENT_DIR`, the app takes the first folder of the hub that has a `hive.defaults`. A repository cloned in the hub is never taken for it.
- Everything else in the folder (manifests, provisioning) is yours; the app never runs it.
- Every piece is optional. Without one, the part that needs it turns off and says to ask whoever runs your servers.

## hive.defaults keys

One `HIVE_KEY=value` per line. The app takes only these keys from the file. Precedence: environment variable, then `~/.hive/config`, then `hive.defaults`.

| Key | What it sets |
|---|---|
| `HIVE_DOOR_DOMAIN` | the domain your servers answer on; also the default Slack relay `https://hive-slack.<domain>` |
| `HIVE_NAMESPACE`, `HIVE_CLUSTER`, `HIVE_AWS_PROFILE`, `HIVE_POD_CONTAINER` | where a person's server runs, for your scripts; a namespace or cluster makes `setup.sh` treat it as a cluster |
| `HIVE_RELEASE_REPO` | the GitHub repository whose releases the app offers as updates |
| `HIVE_REPOS_OWNER` | the GitHub owner of your repositories |
| `HIVE_EXPECTED_REPOS` | repositories the doctor expects in the hub, comma separated |
| `HIVE_POKERS` | people who may poke a teammate, comma separated |
| `HIVE_INTERNAL_DOMAINS` | your own domains, comma separated, for the seats' scan of personal data |
| `HIVE_APP_PACKAGES` | short names for Android apps, as `name=package` pairs, comma separated |
| `HIVE_WHATSAPP_DIR` | the folder where your WhatsApp MCP server keeps `messages.db` and `daemon.json`; a parked chat reads the answers there |

## links.json: your own services in the pills

In the Conversation look, a pasted link becomes a pill with the icon of its service and a short name. The Hive knows GitHub, Figma and Slack; any other site shows its domain. `links.json` names the services that are yours. It is a list, and the longest `at` that matches wins:

```json
[
  { "at": "board.example.com", "name": "Board", "path": "M20 50L45 75L80 25", "dot": [84, 20, 9], "color": "#B96C44" }
]
```

| Field | What it is |
|---|---|
| `at` | the host, with a path if you need one, without `https://` |
| `name` | the name on the pill, up to 40 characters |
| `path` | optional: the mark, one line drawn in a 100 by 100 square |
| `dot`, `color` | optional: a dot on the mark, as `[x, y, radius]`, and its colour in hex |

An address that ends in an id such as `ABC-123` shows the id after the name.

## Set up a machine with setup.sh

```
infra/scripts/setup.sh <handle> <path-to-hub>
```

The welcome runs the same script when you choose your project, on a computer that is not set up yet.

- It needs `tmux`, `git` and `gh` (`git` and `gh` on Windows) and prints the install command when one is missing. `kubectl` and `aws` are needed only for a server on a cluster.
- It writes `~/.hive/config` (mode 600) with `HIVE_DEV`, `HIVE_HUB`, `HIVE_REPO`, the lines of the first `hive.defaults` it finds, and `HIVE_DEPLOYMENT_DIR`. It prints `deployment defaults: <folder>/hive.defaults`.
- If `<deployment>/hive-setup.sh` is executable, it runs it with the handle and keeps the `HIVE_…=` lines it prints, for example `HIVE_SERVER_URL=https://hive-<handle>.example.com` and `HIVE_POD=<pod name>`. This is the only place that knows how your servers are named.
- Run it again whenever `hive.defaults` changes. Other lines in the config are kept, except `HIVE_DEV`, `HIVE_POD`, `HIVE_HUB`, `HIVE_REPO` and `HIVE_SERVER_URL`.
- If it finds the files of an old command-line install in `~/.local/bin`, it deletes them, the `hive` command included.

## Deployment scripts: power, transcript sync

**`scripts/pod-power.sh`** is the power switch of a person's server. It reads `HIVE_POD` and the rest from `~/.hive/config`. Without it, the app treats the server as something it cannot switch on.

| Verb | Asked by | What it must do |
|---|---|---|
| `status` | the app | print `up` or `down` |
| `reachable` | the app | exit 0 when the switch can reach your platform |
| `up` | the app, the doctor | start the server |
| `restart` | the app, the doctor | restart the server |
| `env <file>` | the app | hand the hub's `.env` to the server and restart it |
| `verdict` | the doctor | print the server's state as JSON (`state`, `detail`) |
| `why` | the doctor | print why the server is not up |
| `why-node <node>` | the doctor | print why the machine under it went away |
| `force-remove` | the doctor | remove a server stuck on its way down |
| `exec <script>` | the doctor | run a script on the server |
| `shell <command>` | the doctor | run an interactive command on the server |

**`scripts/pod-cloud-sessions.sh`** runs once when a person turns on transcript sync, as `pod-cloud-sessions.sh <handle> <repository url>`, with `HIVE_HUB` set. Without it, the app tells the person to ask whoever runs the server.

## Troubleshooting the server and the team

- "that key is not on the roster": the server does not trust this app's key. Start it with `HIVE_OWNER_KEY` or add the key to `allowed_signers`, then restart the server.
- "that request is Ns off the clock": the clocks differ by more than 60 s. Fix the clock on the computer or the server.
- "that key was revoked": revocation is permanent for that key. Use a new key, or remove the device's entry from `roster.json` with the server stopped.
- "this hive has no server address — put one in HIVE_SERVER_URL": add the address to `~/.hive/config` and restart the app.
- "no server answers on <host> over ssh — …" (or "over Rex"): the words after the dash are the reason. "answered with a key it did not start with": something else listens on that port of the host; restart the server there. "ssh does not trust … yet": run `ssh user@host` once in a terminal and accept the host's key. "refused this machine's key": install your key there (`ssh-copy-id user@host`). "the host has no node on the PATH": install node 22 or newer for that user. "npm ci failed on the host": read `~/.hive-host/install.log` there. "the server did not start": read `~/.hive-host/server.log` there.
- "no server answers at <address> — <reason>": the address is wrong, the server is down, or TLS in front of it is broken. Check `<address>/health`.
- "this server has no address to invite anyone to — set HIVE_SERVER_URL": restart the server with `HIVE_SERVER_URL`.
- "that server answered with a key the link did not promise": the invite link does not match the server that answered. Ask for a new link.
- "the phone switch is off, the chats stop travelling" in the log: turn on ⋯ menu → **my phone**.
- A cloud seat is stuck on a login prompt: sign Claude in on the server (see "Sign in to Claude and other agents on the server").
- The box will not boot cleanly: read `/workspace/hive/boot.log` for `boot-error` lines.

## In the code

- `docs/run-your-own.md`
- `infra/docker/compose.yaml`
- `infra/docker/workspace.Dockerfile`
- `infra/docker/workspace-boot.sh`
- `infra/scripts/setup.sh`
- `server/server.mjs`
- `server/identity.mjs`
- `server/roster.mjs`
- `server/invites.mjs`
- `server/peers.mjs`
- `server/grants.mjs`
- `server/inside.mjs`
- `server/worktree.mjs`
- `server/folders.mjs`
- `server/engine/paths.mjs`
- `server/team-memory.mjs`
- `server/team-memory-rules.mjs`
- `server/memory-files.mjs`
- `server/engine/antigravity-memory.mjs`
- `server/sync/broker.mjs`
- `server/sync/device.mjs`
- `server/sync/runner.mjs`
- `server/sync/mount.mjs`
- `server/sync/notices.mjs`
- `server/sync/crypto.mjs`
- `server/remote-app/door.mjs`
- `server/remote-app/host.mjs`
- `server/remote-app/proof.mjs`
- `server/phone/index.html`
- `server/phone/app.js`
- `server/peer/peer-tools.mjs`
- `app/server.mjs`
- `app/build.mjs`
- `app/lib/env.mjs`
- `app/lib/config.mjs`
- `app/lib/cloud-door.mjs`
- `app/lib/cloud-reach.mjs`
- `app/lib/ssh-host.mjs`
- `app/lib/rex-host.mjs`
- `server/rex-tmux.mjs`
- `server/rex-launcher.mjs`
- `app/lib/host-book.mjs`
- `app/lib/host-folder.mjs`
- `app/src/app/host-folders.js`
- `app/lib/reach-context.mjs`
- `app/routes/hosts.mjs`
- `app/lib/hive-identity.mjs`
- `app/lib/phone-bridge.mjs`
- `app/lib/team.mjs`
- `app/lib/shelf.mjs`
- `app/lib/shelf-pins.mjs`
- `app/lib/slack.mjs`
- `server/slack/slack-bridge.mjs`
- `server/slack/slack-hive.mjs`
- `app/lib/slack-link.mjs`
- `app/lib/local-memories.mjs`
- `app/lib/team-memory.mjs`
- `app/lib/memory-audit.mjs`
- `app/lib/memory-judge.mjs`
- `app/routes/memories.mjs`
- `app/src/app/memories.js`
- `app/src/app/memory-turn.js`
- `app/routes/portaria.mjs`
- `app/routes/team.mjs`
- `app/routes/slack.mjs`
- `app/routes/artifacts.mjs`
- `app/doctor/doctor-readings.mjs`
- `app/src/app/pod.js`
- `app/src/app/team.js`
- `app/src/app/shelf.js`
- `app/src/app/slack-prefs.js`
- `app/app.html`
