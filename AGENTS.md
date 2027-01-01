# Working in this repo

## Never kill a server by name

A `pkill -f "node server.mjs"` matches every hive on this machine: the one behind
the installed Hive app that runs your own session, and the dev servers of every
other seat working in a worktree. Killing them is how a session takes the whole
fleet down with it.

Kill the one you started, by its port:

```bash
lsof -ti tcp:8796 -sTCP:LISTEN | xargs kill
```

Without `-sTCP:LISTEN`, `lsof` also lists every process connected to that port. When a
chat has your page open in the Hive's browser, that is the network process of the Hive.

Start your own on a port nobody else holds, never on 8790 — that one belongs to the
installed app:

```bash
cd app && PORT=8796 HIVE_NO_SWEEP=1 npm run server
```

The same rule holds for every long-lived process here (drivers, bridges, tmux
sessions): address the one you own, never a pattern that matches your neighbours.

## A visible change ships with its news

When a change is something a person will see or use, its PR also adds the news of it,
in `app/news`. The release carries them, and the Hive shows them on the card that opens
from the update button, and again after the update.

Two files with the same name, lowercase words joined by hyphens:

- `<slug>.json`: `title` (what the person can do now, in a few words), `text` (one
  sentence), and `words` for whatever the drawing says. Every text in `en` and `pt-BR`.
  `order` sorts the news of one PR.
- `<slug>.html`: the drawing, a small piece of the real screen doing the new thing. It is
  markup, svg and css only, in a stage of 364 x 212, and one loop of 6 seconds that is
  complete at 4.6 seconds, where it stops for whoever turned motion off. It runs no
  script and brings nothing from outside, and it says `{{word}}` for a text of `words`.
  Names and content are made up.

`app/tests/news.test.mjs` checks both. A fix nobody would notice needs no news: its
commit subject is already on the list under the card.
