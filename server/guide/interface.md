# Interface and settings

Where things are on the Hive screen, every default key and how to rebind it, dictation, and every setting in the config file.

## The look

The Hive has one look, the default look (`"experience": "raycast"`). It has the Settings window with a search field, seat notice cards, rail search with `/`, and the "Raycast" palette as the default theme. The retired values `current` and `experimental` read as `raycast`.

`look` picks how a chat is drawn. `classic` is the default, `dimension` gives the wall depth, and `cell` ("Conversation") turns the Hive into a conversation:

- The side rail holds chats, pull requests, history, memories, usage and settings. Side chats sit under the chat that opened them. With a server connected, one more item says if the server answers.
- A chat shows what was said, the decision that waits for you and the plan. The steps are folded; "Work", beside the chat, lists them. The terminal, the browser, the device and the pull request open in the same side panel.
- In a wide window, memories, history and pull requests show the page and what goes with it side by side: the memories tied to this one and the chat that wrote it, what a chat made and what was asked in it, the changed files of a pull request. In a narrow window the second part is a tab of the page.
- An opened chat takes the keyboard: type and the text goes to its composer. A click on the composer wakes a chat that sleeps.
- Queued messages move with the grip, or with ↑ and ↓ while the grip has the focus.
- Notices show in the place they are about: a chat's own notice sits above its composer.
- Tasks, routines and the workspace are not in this look: no menu, no palette row and no key opens them. What they hold stays saved, and routines keep running. To see them, go back to the classic look.
- Chats get one more instruction: write to the person as to a client, with the outcome first and without a story of the steps. A chat that was already open hears it with your next message.
- What reaches you is what the chat decides to send. In a Claude chat, the text it writes while it works is its own notes and stays in "Work"; a message is what it sends with the `say` tool. The model that works in the chat makes that choice: no second model reads or filters it. When you write and the chat is about to stop without an answer, the Hive asks it to send one, and if it still does not, its last note arrives as the message.
- The phone page wears the same look when this machine's Hive has it on.
- A message can change after it is sent. A Claude chat gives each message a number, and it can rewrite any of them where it stands or take it back. The message then says "edited" beside the time, and a click shows what it said before. The other agents have no `say` tool: there, a short line written between steps gives its place to the next text of the turn, and a chat can rewrite its last message (its text starts with `[edit]`) or take it back (`[delete]` alone) while you have not written since.
- Quote: select words of a message and press "Quote", or right-click a message and pick "Reply". The same menu copies the message, and forks the chat from an answer. On your own message it copies, copies the prompt link, and edits. In the classic looks these are the buttons that show beside the message. The quote sits in the message field and goes with what you send.
- Links, in the Conversation look: a link you paste becomes a pill with the icon of its service and a short name, in the field, in the queue and in the sent message. The chat still receives the whole address, and copy gives it back. A click opens it, the pointer shows a card with the title and the address, one Backspace removes it, and undo brings the raw address back. With the caret beside a pill, ⌥↓ (Alt+↓ outside macOS) opens it. Links inside code, and in a shell line that starts with `!`, stay as text. A team names its own services in `links.json`: see team-and-cloud.
- Links in what a chat writes, in the Conversation look: a bare address becomes the same pill. A page of the company Drive that a chat of this Hive published goes by its title. Publishing a page leaves no card in the conversation: it is a step in "Work", and the page shows where the message links it.
- Files, in the Conversation look: a video, picture, sound, PDF or any file you attach shows as a card in the field, in the queue and in the sent message. A video shows a frame and how long it is; a PDF and an Office file show their first page (on macOS); the rest show name, kind and size. A click opens the file beside the chat: a video plays there, and a picture opens large (click it for its actual size). When a message has more than one file, the arrows of the panel, or ← and →, go to the next. In an answer, a path or a link is a name to click. A picture, video, sound or PDF shows inside the message when the agent writes it as `![what it is](/full/path)`: a video and a sound play there, and a click on a picture or on the first page of a PDF opens it beside the chat. In a chat that runs on a server, a video or a sound opens beside the chat to play. A file that is gone, or that cannot be drawn, stays as the link. A click on the name of a file in an answer opens it beside the chat when there is something to see: video, sound, picture, PDF, Office file, page, Markdown, table or ZIP. Code, and a name with a line number, open in the editor. ⌘+click (Ctrl+click outside macOS) opens any of them in the editor of the machine. A video or a sound of any size plays from this machine without being loaded whole. Before a new chat exists, a click opens the file over the page.

`experienceOff` turns off single behaviors: `resizeInfo` (the drag handles of an open chat). It has no UI. The retired names `imageZoom` and `titleClick` are ignored.

## The screen at a glance

- **Top bar**: your face (click it to change it), the leader/hold indicator, the block chips, "waiting on you" (seats that need you; click goes to one), tasks, "plane", pull requests, the environment warning, "update ready", the plan, memory and disk icons (plain at ease, yellow or red when one runs short), the search button (opens the palette), a clock and `⋯` ("everything else").
- **The `⋯` menu**: "shelf" (hidden when the Hive knows a company Drive), "memories", "tasks", "history", "usage", "routines", "who gets in", "workspace", "new terminal", "new terminal on the server", "providers and accounts", "themes" and "shortcuts and settings".
- **The status strip**: one environment line under the top bar. Toggle it with the `alerts` key or the palette row "hide the environment line".
- **The strip**: the block number, the block label ("what this block is about", click to rewrite), the seats, "plane", and the full-screen button. In the default look the strip sits inside the top bar.
- **The canvas**: the seats of the block you are on.
- **The footer**: the plan-limits chip (see the "providers" topic).
- **Settings**: open it with ⌘, (macOS) or Ctrl+, (Linux/Windows), or `⋯`, "shortcuts and settings". Its panes are "Keyboard", "Appearance", "Performance", "Dictation", "Your character", "Notices", "The screen", "The conversation", "This computer" and "Slack". A row that does nothing in the look you use is not there. In the default look, type in "Search a setting — theme, font, shortcut, sound…" to filter the panes, and ⌘K / Ctrl+K lists the pane's actions.

The app menu has "View" (zoom, reload, dev tools, full screen) and "Hive": "Bring to front", "Open in the browser", "Config file" (opens the config file), "Data folder", and "Quit" on Linux and Windows.

## The rail

The rail on the left lists every session. In the default look it groups seats by block, shows the key that jumps to each block and what each seat is doing, has a local/cloud filter at the top, and `/` searches it (↑ ↓ move, Enter opens, Esc closes the search). The team sits below your seats (see the "team-and-cloud" topic).

The rail button collapses and expands it ("collapse the sidebar" / "expand the sidebar"). The app window remembers this.

In the Conversation look, resting the mouse on a chat shows a peek of it: how it stands, the last thing the person wrote and the last thing the chat answered, or, when it is parked, who it waits for or until when, and what it will do. It opens nothing and marks nothing as read. A click, a key or scrolling puts it away.

## Blocks and seats

The screen works in blocks. A block holds 2 to 6 seats; the default is 4. A new chat takes a free seat in the block you are on; when the block is full, the next chat opens a new block. The Hive never moves a chat out of its block, except that a block that fits whole into the one before it joins it. A block you arranged by hand is never touched. In the Conversation look an empty block is a new chat, ready to write in; when you go to another chat without writing there, it leaves by itself.

In the Mac app, a new chat can start from any other app. The `quickChat` key (⌃⇧Space) opens a field over whatever is on the screen. Write, paste or drop pictures and files, and press Enter: the Hive comes to the front with the chat. ⌥⌘Enter starts the chat in the background and leaves you where you are. ⇧Enter makes a new line. Esc, a click outside or the same key puts the field away and gives the keyboard back to the app you were in; the text stays for the next time. It uses the agent and the model of your last new chat. The Hive must be running, but no window has to be open. If another app or macOS already uses the key, the row of the shortcut in Settings, Keyboard says so; some apps do not tell the system, so while you pick a key, a combination that never arrives is one that another app holds.

- To change the block size, open Settings, "The screen", and set "chats in a block" (`blockSize`).
- To see every block at once, open the floors with the `arrange` key. In the floors: ← → move between seats, Space picks a seat up and drops it, Enter goes to it, Esc closes.
- Drag a seat by its title onto another seat to swap them.
- Drag a chat in the rail onto the name of another block in the rail to move it there. When that block is full, a list of its chats opens: drop on the chat that should leave and the two trade places; dropping on the name trades with its last chat. Dropping it on another chat or on a composer still hands it over as context.
- Hold the modifier of the seat or block keys for one second to see their numbers on screen (only when there are two or more).

## Layouts, focus mode and full screen

To change how the chats of a block sit, open Settings, "The screen", "how the chats are laid out" (`layout`):

- "Grid" (`grid`, default).
- "Side by side" (`row`): the whole block in one row.
- "Strip" (`strip`): every chat in one strip that scrolls sideways.

On a narrow window, grid and row both settle into one column. The status of a chat starts folded; the minus on the card brings it back.

**Focus mode** keeps the chat in focus in the middle and the rest of the block beside it. Turn it on with the palette row "focus mode" (it then reads "leave focus mode") or the `focusMode` key, which has no default. The app window remembers it.

**Open a chat full screen** with the `fullscreen` key (⌘Enter on macOS, Ctrl+Enter on Linux/Windows); Esc leaves. Inside a message box the same keys stop the turn and send instead, so press it with the box out of focus. The full-screen button in the strip ("full screen — the chat alone on the screen") takes the whole monitor; Esc or "leave" exits.

**Resize an open chat**: drag the thin handle between its info side and the conversation (also the thread and info height handles). Double-click restores the default. With the handle focused, the arrows move it 10 px and Shift+arrows 40 px. The sizes go to `infoWidth`, `threadWidth` and `infoHeight`.

**A chat in its own window**: the `detach` key (no default; leader chord `o`). Drag it out of that window to put it back in the grid.

## The plane

The plane puts every seat on one field that you arrange yourself. Toggle it with the `plane` key (⌥L on macOS, Ctrl+Shift+L on Linux/Windows; leader `y`) or the "plane" button.

- The bar at the bottom has −, +, "fit", "tidy", "+ area", "+ note" and "undo".
- ⌘ or Ctrl plus the wheel zooms; ⌘Z / Ctrl+Z undoes, with Shift it redoes.
- Backspace or Delete removes what is picked. In the default look, Esc leaves the plane.
- Positions, areas and notes are kept by the app window, not in the config file.

## The command palette

Open it with the `palette` key (⌘K on macOS, Ctrl+Shift+K on Linux/Windows; leader Space) or the search button. It searches sessions ("go to"), blocks, pull requests, archived chats and actions. The actions include new chat, terminals, dim, focus mode, every panel, notices, rename, reconnect, themes, update channel, language and the little you.

- ↑ ↓ move, Enter runs, Shift+Enter opens beside, Esc closes.
- The `openFile` key (⌘P / Ctrl+Shift+P) opens it in file mode, and `searchCode` (⌘⇧F / Ctrl+Shift+F) in code search. Tab switches between the two; Esc goes back.
- In the default look, pressing the palette key again opens the actions of the selected row.

## Find in chat and the minimap

**Find** searches the whole history of a native chat, not only what is on screen. Press the `find` key (⌘F on macOS, Ctrl+F on Linux/Windows) with the chat in focus. Enter goes to the next match, Shift+Enter to the previous one, Esc closes. It does not work in a terminal seat.

**The minimap** is a thin rail on the left edge of a native chat with two or more of your messages. Hover it to preview a message and its answer; click to jump. The arrows above and below go to the previous or next turn. With it focused, ↑ ↓ Home End move and Enter or Space jumps.

## Notices, chimes and the HUD

The Hive makes three sounds, and Settings, "Notices", has one row for each:

- "when a chat needs you": the chat stopped and waits for your answer. A sound and a switch (`sound`, off by default; key `sound`, ⌥V on macOS, Ctrl+M on Linux/Windows).
- "when a chat answers": the chat finished and you have not read it yet. A desktop notice plus a sound (`answered`, off by default; key `answered`, ⌥⇧V / Ctrl+Shift+V). Turning it on asks the system for notification permission.
- "when someone calls you": a teammate poked you, said hi or asked to type in one of your chats, or a new device wants to come in. Always on, always the "nudge" sound. "teammates can call you" (`knocks`) decides whether the team can reach you at all (see the "team-and-cloud" topic).

**A sound nobody explains** is almost always the third one, because it is on even when the other two are off. The screen says who it was: a poke shows "{who} poked you" for 20 seconds, or until you come back if you were away, and a desktop notice when the window is hidden. A device that waits to come in calls once a day, not at each start.

Each sound list has a play button. "how loud" (`volume`, 0 to 100, default 70, 0 is mute) sets the level. Desktop notices go out silent; the Hive plays its own sound.

The sounds are `chime` (needs-you default), `settle` (answered default), `coin`, `power-up`, `ladder`, `blip`, `bubble`, `marimba`, `doorbell`, `pulse` and `nudge`.

In the default look a seat that needs you also pins a card in the corner with "Answer" and "Later"; an answered card ("Open") goes after 14 seconds. The `calls` key (⌥P on macOS, Ctrl+P on Linux/Windows) opens the newest card or jumps to the next seat that needs you. A card also appears when a seat starts testing in the browser, with "see it beside", which opens the seat's browser cockpit.

**The HUD** is the short message at the bottom after an action, such as "Copied" or a change with "Undo". ⌘Z / Ctrl+Z runs its Undo, F6 focuses its button, Esc closes it when focused. Pointing at it keeps it on screen.

## Who owns the keyboard

By default the keyboard belongs to the Hive, so shortcuts work. To type in a seat, click inside it or press Enter (`type`) on the focused seat; the tile turns blue and the top bar says so. To take the keyboard back, click outside or press `release` (⌘Esc on macOS, Ctrl+. on Linux/Windows).

While you type in a seat, only these still work: `release`, `copy` with a selection, `talk`, `reopenChat`, the leader key, the palette, file and code search, and focus moves, scroll and full screen when bound with a modifier. A shortcut without Ctrl, Alt or ⌘ works only while the keyboard belongs to the Hive.

`"move": "type"` in `keys` hands the keyboard to the seat each time a focus key moves to it.

## Default shortcuts

On macOS ⌘ is Command, ⌥ Option, ⌃ Control. "Leader" is the key after the leader (see the next section); a dash means none.

| Action (`keys` name) | macOS | Linux / Windows | Leader |
| --- | --- | --- | --- |
| new chat (`new`) | ⌘N | Ctrl+N | n |
| new chat from any app (`quickChat`, only in the Mac app) | ⌃⇧Space | — | — |
| new terminal (`term`) | ⌘T | Ctrl+T | t |
| next that needs you (`calls`) | ⌥P | Ctrl+P | p |
| PR panel (`prs`) | ⌘G | Ctrl+G | g |
| Slack thread of the chat (`threads`) | ⌘S | Ctrl+S | s |
| providers and accounts (`accounts`) | ⌥A | Ctrl+Shift+A | a |
| usage (`usage`) | ⌘U | Ctrl+U | u |
| routines (`routines`) | ⌥I | Alt+I | i |
| shelf (`shelf`, not offered with a company Drive) | ⌥E | Ctrl+Shift+E | e |
| memories (`memories`) | ⌥⇧M | Ctrl+Alt+M | shift+m |
| tasks (`tasks`) | ⌥F | Ctrl+Alt+F | shift+f |
| past sessions (`history`) | ⌥H | Ctrl+H | h |
| environment alerts (`alerts`) | ⌥W | Ctrl+W | w |
| kill the chat (`kill`) | ⌥⇧W | Ctrl+Shift+W | x |
| reopen the last closed chat (`reopenChat`) | ⌘⇧T | Ctrl+Shift+T | shift+x |
| seat 1…N (`seat`) | ⌘1…N | Ctrl+1…N | 1…N |
| block 1…9 (`block`) | ⌥1…9 | Alt+1…9 | — |
| the floors (`arrange`) | ⌘⌥0 | Ctrl+Alt+0 | l |
| previous / next block (`prevBlock`, `nextBlock`) | ⌘[ / ⌘] | Ctrl+[ / Ctrl+] | [ / ] |
| full screen (`fullscreen`) | ⌘Enter | Ctrl+Enter | f |
| type in the seat (`type`) | Enter | Enter | enter |
| release the keyboard (`release`) | ⌘Esc | Ctrl+. | — |
| reconnect (`reconnect`) | ⌥R | Ctrl+E | r |
| needs-you chime (`sound`) | ⌥V | Ctrl+M | v |
| answered notice (`answered`) | ⌥⇧V | Ctrl+Shift+V | j |
| copy terminal selection (`copy`) | ⌥C | Ctrl+Shift+C | c |
| shortcuts and settings (`help`) | ⌘, | Ctrl+, | , |
| palette (`palette`) | ⌘K | Ctrl+Shift+K | space |
| open a file (`openFile`) | ⌘P | Ctrl+Shift+P | — |
| search code (`searchCode`) | ⌘⇧F | Ctrl+Shift+F | — |
| find in chat (`find`) | ⌘F | Ctrl+F | — |
| talk (`talk`) | ⌘D | Ctrl+Shift+Space | — |
| fade the other chats (`dim`) | ⌥Q | Ctrl+Shift+D | q |
| the plane (`plane`) | ⌥L | Ctrl+Shift+L | y |

No direct key by default, leader chord in brackets: `detach` (o), `rename` (shift+r), `worktrees` (k), `themes` (shift+t), `doctor` (shift+d), `extensions` (shift+e), `focusLeft`/`focusRight`/`focusUp`/`focusDown` (arrows), `sendPrevBlock` (shift+[), `sendNextBlock` (shift+]), `sendBlock` (alt+1…9). With neither: `archive`, `retitle`, `focusMode`, `moveLeft`/`moveRight`/`moveUp`/`moveDown`, `scrollUp`, `scrollDown`.

Keys you cannot change: ⌘V / Ctrl+V pastes a screenshot into the focused session; Shift+Enter breaks a line; drop a file on a session or the new-chat box; drag a seat title to swap seats; Esc leaves full screen. While the keyboard belongs to the Hive, Ctrl+C on a focused native chat with nothing selected stops its turn.

## The leader key and its layers

The leader key is one prefix, then one key, tmux style. It is off by default; its default key is Ctrl+B. It works even while you type in a terminal.

- To turn it on, open Settings, "Keyboard", and press "turn the leader key on". Click the key shown to press a new one; it needs Ctrl, Alt or ⌘.
- After the leader, a band lists what each next key does; a `+` marks a layer. Esc gives up. Pressing the leader twice sends it to the terminal.
- "turn them off" stops the direct shortcuts that a terminal could also read (Ctrl or ⌥ combinations, not ⌘) for every action that has a leader chord, so those combinations reach the agent. "bring them back" undoes it. In the file this is `"direct": "off"`.

A chord can be a sequence. `"leader.new": "s n"` makes `s` a layer and `n` inside it runs new chat. A default chord on that first key steps aside; two sequences you wrote yourself that collide are reported, not settled for you.

## Rebinding keys

**In the app**: open Settings, "Keyboard", press "show them all", and filter with "find an action…". Click a shortcut (or its leader column), press the new combination, Esc cancels. Taking a key another action holds by default removes it from that action; a key you set yourself for another action is not taken. "restore default shortcuts" resets every key and turns the leader off. The app writes only what differs from the defaults into `keys`.

**In the file**: `keys` is an object of action name to key.

```jsonc
"keys": {
  "leader": "on",
  "direct": "off",
  "move": "type",
  "palette": "ctrl+space",
  "dim": "off",
  "seat": "alt+digit",
  "leader.new": "s n"
}
```

- `leader`: `"on"` (Ctrl+B), a key with ctrl, alt or meta, or `"off"`.
- `direct`: `"keep"` (default) or `"off"`. `move`: `"navigate"` (default) or `"type"`.
- `<action>`: a direct key. `leader.<action>`: the key or sequence after the leader.
- `off`, `none`, `no` or `-` unbinds.
- Syntax: modifiers joined by `+` (`ctrl`/`control`, `alt`/`option`/`opt`, `shift`, `meta`/`cmd`/`command`/`super`/`win`), then a letter, digit, `f1`–`f24`, `enter`, `esc`, `space`, `tab`, `backspace`, `up`, `down`, `left`, `right`, the symbols `` / \ [ ] , . ; ' ` - = ``, `pageup`, `home`, `numpad0`–`numpad9`, and so on.
- `seat`, `block`, `space` and `sendBlock` take `digit` as the key (they cover 1…9).
- A key you write for one action is taken away from an action that only had it by default. A key or chord the app cannot read is skipped and the default stays.

If the config has no `keys`, the Hive reads the old `~/.hive/keybindings.jsonc` (or `HIVE_KEYBINDINGS`). The first save from the app moves it to `keybindings.jsonc.migrated`.

## Dictation (speech to text)

Dictation turns speech into text in the composer. The model runs on this machine; sound never leaves it. Nothing downloads until you ask.

1. Open Settings, "Dictation", and turn on "talk instead of typing" (`stt`).
2. Pick "the model that listens" (`sttModel`): `whisper-medium` (Whisper Medium Q8_0, about 793 MB, default, detects the language) or `parakeet-v3` (Parakeet TDT 0.6B v3 Q8_0, about 705 MB, no language detection).
3. Press "download the model". It also fetches a small engine. "stop the download" stops it; "delete it from this computer" removes it. If the same model is already in the Hugging Face cache (`~/.cache/huggingface/hub` or `$HF_HOME/hub`), the button reads "set dictation up" and the model is not downloaded again.
4. Pick "the microphone dictation listens to" (`sttMic`, empty is the system default) and "the language you talk in" (`sttLanguage`: empty to work it out, or `pt`, `en`, `es`, `fr`, `de`, `it`). With Parakeet, empty means the app language.

To talk, press the microphone button in a composer, or hold the `talk` key (⌘D on macOS, Ctrl+Shift+Space on Linux/Windows) and let go to transcribe. A tap shorter than 0.4 s keeps it listening until you press again. Esc cancels the recording. When another window takes the focus (a browser opens a link, a dialog pops up), a recording you started with a click or a tap keeps listening; a recording you hold the key for stops there and its words are written. The system must allow the Hive to use the microphone.

One microphone records at a time. As soon as a recording stops and its words are being written, you can talk into another composer. Each recording writes into the composer where it started, and the cursor stays where you moved it. The button of a composer that is waiting for its words shows the writing state. Up to 3 recordings can wait at once; above that the buttons are disabled and say why. With Settings, "Performance", "how the screen is drawn" (`visual`) set to `full`, there is no limit. In a waiting chat, Esc or the x next to "Transcribing…" drops the words that chat was waiting for; the others still arrive. The model stays loaded once, and writes the recordings one after another.

The model runs in a process of its own next to the Hive's server, on the graphics card when the engine can use one. If the engine crashes there, the Hive keeps running: dictation opens the model again on the processor, finishes the recording, and stays on the processor until the Hive restarts or the model changes. After 10 minutes without a recording, the model leaves memory with its process.

Files live in `~/.hive/stt/`. Dictation runs on macOS (Apple silicon and Intel), Linux (x64, arm64) and Windows (x64). When the Hive app server itself runs on the cloud server, dictation is not available there; turn it on in the Hive on your machine.

## Themes

A theme paints the whole app and every terminal. The choice is `theme` (a name); your own palettes are `themes`.

- Open Settings, "Appearance". Pick a theme from the list and press "Wear" (Enter). "Share" (⌘⇧C / Ctrl+Shift+C) copies it as JSON, "Paste a theme" (⌘V / Ctrl+V) takes one in, "New theme from this one" (⌥N / Alt+N) opens the editor, and your own themes have "Edit" and "Delete". ⌘K / Ctrl+K lists the actions.
- The editor has "name", "The app" and "The terminal" colours; changes show live. "save theme" keeps it; "cancel (esc)" restores.

There are ten built-in themes, among them Hive (default), Hive Light, Solarized Light, Tokyo Night, Gruvbox Dark, Nord, Dracula and Rosé Pine. The default look adds "Hive Classic" (the older Hive palette) and shows Hive as "Raycast". The `themes` key (no direct default; leader shift+t) opens them.

**Light and dark.** In Settings, "Appearance", "light and dark" (`appearance`) is "one theme, always" (`fixed`, default) or "follow the system" (`system`). Following the system, the app wears `themeLight` (default "Bonsai Light") while macOS is light and `theme` while it is dark, and switches as macOS does. Wearing a theme then puts it in the slot of its own colours, and the list marks "wearing in light" and "wearing in dark". `html[data-appearance]` says `light` or `dark` for the theme being worn.

**A theme made by an agent.** A chat can restyle the app on this machine with the `hive` tools `theme_read` (the current theme, the colour roles, the stable selectors and the rules) and `theme_set` (`name` with `canvas` and `accent` in hex, which make the whole palette; optional `colors` for single roles and `css`; `use` wears a theme that exists and undoes; `appearance`). The theme lands in `themes` with `"by": "agent"`, is worn at once and shows "made by an agent" in the list. A chat in the cloud cannot change the app's theme.

A theme's `css` (any theme in `themes`, up to 20000 characters) applies after the app's own styles. It cannot load anything: a theme whose `css` holds `@import`, `image-set()`, `src()`, a backslash, or a `url()` that is not a `data:` address or an `#id` keeps its colours and loses the css, and the config notes why. To undo a look that hides something, press ⌃⌥⌘T (macOS) or Ctrl+Alt+Shift+T (Linux/Windows): it puts the default theme back at once, sets one theme always and takes the css off the theme that was worn, even when the theme hides the whole screen. The key cannot be changed; the palette has the same action, "back to the default theme". A chat can also call `theme_set` with `use`.

A shared theme is JSON: `{ "hive-theme": 1, "name": "…", "ui": { … }, "terminal": { … } }`. In `themes`, each name (up to 60 characters, up to 40 themes) maps to `ui` and `terminal` colours as hex (`#RGB`, `#RRGGBB` or `#RRGGBBAA`). `ui` keys: `bg`, `panel`, `panel2`, `panel3`, `well`, `line`, `line2`, `line3`, `txt`, `txt2`, `txt3`, `accent`, `accentD`, `accentHi`, `accentBg`, `green`, `yellow`, `blue`, `violet`. `terminal` keys: `background`, `foreground`, `cursor`, `selectionBackground` and the 16 ANSI names (`black` … `brightWhite`).

## Fonts, language, performance and dim

Settings, "Appearance", holds `font`.

**Pick a font.** Click a font field and a list opens, with each name written in its own font. "Default" comes first, then "With the Hive" (the fonts the app brings) and "On this computer" (the fonts installed here). Type to search, ↑ ↓ to move, Enter to pick, Esc to leave it as it was. An empty field is the default. The fields of code and of the terminal list only the fonts where every letter has the same width. A font installed while the Hive is open shows up a minute or two later. The field also takes a CSS list of fonts with commas, such as `"JetBrains Mono", monospace`. In the browser, on another computer, the list shows only the fonts that the screen in front of you can draw.

- "interface font" (`font.sans`) and "code and terminal font" (`font.mono`). The default look uses Inter and Geist Mono while these are at their defaults.
- "terminal size" (`font.terminalSize`, 8–32, default 12).
- "chat line height" (`font.chatLineHeight`, 1–2.5, default 1.55) and "chat spacing" (`font.chatSpacing`, 0–40 px, default 10).
- "separate fonts": a font for the prompt (`font.prompt`, `font.promptSize` 10–24), for code in the chat (`font.code`, `font.codeSize` 9–24) and for the terminal (`font.terminal`), with a preview. Empty follows the interface font for the prompt, and the code and terminal font for the other two. "fine smoothing" (`font.smoothing: "thin"`) draws thinner, grey-smoothed text.
- "contrast" (`contrast`, 0–100, default 0) pulls the borders and the dim text towards the text colour.
- "glass opacity" (`glass`, 0–100, or `null` for "as it is", the default) makes menus, dialogs, the palette and the composer that solid, with a blur behind.
- "chat width" (`chatWidth`): `auto` (default: the conversation uses the whole tile), a width in pixels (480–1600) or `full`.
- "language" (`language`): `en` (default) or `pt-BR`. It is the language of menus, notices and empty screens. The palette also lists both.
- "look" (`look`): "classic, as it was" (`classic`, default) or "dimension, the new one" (`dimension`). It changes the fallback fonts and, on macOS, where the window buttons sit.

Settings, "Performance", "how the screen is drawn" (`visual`): `lean` (nothing moves, no blur) or `full` (motion and blur, which cost memory and battery). With nothing set, the Conversation look starts in `full` and the others in `lean`. Motion pauses when nobody looks at the window, and the system's reduced-motion setting also counts. "panel speed" (`panelMotion`, 0–400 ms, default 0) makes the sidebar, the side panel and the terminal slide open and closed in that time, in either mode; 0 opens them at once, and reduced motion keeps them still.

Settings, "The screen", "fade the other chats" (`dim`, on by default; key `dim`) fades the other chats while you write in one.

## Your character: face, the little you, the eyes

Settings, "Your character", or a click on your face in the title bar.

- Your face (`avatar`) is a body, a screen and a colour; the body and colour are yours alone on the team. "another" rolls a new one; "take it all off" removes what it wears (`wear`). On first run the Hive asks once: "Pick the face the team will know you by", then "This one is me".
- "the little you in the corner" (`pet`): "the little you" (`blob`) or "none, thanks" (`off`, default). It lives at the foot of the rail.
- "the face in the title bar" (`brandFace`): "always", "not when the little you is on" (`auto`, default) or "never". The Conversation look has no title bar, so it does not show this row.
- "its eyes follow the cursor" (`gaze`): "no, let it be" (`off`), "inside this window" (`window`) or "anywhere on the screen" (`screen`, default). It needs the little you on, and stops while the Hive is minimised or hidden.

## Zoom

Use the "View" menu, which acts on the focused window:

- "Actual Size": ⌘0 / Ctrl+0.
- "Zoom In": ⌘+ or ⌘= / Ctrl++ or Ctrl+=.
- "Zoom Out": ⌘- / Ctrl+-.

Each step is half a zoom level, from −3 to +4.

## The tour, setup and "what's new"

- **Setup and tour**: open Settings and press "setup and tour" ("Setup and tour" in the default look). In the Conversation look it is Settings, "This computer", "first steps". The tour points at the rail, blocks, new chat, the next seat that needs you, the keyboard owner, PRs and settings. Enter or → goes on, ← goes back, Esc ends.
- **What's new**: after an update with release notes, a card lists what changed. Enter or Esc closes it. In the Conversation look the card is a small animated tour of the news, on "What's new" in the rail until each one was seen; "Check for updates" in the app menu opens it again.
- **Updates**: "update ready" in the top bar opens the notes, with "Update and restart" (or "Update") and "not now". In the Conversation look, "Update Hive" in the rail opens the same card when the mouse rests on it, and a click keeps it open. The `channel` setting picks `stable` (default) or `nightly`; the palette rows are "Hive Stable" and "Hive Nightly".

## The settings file

All settings live in `~/.hive/config.jsonc` (`$HIVE_HOME/config.jsonc` when `HIVE_HOME` is set, or the path in `HIVE_CONFIG`). The menu "Hive", "Config file" opens it.

- It is JSON with comments. A save from the app keeps your comments and formatting.
- The app follows the file while it runs; edit it by hand and the screen changes.
- A value that fails its check is ignored and its default is used; the reason shows at the top of the "Appearance" ("Look") pane. A save from the app with a bad value is refused whole.
- Some view state is kept by the app window, not the file: focus mode, the plane, the collapsed rail and folded cards.

## Settings reference: screen and look

| Key | Values (default) | UI |
| --- | --- | --- |
| `experience` | `raycast` (`raycast`) | none |
| `experienceOff` | list of `resizeInfo` (`[]`) | none |
| `look` | `classic`, `dimension`, `cell` (`classic`) | Appearance, "look" |
| `layout` | `grid`, `row`, `strip` (`grid`) | The screen, "how the chats are laid out" |
| `blockSize` | 2–6 (4) | The screen, "chats in a block" |
| `theme` | a theme name (`""` = Hive) | Appearance or Themes |
| `themes` | name → `{ ui, terminal }` (`{}`) | the theme editor |
| `font` | `sans`, `mono`, `terminalSize`, `chatLineHeight`, `chatSpacing` | Appearance fields |
| `language` | `en`, `pt-BR` (`en`) | Appearance, "language" |
| `visual` | `lean`, `full` (`lean`; `full` in the Conversation look) | Performance |
| `dim` | true/false (true) | The screen, "fade the other chats" |
| `toolCalls` | `all`, `failed`, `none`, `zen` (`all`) | The conversation, "tool calls in the chat"; in the Conversation look the steps live in the Work tab, so the row is "messages of the agent", with "Every message" (`all`) or "Only the answers" (`zen`) |
| `terminal` | `ghostty`, `xterm` (`ghostty`) | none; the engine that draws terminal seats |
| `infoWidth` | 240–1200 px (380) | drag the open chat's side handle |
| `infoHeight` | `null` or 60–2000 px (`null`) | drag the height handle |
| `threadWidth` | 240–1200 px (392) | drag the thread handle |
| `splitsLearned` | true/false (false) | set after your first resize |

## Settings reference: notices, keys, character, dictation, updates

| Key | Values (default) | UI |
| --- | --- | --- |
| `sound` | true/false (false) | Notices, "when a chat needs you" |
| `answered` | true/false (false) | Notices, "when a chat answers" |
| `sounds` | `needs`, `answered`, `asked` → sound name (chime, settle, nudge) | Notices sound lists; `asked` always plays nudge |
| `volume` | 0–100 (70) | Notices, "how loud" |
| `keys` | see "Rebinding keys" (`{}`) | Keyboard |
| `avatar` | `body/screen/colour` or `blobatar` (from your name) | Your character |
| `wear` | `"glasses:round hat:cap"` (`""`) | Your character |
| `pet` | `blob`, `off` (`off`) | Your character |
| `brandFace` | `always`, `auto`, `never` (`auto`) | Your character |
| `gaze` | `off`, `window`, `screen` (`screen`) | Your character |
| `stt` | true/false (false) | Dictation switch |
| `sttModel` | `whisper-medium`, `parakeet-v3` (`whisper-medium`) | Dictation, model |
| `sttLanguage` | `""` or a 2–3 letter code (`""`) | Dictation, language |
| `sttMic` | a microphone id, `""` = system default | Dictation, microphone |
| `channel` | `stable`, `nightly` (`stable`) | palette, "Hive Stable" / "Hive Nightly" |
| `keepAwakeWhileAgentsWork` | true/false (true) | The conversation, "Keep the computer awake while agents work". While a chat of this machine works, the app holds `caffeinate -i` (macOS) or `systemd-inhibit` (Linux) and lets go a minute after the last chat stops. Closing a laptop lid still sleeps it. |
| `sideDock` | true/false (false) | This computer, "Side dock", in the conversation look of the Mac app. A thin black bar at the edge of the screen, over the other apps: the chats that are open in the window, in its order, with the ones that wait for you first; one small line for the chats off screen, that opens on a click; and one ring per provider, on the account with the most room. A drop hangs loose at the end of the bar: a thin arc at rest, a round button for a new chat under the pointer. A chat off screen comes up only while it waits for you. Rest on the bar to open the list, with the title of each chat; the row under the pointer also says what the chat does now. A click opens the chat in the hive. Drag the bar to any of the four edges, or pick one with a right-click; each display remembers its place. While the window of the hive is in front and covers that edge, the bar becomes a thin tongue, because the rail already shows the same |
| `sideDockInCaptures` | true/false (false) | This computer, "Side dock in screenshots". Off, the side dock stays out of the screenshots of the Mac. Some apps that record or share the screen use a capture that ignores this, and can still show it |
| `menuBarIcon` | true/false (false) | This computer, "Menu bar icon", in the conversation look of the Mac app. The hexagon with how many chats wait; its menu opens a chat, starts one and shows or hides the side dock |

`avatar` bodies: `ball`, `tall`, `wide`, `triangle`, `capsule`, `tv`, `crawler`, `cocoon`, `bee`; screen: `dark`; colours: `red`, `orange`, `amber`, `green`, `turquoise`, `blue`, `purple`, `pink`. `wear` slots: `glasses` (`round`, `square`), `hat` (`cap`, `beanie`, `bucket`, `headband`, `tophat`, `crown`, `party`, `wizard`, `fedora`, `cowboy`), `extra` (`bowtie`, `bow`, `scarf`, `tie`, `moustache`).

## Settings reference: keys covered in other topics

| Key | Values (default) | UI | Topic |
| --- | --- | --- | --- |
| `autocompact` | `auto` or `100k`–`1000k` (`auto`: the hub's `hive.json`, else `400k`) | The conversation, "sum up the conversation at" | "seats" |
| `closeQuietAfterDays` | 0 (never) or 1–90 (2) | The conversation, "close a chat after it sits quiet for" | "seats" |
| `cleanupAfterDays` | 0 (never) or 1–365 (7) | The conversation › Storage, "clear by itself what sat untouched for" | "seats" |
| `cleanupFolders` | `events`, `videos`, `shots`, `scratch`, `worktrees`, `traces`: true or false (all true, but `worktrees` is false) | The conversation › Storage, one switch per folder | "seats" |
| `titleInstructions` | `{ all, projects }`, text up to 2000 characters (`""`) | The conversation, "Titles" | "seats" |
| `share` | true/false (true) | Notices, "show my chats to the team" | "team-and-cloud" |
| `knocks` | true/false (true) | Notices, "teammates can call you" | "team-and-cloud" |
| `phone` | true/false (false) | This computer, "my phone" | "team-and-cloud" |
| `machines` | true/false (false) | This computer, "my other computers" | "team-and-cloud" |
| `machine` | up to 32 characters (`""` = the computer's name) | This computer, "name of this computer" | "team-and-cloud" |
| `shelf` | https URL of a private GitHub repo (`""`), left alone while a company Drive is set | none | "team-and-cloud" |
| `drive` | `{ "url": "https://…", "folder": "<folder id>" }`, where pages are published (none) | none | "team-and-cloud" |
| `providers` | agent → `{ enabled, name, color, binary, args, env }` | providers and accounts | "providers" |
| `extensions` | name → `{ enabled, settings }` | extensions | "extensions" |
| `prViews` | list of `{ id, name, filter, query }` (`[]`) | PR panel, "Views" | "tools" |

The Settings "Slack" pane connects this Hive to a Slack bot (see the "team-and-cloud" topic).

## In the code

- `app/lib/config.mjs`
- `app/server.mjs`
- `app/routes/config.mjs`
- `app/app.html`
- `app/src/app/core.js`
- `app/src/app/shared.js`
- `app/src/app/brand-face.js`
- `app/src/app/leader-key.js`
- `app/src/app/hold-numbers.js`
- `app/src/app/themes.js`
- `app/src/app/preferences.js`
- `app/src/app/palette.js`
- `app/src/app/seat-layout.js`
- `app/src/app/experience-behaviors.js`
- `app/src/app/plane.js`
- `app/src/app/chimes-and-notices.js`
- `app/src/app/hud.js`
- `app/src/app/chat-find.js`
- `app/src/app/chat-minimap.js`
- `app/src/app/tour.js`
- `app/src/app/solo-seat.js`
- `app/src/app/stt.js`
- `app/src/app/stt-prefs.js`
- `app/lib/stt-download.mjs`
- `app/routes/stt.mjs`
- `app/main/zoom.js`
- `app/assets/themes.mjs`
- `app/assets/avatar/avatar.mjs`
- `app/assets/i18n.mjs`
