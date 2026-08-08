# 07 — Command line, deck fetching, and wiring (T5)

**Date:** 2026-08-08
**Session:** [T5](../TASKS.md) — `src/cli.ts`, `src/deck-source.ts`, `src/main.ts` and tests.

Output of this session: `src/cli.ts`, `src/deck-source.ts`, `src/main.ts`, `src/cli.test.ts`,
`src/deck-source.test.ts`, four amended entries in [`DESIGN.md`](../DESIGN.md), an amended T5 entry
in [`TASKS.md`](../TASKS.md), a corrected dependency sentence in [`README.md`](../../README.md),
this transcript and its index line.

Covers **R1, R2, A3, A9**.

The session reversed a decision this repo had already recorded, on evidence. That is most of what
follows.

---

## 1. Checking the task's own premise

> **User:** we're ready for task T5. before we go into plan mode for it, one question. is this the
> task where we add the integration test and we decided on undici instead of writing a test stub?

Yes on both counts. `TASKS.md` had T5 adding `undici` as a dev dependency and testing `fetchDeck`
against its `MockAgent`; `DESIGN.md` recorded the rejected alternative as injecting a `fetchImpl`
parameter, on the grounds that it "tests a stub rather than the real call".

## 2. The question that turned the session

> **User:** i want to double check, since i am novice in js/ts. on the idiomatic way to test these
> sort of things which rely on HTTP clients (which, in reality, is a very core part of any system so
> there must be an idiomatic way to test this).
>
> in go, it seems the community is landing on httptest package as the idiomatic way, for example.
> what's the idiomatic way in nodejs?

There is no single blessed answer in Node the way `httptest` is in Go. Four approaches are in real
use: a `node:http` server on an ephemeral port (the direct `httptest` analogue); `undici`'s
`MockAgent`; `nock`, the historical incumbent, which patches the old `node:http` layer and was blind
to `fetch` for years; and MSW, popular where handlers are shared with frontend code. For new
fetch-based code, `MockAgent` is the closest thing to a default — which is what `DESIGN.md` had
picked.

Rather than assert that from memory, the claim got probed. `undici`'s own documentation only ever
demonstrates `MockAgent` against *its own* `request`/`fetch` exports, never against Node's global
`fetch`. That gap turned out to matter.

## 3. The measurement

A throwaway script installed a `MockAgent` with `disableNetConnect()`, intercepted
`/blackjack/shuffle`, mocked a one-card deck, and called the global `fetch`:

```
A. mockagent + global fetch: 200 [{"suit":"CLUBS","value":"2"}, … 52 cards …]
A. non-200: 404
```

A real 52-card deck, from the live sandbox. The mock was never consulted. `replyWithError` never
threw, `disableNetConnect()` never fired, and the "non-200" case returned a genuine 404 from the
real server. A second probe found why:

```
undici globals: Symbol(undici.globalDispatcher.1)   ← Node 24's built-in fetch reads this
                Symbol(undici.globalDispatcher.2)   ← npm undici 8.10 writes this

1. undici.fetch      -> INTERCEPTED 200 [{"suit":"SPADES","value":"7"}]
2. global fetch      -> threw: ENOTFOUND        (real DNS — mock ignored)
3. global fetch + { dispatcher } -> hung forever
```

The npm package and the copy built into Node register their global dispatcher under different
symbols. `setGlobalDispatcher` installs a mock the global `fetch` never reads.

The failure mode is the dangerous one. Nothing errors — the test silently makes a real network call
and passes. All four of T5's A9 cases would have "passed" while testing nothing, in a suite whose
whole point is that it runs offline. Older `undici` majors shared symbol `.1`, which is why the
advice to do this is everywhere and why it used to be correct.

Escaping it would mean pinning `undici` to an old major (coupling the test suite to an undocumented
symbol version) or importing `fetch` from `undici` in `deck-source.ts` — promoting it from a dev
dependency to a *runtime* one and breaking the repo's one-runtime-dependency rule. Neither is
defensible out loud.

## 4. Two options left, and a framing corrected

A replacement was proposed and verified first: a real `node:http` server on an ephemeral port, with
all four A9 cases passing offline in 227 ms. The recommendation was made partly on the grounds that
it is "one sentence a Go interviewer will nod at".

> **User:** "and the defence out loud is one sentence a Go interviewer will nod at" <- the
> interviewers will be JS interviewers. that's the whole point of why i'm doing this exercise in TS
> rather than Go (which is my language).
>
> ok so what's the implications on using node:http server vs injecting a fetchImpl into fetchDeck?
> since undici is off the table those are our two options left

Fair, and the correction mattered: a defence that only lands with a Go audience is worth nothing
here. Re-argued for a JS/TS audience, injection is more respectable than `DESIGN.md`'s "tests a
stub" line implied. `fetch` is a WHATWG-standard function and `Response` is a real global class, so a
fake returning `new Response(body, { status })` exercises the genuine response-handling path —
`res.ok`, `res.status`, `res.json()` are all real. Three of the four A9 cases come out even.

The exception is an unreachable host. A local server produces a real `TypeError` whose
`cause.code` is `ECONNREFUSED` — the shape production actually hits. With injection the test
hand-writes the error it expects, asserting a belief about the boundary rather than the boundary's
behaviour. That, plus a production parameter no caller ever passes, decided it.

> **User:** i will go with node:http as the reasonings sound good and it's close to the go idiomatic
> ways, and i know go better. in the end, go or node or whatever utilises the same concepts when it
> comes to things like these.

## 5. Planning: the fork the docs had left open

`DESIGN.md` contradicted itself about `fetchDeck`. Its pipeline diagram drew `fetchDeck → parseDeck`
as separate stages; its integration-tier section described "a well-formed deck returning *parsed
cards*". Different signatures. Asked to choose:

> **User:** i only read question 1. aside from what the docs mentioned, what are the implications
> between using those two strategies for the promises?

The docs were the weakest available reason, so the mechanics were checked instead. The decisive one:
`Response.json()` is typed **`any`**, not `unknown`. Verified — under full `strict`,
`const leaked: number = await res.json()` compiles silently.

That means something must contain the `any`, and the two options contain it differently. With
`Promise<Card[]>`, `parseDeck(input: unknown)` absorbs it structurally, through a signature that
already exists. With `Promise<unknown>`, the containment *is* the return annotation and nothing else
— delete it and `any` flows through the entire pipeline without a single compiler complaint. A
load-bearing annotation that looks decorative is a bad thing to depend on.

Two smaller points went the same way: T5 tests only `cli.ts` and `deck-source.ts`, so a join living
in `main.ts` would be the one piece of new logic with no coverage until T6; and under the other
option the function does not return a deck, so it would need renaming to `fetchDeckBody`.

The earlier recommendation had been the opposite, made on the strength of the pipeline diagram. It
was withdrawn. `fetchDeck` returns `Card[]`.

## 6. Planning: one test command or three

> **User:** just one thing/question. the tests using net:http are more integration-style testing?
> should they be under a different npm target? so we can run unit tests, or integration tests, or
> soon E2E tests (in task T6)?

They are integration tests — real sockets, real HTTP, two modules exercised together — and
`DESIGN.md` already named the tier that way. But the split that earns a separate npm script is
*network egress*, not test style: one command for everything that runs offline, one for everything
that needs the internet. That distinction decides what CI can run without a proxy. "Unit versus
integration" is a taxonomy nothing acts on, and the tier can already be run alone with
`node --test src/deck-source.test.ts`.

Splitting by directory was considered and rejected — it would move `deck-source.test.ts` away from
`deck-source.ts`, breaking the co-location every other test follows. Node offers no file-level
exclude flag either (only `--test-name-pattern` and `--test-skip-pattern`, which match test *names*),
so a co-located split would couple an npm script to a `describe` title. One `npm test` stands.

## 7. What got built

`parseArgs` reads two positional arguments and defaults both (R1, R2, A3). It uses `.at()` rather
than `argv[0]`, because `noUncheckedIndexedAccess` is not part of `strict` and is not on — `argv[0]`
is typed `string` while being `undefined` at runtime, which would make the `??` a branch the compiler
believes is dead. `card.ts` already uses `.at()` for the same reason. It uses `??` rather than `||`
so an explicitly empty argument stays a value. It does not validate the URL: `fetchDeck` already
rejects one it cannot request, and one gate beats two.

`fetchDeck` makes one `fetch` and hands the body to `parseDeck`. Failures become a typed
`DeckFetchError` mirroring `DeckParseError` exactly — a `reason` union (`request-failed`,
`unexpected-status`, `malformed-json`) so tests never match on message prose, and a `status` that is
`undefined` when no response arrived. `DeckParseError` propagates unchanged rather than being
rewrapped: one means the deck never arrived, the other means it arrived and was not a deck.

Two details inside it are load-bearing and carry comments saying so. `return await fetch(url)` — not
`return fetch(url)`, which would hand the caller an unresolved promise whose rejection lands outside
the `try`. And a `describeFailure` helper that unwraps `caught.cause.message`, because Node's `fetch`
rejects with a bare `TypeError: fetch failed` and the part a human can act on — `connect
ECONNREFUSED 127.0.0.1:40621` — lives only on the cause. A9 puts that text on stderr.

`main.ts` is wiring and nothing else. Its single write to stdout is the last statement, which makes
A9's "print nothing to stdout on failure" a property of the function's shape rather than a promise.
It sets `process.exitCode = 1` rather than calling `process.exit(1)`: stdout writes are asynchronous
when it is a pipe or a file, and `process.exit()` tears the process down without waiting for them to
drain. The usual objection — a lingering socket hangs the CLI — was measured. A keep-alive
connection to a local `node:http` server does delay exit by ~3 s; the live sandbox endpoint exits
cleanly in ~0.3 s. The risk `process.exit()` guards against does not exist here; the one it creates
does.

## 8. The test harness

One `node:http` server per file, started in `before` on port 0 and closed in `after`, with a shared
mutable reply each test sets before calling. Two details came from measurement rather than
guesswork. `node:test` runs tests within a file strictly sequentially, which is what makes one
shared server safe. And the unreachable-host case must use a port that was bound and then released:
a hardcoded port may be in use on the machine, and a low one like `127.0.0.1:1` is rejected as
`bad port` *before any connection is attempted* — the test would pass without proving anything. That
last one showed up again during verification, when `http://127.0.0.1:9/nope` came back as `bad port`
rather than a refused connection.

Twenty-four new tests. The propagation case is worth naming: a body that arrives intact but is not a
deck must surface as `DeckParseError` and explicitly *not* as `DeckFetchError`. What counts as a
malformed deck stays `card.test.ts`'s question; this only asserts the error reaches the caller
unswallowed.

## 9. Verification

`npm run typecheck` clean. 129 tests pass. The hermetic claim was not taken on trust — the suite was
run inside a network namespace with nothing but loopback up, and all 129 still passed.

Against the live endpoint, two real rounds, both correct: one where the player busted at 22 and the
dealer correctly never drew a third card (R12), one where the dealer drew to 24 and busted (R13).

All four A9 paths, each printing **zero bytes** to stdout and exiting 1:

```
blackjack: could not GET http://127.0.0.1:9/nope: bad port
blackjack: could not GET not-a-url: Invalid URL
blackjack: GET https://…/blackjack/nonexistent returned HTTP 400
blackjack: GET https://sandbox.getunleash.io/ returned a body that is not JSON: Unexpected token '<', "<!doctype "... is not valid JSON
```

The last one is unplanned and pleasing: the sandbox root really does serve HTML, so the
`malformed-json` path was proven against a real server rather than only against the test one.

Finally the `process.exitCode` decision was checked where it actually bites — output redirected to a
file and piped through `cat`, both arriving complete with exactly one trailing newline, in 0.315 s.

## 10. Documents corrected

Four live claims about `undici` were now false and were fixed: the dev-dependency bullet and the
integration-tier section in `DESIGN.md`, T5's scope and acceptance lines in `TASKS.md`, and the
dependency sentence in `README.md`. `DESIGN.md` gained the measurement itself as a rejected
alternative, plus new entries for the `Card[]` return type, the `process.exitCode` choice, and the
one-test-command reasoning.

One `undici` mention was deliberately **left alone**: session 02's transcript, which recorded the
original decision. Transcripts are verbatim by convention, and reversing a decision is what this
transcript is for. Editing the history to hide the reversal would cost exactly what these files
exist to show.
