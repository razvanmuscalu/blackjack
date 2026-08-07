# 01 — Environment Setup

**Date:** 2026-08-07
**Session:** Environment setup only. No blackjack code written yet.

> **Note on this record.** User messages are reproduced as written. Assistant replies are
> condensed to their substance and outcomes — the full replies (tables, verification output,
> explanatory asides) are too long to reproduce verbatim. Commands, file contents, version
> numbers and findings are accurate.

**Context:** I have ~10 years of commercial backend experience in Java, Scala and Go, but no
commercial Node/JavaScript/TypeScript experience. Much of this session is therefore me getting
oriented in an unfamiliar toolchain rather than solving anything blackjack-specific.

---

## 1. Installing Node

> **User:** ok cool. now. i need node installed as i will want to solve this blackjack take-home
> challenge in typescript and be able to play via a URL so it should be a node.js server in
> typescript?

Starting point: empty repo (`README.md` only), Ubuntu 26.04 on WSL2, **no Node installed**, and
**no passwordless sudo**.

> **User:** before we proceed. does it help to do with sudo? i can run commands in the terminal
> myself with sudo

Three options were compared:

| | apt (sudo) | nvm (no sudo) | NodeSource (sudo) |
|---|---|---|---|
| Node | 22.22.1 | any version | current |
| npm | 9.2.0 (old) | current | current |
| `npm i -g` | needs sudo | works directly | needs sudo |
| Version switching | reinstall | `nvm use` | reinstall |

Conclusion: **sudo doesn't help here** — it only changes the trade-off. Chose **nvm**, not to
avoid sudo but because global installs and version switching stop being a hassle.

```bash
curl -fsSL https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.6/install.sh | bash
nvm install --lts
nvm alias default 'lts/*'
```

**Result:** Node **v24.19.0**, npm **11.17.0**, `~/.zshrc` updated to load nvm.

---

## 2. A `/ping` endpoint

> **User:** i'll do the challenge tomorrow. for now i want to test connectivity. so i'd like a
> simple /ping API in this project which replies with pong. do it in TS. keep it very simple.
> i just want to be able to start the node server, hit the API and get a response.

Files created:

```
package.json      type: module, scripts: start / dev / typecheck
tsconfig.json     strict, nodenext, noEmit, erasableSyntaxOnly
src/server.ts     node:http, no framework
.gitignore
```

**The key thing I learned:** Node 24 runs `.ts` files directly by *stripping* type annotations at
load time. No build step, no bundler, no `dist/`.

But the sharp edge — and it's the opposite of `javac`/`scalac`:

> **Node erases types without checking them.** `const x: number = "hello"` runs happily.

So `tsc` is configured with `"noEmit": true` and used purely as a type checker via
`npm run typecheck`. That's a real step, not a formality.

`"erasableSyntaxOnly": true` makes `tsc` reject TS features Node can't simply erase (`enum`,
constructor parameter properties) — a compile error beats a confusing runtime one.

**Verified:** `GET /ping` → `200 {"message":"pong"}`.

---

## 3. A `/health` endpoint — and a bug worth recording

> **User:** i just installed vs code and accessing it via wsl extension. so i can test that
> changes are syncing from this ubuntu over to the vs code on windows via wsl, add a second API
> "/health" which replies with OK

Added `GET /health` → `{"status":"OK"}`.

First test returned **404**. Cause: a server started earlier in the session was still holding port
3000 with the *old* code loaded. `kill` had terminated the `npm` wrapper but not the `node` child
it spawned.

Two lessons, both of which will recur:

- **Node does not hot-reload.** Editing the file does nothing to a running process. `npm run dev`
  (`node --watch`) restarts on save; `npm start` does not.
- **Killing `npm start` can orphan the `node` child**, which keeps the port. Symptom is
  `EADDRINUSE` or stale behaviour. Find it with `ps -eo pid,cmd | grep 'node src'`.

**Verified after restart:** `/ping` 200, `/health` 200, unknown path 404.

---

## 4. Reaching the server from Windows

> **User:** what's the url i can access on my windows machine?

**http://localhost:3000/ping** — works with no extra setup, because:

- The server binds to `*:3000` (all interfaces). Node does this by default when `listen(PORT)` is
  called without a host. Binding explicitly to `127.0.0.1` would have made it invisible from Windows.
- WSL2 is in default NAT mode (no `networkingMode` override in `/etc/wsl.conf`), which forwards
  `localhost` from Windows into the VM.

Fallback if forwarding breaks: the VM's own IP (`172.17.190.121` today) — but WSL2 reassigns that
on every restart, so it isn't worth bookmarking.

---

## 5. Skills and plugins

> **User:** skills. do you have at least the find-skills skill? ... what skills are most useful to
> have since i am node/js/ts newbie?

Findings:

- There is **no built-in skill-discovery skill**.
- The Anthropic plugin marketplace lists **280 plugins** (only 39 were checked out locally).
- **Context7 was already available** as an MCP connector — verified live, returning Express
  **v5.2.0** docs. Useful precisely because it returns current docs rather than model memory.
- **superpowers** exists in the marketplace (third-party, `obra/superpowers`).

> **User:** https://www.skills.sh/ and https://www.skills.sh/vercel-labs/skills/find-skills

**skills.sh is a separate registry** operated by Vercel — a different channel from the Anthropic
marketplace, which is why searching the latter found nothing. Installs via `npx skills add`.

### Installed

> **User:** install typescript-lsp, skills.sh -> find-skill and mattpocock-skills

| Plugin | Skills | Always-on token cost |
|---|---|---|
| `mattpocock-skills` v1.2.3 | **25** | ~1,620 |
| `find-skills` (Vercel Labs) | **1** | ~5.5KB |
| `typescript-lsp` v1.0.0 | 0 | **~0** (out-of-process) |

`typescript-lsp` ships **config only** — it expects a `typescript-language-server` binary that
wasn't present, so that was installed separately:

```bash
npm i -g typescript-language-server typescript   # v5.3.0
```

Without it the plugin would have silently done nothing.

Of Matt Pocock's 25 skills, the ones relevant to this challenge are `domain-modeling`, `tdd`,
`grilling`/`grill-me`, `code-review` and `codebase-design`.

---

## Final state

```
blackjack/
├── README.md
├── .gitignore
├── package.json
├── tsconfig.json
├── docs/
│   └── 01_setup.md
└── src/
    └── server.ts        GET /ping, GET /health
```

| | |
|---|---|
| Node | v24.19.0 (nvm, `default`) |
| npm | 11.17.0 |
| TypeScript | 5.9.x (dev dep) + 5.3.0 language server (global) |
| Endpoints | `GET /ping`, `GET /health` |
| URL from Windows | http://localhost:3000 |

```bash
npm run dev        # start with auto-restart on save
npm run typecheck  # REQUIRED — running the code does not type check it
```

## Open items for tomorrow

- Read the actual challenge brief. Decisions still unknown: number of decks, dealer hits soft 17,
  split/double/insurance, betting, multi-player.
- Decide `node:http` vs Express. Hand-rolled routing is fine for two endpoints, tedious beyond that.
- Consider a hook that runs `npm run typecheck` after edits, to close the
  types-erased-but-unchecked gap automatically.
- Node has a **built-in test runner** (`node --test`) — no Jest/Vitest needed unless wanted.
- Restart Claude Code so the newly installed plugins and skills load.
