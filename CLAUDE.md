# Project context

## What this is

A take-home exercise for a **Team Lead Engineering** position at Unleash. Turnaround is 48–72
hours on weekdays.

**A command-line program** It takes a deck URL as an argument, GETs a
pre-shuffled deck, plays one round of blackjack between the player and the Dealer, and prints a
fixed text format. The only HTTP is *outbound*, to fetch the deck.

## Spec and planning docs

Read these before writing code. They are the contract for every session.

| Doc | What it holds |
|---|---|
| [`docs/SPEC.md`](docs/SPEC.md) | The brief, transcribed verbatim. Quoted, never interpreted. |
| [`docs/REQUIREMENTS.md`](docs/REQUIREMENTS.md) | Functional requirements **R1–R15** from the spec; assumptions **A1–A13** for its gaps; non-functional requirements, unnumbered. |
| [`docs/DESIGN.md`](docs/DESIGN.md) | Module layout, types, testing strategy, decisions worth defending. |
| [`docs/TASKS.md`](docs/TASKS.md) | MVP work as tasks **T1–T6**, one per session, with dependencies. |
| [`docs/BACKLOG.md`](docs/BACKLOG.md) | Deferred work **F1–F10** — considered and consciously left out. |

**Governing principle: build the spec, literally.** Where real blackjack and the written brief
disagree, the brief wins — it is what their reference implementation will be graded against.
Departures worth making get recorded in `BACKLOG.md`, not implemented. The clearest case is A1:
an Ace is always 11, so `A,A` scores 22 and busts on the initial deal. That is correct per spec,
and deliberate.

Every non-obvious branch of code should trace to an R or an A. Cite the IDs in commit messages and
test names. Non-functional requirements — test coverage, the submission deliverables — are recorded
without IDs on purpose: an ID invites a single task to "cover" them, and test coverage in particular
is a condition of done for *every* task.

## The bar

The two lines from the brief that drive every decision in this repo:

- Clarity and testability are the stated **minimum** expectation.
- Every decision and design tradeoff must be defensible out loud in a follow-up technical
  interview.

The second is the sharper constraint. Code that works but that I cannot explain cold is worse
than simpler code that does less.

## Author context

~10 years commercial backend as an IC in **Java, Scala and Go**, plus ~3 years leading (staying
hands-on in Go). **No commercial Node/JavaScript/TypeScript experience.**

This is not trivia — it is the reason for the style rules below. AI-assisted TypeScript drifts
toward idioms I would not be able to justify in an interview. The guard against that is to keep
the code boring.

## Code style

- **Boring, explicit TypeScript.** No clever type-level programming, no decorators, no
  dependency-injection frameworks, no metaprogramming.
- **Standard library first.** Every third-party dependency needs a one-line justification, dev-only
  ones included. If it cannot be justified, it does not go in. There is exactly one runtime
  dependency — `zod`, validating the deck at the boundary so the card types and the checks that
  enforce them are the same artefact. Its full justification, and the hand-written version it
  replaced, are in `DESIGN.md`.
- **Pure functions for game rules; I/O at the edges.** The network call and stdout stay at the
  boundary so the core is trivially testable. Same instinct as Java/Go, expressed in TS.
  Note there is no randomness to isolate — the deck arrives pre-shuffled from the endpoint, which
  is precisely why the whole game can be a pure function of it.
- **`strict` stays on.** No `any`. No non-null assertion (`!`) without a comment saying why it
  holds.
- Prefer a longer, obvious name over a short, clever one.

## Toolchain gotchas

Learned the hard way in session 01 — do not re-learn these.

- **Node 24 erases types without checking them.** `const x: number = "hello"` runs happily.
  `npm run typecheck` is a required step, not a formality.
- **Node ships a built-in test runner** (`node --test`). No Jest or Vitest needed. `npm test` scopes
  it to `src/**/*.test.ts` so the E2E tier stays a separate command.
- **Imports name the `.ts` file, not a `.js` one.** Node strips types but does not rewrite import
  specifiers, so `import { cardValue } from "./card.ts"` is what actually resolves at runtime.
  TypeScript rejects a `.ts` specifier unless `allowImportingTsExtensions` is on — it is, in
  `tsconfig.json`, which is why the two agree.
- The globally installed `typescript` is 7.0.2 while this project pins 5.9.3. `npm run typecheck`
  uses the local one — trust it over editor squiggles if they ever disagree.

## Working conventions

- One session ≈ one commit. Commits are small and incremental; the git history is part of the
  submission.
- Each commit carries its functionality **plus** a new `docs/conversation/NN_*.md` session
  transcript **plus** the matching index line in `AI_CONVERSATION.md`.
- Session transcripts are verbatim and lightly trimmed — see `AI_CONVERSATION.md` for the exact
  convention and its one exception.
- Design decisions and their tradeoffs get recorded as they are made — assumptions in
  `docs/REQUIREMENTS.md`, design tradeoffs in `docs/DESIGN.md`, deferrals in `docs/BACKLOG.md`.
  Keep them there rather than starting a fourth overlapping document.
- **Never commit automatically.** Commits are made when I ask for them.
