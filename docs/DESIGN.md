# Design

Requirement and assumption IDs (R*, A*) refer to [`REQUIREMENTS.md`](REQUIREMENTS.md); backlog IDs
(F*) to [`BACKLOG.md`](BACKLOG.md).

## The organising idea

**The whole game is a pure function of the deck.**

```ts
playRound(deck: Card[], playerName: string): RoundResult
```

No I/O, no randomness, no clock. The deck arrives already shuffled from the endpoint (R1–R3), which
means the one source of non-determinism a card game normally has is *someone else's problem*. Every
rule in the brief is then a total function over an array.

This is the direct answer to *"we'd like to see tests for your logic"*. Testing a winner
branch needs no mocks, no fixtures, no network and no test doubles — construct an array, call the
function, assert the result. It is also why the module layout below pushes I/O to the very edges:
the further out the two impure modules sit, the more of the program is trivially testable.

## Modules

| Module | Responsibility | Purity |
|---|---|---|
| `src/card.ts` | the deck schema, the `Card`/`Suit`/`Rank` types derived from it, `parseDeck`, `formatCard` | pure |
| `src/hand.ts` | `score`, `isBlackjack`, `isBust` — the `Hand` class that owns all three (X4) | pure |
| `src/game.ts` | `playRound`, and the `Participant`/`RoundResult` types it produces | pure |
| `src/render.ts` | `renderResult` | pure |
| `src/cli.ts` | `parseArgs` | pure |
| `src/table.ts` | `Seat`, `openTable`, `settleBets`, `tableIsOpen` — chips across rounds (F6) | pure |
| `src/non-empty.ts` | `NonEmptyArray<T>`, `mapNonEmpty` (X2) | pure |
| `src/deck-source.ts` | `DeckSource` and its three implementations — the one network call (X5) | **I/O** |
| `src/main.ts` | wiring, stderr, exit codes | **I/O** |

Seven of nine modules are pure. Data flows one way and never loops back:

```
argv → parseArgs → DeckSource → parseDeck → playRound → renderResult → stdout
       (cli)       (deck-source) (card)      (game)      (render)      (main)
```

### Requirement map

Which code answers which rule. On `main` this is `docs/AUDIT.md`'s job, mapping requirements to the
tests that prove them; that file went with the tests, and X6 removed the `// R7` tags in the code
that were the last link left. So the map lives here, and the rule from `CLAUDE.md` — *every
non-obvious branch traces to an R or an A* — is checked against this table rather than against a
comment.

| Where | Rules |
|---|---|
| `card.ts` — `SuitSchema`, `RankSchema`, `CardSchema`, `Card` | R3, R4 |
| `card.ts` — `RANK_VALUES`, `cardValue` | R5 (an Ace is 11 here; F1 reconsiders it in the hand) |
| `card.ts` — `SUIT_LETTERS`, `formatCard` | R14, A11 |
| `card.ts` — `parseDeck`, `DeckParseError` | R3, R4, A9 (an empty deck is accepted; A8 is the rules' problem) |
| `hand.ts` — `score`, `Hand.score` | R5, F1 (a departure from A1, and the only one) |
| `hand.ts` — `isBust` | R11 |
| `hand.ts` — `isBlackjack` | R7 |
| `game.ts` — `startRound`'s deal | R6, F5 (round the table, not down it), F8 |
| `game.ts` — `startRound`'s early settle | R7, R8, A4 |
| `game.ts` — `hit`, `advance` | R10, R11, R12, F8 (a bust advances the seat) |
| `game.ts` — `dealerPlays` | R13, F3 (stands at 17), R12 |
| `game.ts` — `decideOutcome` | R7, R11, R13, F3, F4, F8 |
| `game.ts` — `DeckCursor`, `DeckExhaustedError` | A2, A8 |
| `render.ts` — `formatParticipant`, `renderResult` | R15, A6, A7, A10, F8 |
| `render.ts` — `formatDealerUpcard`, `renderPlayerTurn` | F2 (invented format), R6, R12, R15 |
| `render.ts` — `renderStandings` | F6 (invented format) |
| `cli.ts` — `parseArgs` | R1, R2, A3, F8 |
| `cli.ts` — `parsePlayerAction`, `parseAnotherRound` | F2, F6 |
| `deck-source.ts` — `HttpDeckSource` | R1, R3, A9, F10 (timeout) |
| `deck-source.ts` — `RetryingDeckSource` | F10 (bounded retry) |
| `deck-source.ts` — `FixedDeckSource`, `fixedDeckIn` | X5's reproducible run; R4 through `parseDeck` |
| `table.ts` — all of it | F6 |
| `main.ts` — the session loop | R1, R2, R15, A3, A9, F6 |
| `non-empty.ts` | no rule — X2's guarantee that a table has a seat |

## Types

The card types are **derived from the schema that validates them**, rather than declared alongside
it:

```ts
const SuitSchema = z.enum(["HEARTS", "CLUBS", "SPADES", "DIAMONDS"]);
const RankSchema = z.enum(["2", "3", ..., "K", "A"]);
const CardSchema = z.object({ suit: SuitSchema, value: RankSchema });

type Suit = z.infer<typeof SuitSchema>;   // "HEARTS" | "CLUBS" | "SPADES" | "DIAMONDS"
type Rank = z.infer<typeof RankSchema>;
type Card = z.infer<typeof CardSchema>;   // { suit: Suit; value: Rank }
```

The rest are plain declarations, since nothing validates them — they are constructed internally,
never received:

```ts
type Participant = { name: string; hand: Card[]; score: number };
type RoundResult = { winner: string; dealer: Participant; player: Participant };
```

`RoundResult` deliberately carries the finished score alongside the hand, even though the score is
derivable from the cards. That keeps `render.ts` free of arithmetic — it formats, and does nothing
else. Two modules computing the same score independently is exactly how the printed total and the
decided winner drift apart.

**Reversed by X4 on `backlog-exploration`.** The reasoning above is unchanged and the mechanism is
gone: a hand is a `Hand` (see `src/hand.ts`) that computes its own total in its constructor, so
`Participant` is `{ name, hand }` and there is no derived field for anyone to keep in step. Worth
being clear about why the original was right *here* and wrong *there*. On `main`, a plain record plus
a `render.test.ts` asserting the printed total against the printed hand is a perfectly good way to
hold two fields together — the guarantee lives in the suite. This branch deleted the suite, so the
same guarantee has to live in the type or nowhere. The class is not better design in the abstract;
it is what the branch's own constraint leaves.

`Suit` and `Rank` resolve to string union types rather than enums. Unions are erasable, which
`erasableSyntaxOnly` in `tsconfig.json` requires; TypeScript `enum` emits a runtime object and Node
cannot strip it.

### Utility types: what this codebase uses, and what it turned down

*(X6, `backlog-exploration`.)* `Record` was the only utility type here for a long time. X6 went
through the rest, and the survey is worth as much as the one edit it produced: *"I know `Pick` and
chose against it here"* is a better answer than never having reached for it.

**In use**

| Type | Where | What it buys |
|---|---|---|
| `Readonly<T>` | `Card = Readonly<z.infer<typeof CardSchema>>` in `card.ts` | one wrapper at the source makes every card deeply read-only, so no `Readonly<>` is needed at a single call site (X1) |
| `Record<K, V>` | `RANK_VALUES`, `SUIT_LETTERS` in `card.ts` | an exhaustive key map — adding a rank to `RankSchema` fails to compile until the new rank is given a value |
| `z.infer<T>` | the card types in `card.ts` | the validator and the type stay one artefact |

**`satisfies`, and the premise that turned out to be false.** X6 was planned around this comparison:

```ts
const RANK_VALUES: Record<Rank, number> = { … }           // exhaustive; RANK_VALUES.A is `number`
const RANK_VALUES = { … } satisfies Record<Rank, number>  // exhaustive; RANK_VALUES.A is `11`
```

The second line is wrong, and compiling it is how that was found. `satisfies` supplies a *contextual
type* to the literal it checks, and a contextual `number` widens `11` to `number` exactly as an
annotation does. Plain `satisfies` changes nothing here: same keys, same value types, same errors.

`as const satisfies Record<Rank, number>` is the combination that works, and `as const` does all of
the work — it fixes the literal as written, so the properties keep their literal types **and become
`readonly`**. The second half is what earned the change, and it is not what the task went looking
for. `RANK_VALUES.A = 1` compiled before and does not now: two module-level lookup tables were the
last mutable state in `src/`, the one corner X1's immutability sweep never reached.

The literal types themselves buy nothing, which is worth stating rather than dressing up. `cardValue`
returns `number` and `formatCard` builds a `string`, so `11` and `"H"` are discarded a line after
they are recovered. They are free and strictly more information; no caller spends them.

**`as const` on the schema arrays, named and not used.** The suits and ranks are written *inline*
into `z.enum(...)` for the same reason `as const` exists: hoisted to a plain `const`,
`["HEARTS", …]` is a `string[]`, and Zod would infer `Suit` as `string` rather than the four-member
union. `const SUITS = [...] as const; z.enum(SUITS)` is the other way to say it and typechecks
identically. They stay inline because nothing else in the program reads a suits array, and a name
with no second consumer is a name to keep in step for nothing.

**Turned down, with the reason**

- **`Pick<PlayerTurn, "dealer" | "players">` for `LiveTable` (`render.ts`).** `LiveTable` is almost
  exactly that shape, and `Pick` would re-establish in one line the coupling that was deliberately
  cut when `renderPlayerTurn` stopped taking a whole round. It would also tie `active` to whatever
  the round calls it — and the round calls it a `number`, where the formatter wants the participant.
- **`Record<Outcome, number>` for `payout` (`table.ts`).** Strictly worse after X3: a lookup table
  loses the place where each outcome's reasoning is written down, and it loses `assertNever`'s error
  naming the member nobody handled.
- **`Omit`, `Exclude`, `Extract`.** Nothing here is defined by subtraction. The nearest candidate — a
  retryable subset of `DeckFetchFailure` in `deck-source.ts` — is better served by the exhaustive
  `switch` X5 built, which forces a decision on every failure mode added later.
- **`ReturnType`, `Parameters`, `Awaited`, `NonNullable`.** Tools for describing functions somebody
  else declared. Every type here is declared before it is used.
- **`Partial`, `Required`.** X3 removed the only optional field on the branch
  (`Participant.outcome`) by splitting the type in two. Re-introducing optionality in order to
  require it away again would undo that.
- **Template-literal types** — `formatCard` returning `` `${SuitLetter}${Rank}` `` is the one that
  fits. Ruled out by `CLAUDE.md`, and it would put R4's alphabet in a second place.

## Decisions worth defending

**One runtime dependency: `zod`.** Node 24 ships `fetch` and `node:test`, so the program needs
nothing for HTTP or testing. It needs one thing at the boundary, and the reasoning is worth setting
out because the repo started with a zero-dependency rule and this reverses it.

TypeScript's types are erased — there is no runtime `Card`, so nothing can unmarshal into one. The
checks that Go's `encoding/json` gets free from reflection have to exist as *code*. That code can
either be hand-written or generated from a schema, and a schema wins on the failure mode that
matters: the type and the validator are the same artefact, so they cannot drift apart. Adding a rank
to `RankSchema` breaks `RANK_VALUES` at compile time until the new rank is given a value.

`zod` specifically: it has **zero transitive dependencies**, and it deleted more code than it added
— two type guards, a per-card parser, and a message helper all went. The cost, stated rather than
buried: `npm install` is now required to *run* the program, not only to test it.

*Alternative considered, implemented, and then replaced:* hand-written validation — explicit
`typeof`/`in` checks and two type guards, which is what `parseDeck` was first built as. It works and
costs no dependency, and for a single schema that is a defensible place to stop. It was replaced
because the derived-type property above is worth more than the zero-dependency boast, and because
the hand-written version quietly re-stated R4's suits and values in a second place.

The dev dependencies are `typescript` and `@types/node`, and nothing else. Testing the network call
adds none — see the next decision for why.

**The integration tier uses a real HTTP server, not a mocked one.** `deck-source.test.ts` starts a
`node:http` server on an ephemeral port, bound to loopback, and points `fetchDeck` at it. A genuine
`fetch` crosses a genuine socket, so URL handling, status handling, JSON decoding and connection
failures are exercised as written. It costs no dependency and about twenty lines of lifecycle.

*Alternative considered and rejected:* `undici`'s `MockAgent`, which is what this document specified
until T5 tried to use it. Node's own `fetch` is built on `undici`, so intercepting at its dispatcher
looks like the natural choice — but on Node 24 the npm `undici` package and the copy built into Node
register their global dispatcher under **different symbols** (`Symbol(undici.globalDispatcher.2)`
versus `Symbol(undici.globalDispatcher.1)`). `setGlobalDispatcher(mockAgent)` therefore installs a
mock that the global `fetch` never consults. The failure mode is the dangerous one: nothing errors.
The test silently makes a real network call and passes. Measured directly — a mocked one-card deck
came back as a real 52-card deck from the live endpoint, with `disableNetConnect()` on and
`replyWithError` never firing. Older `undici` majors shared symbol `.1`, which is why the advice to
do this is everywhere and why it used to be right.

*Alternative considered and rejected:* injecting a `fetchImpl` parameter into `fetchDeck`, which
also needs no dependency. `Response` is a real global class, so a fake returning `new Response(body,
{ status })` exercises more than "a stub" — the response-handling path is genuine. It was rejected on
the one case it cannot do honestly: an unreachable host. There the test has to hand-write the
`TypeError` it expects, which asserts a belief about the boundary rather than the boundary's
behaviour. A local server produces the real `ECONNREFUSED`. A seam existing only for tests also has
to be justified in review, and against a real server it buys nothing.

**Validation at the boundary.** `parseDeck` is the only place that accepts `unknown` and the only
place that can reject it (R4, A9). Past that line, a `Card` is guaranteed well-formed by its type,
so the pure core never re-checks input. One gate, not defensive checks scattered through the rules.

**Rejections are typed, not stringly.** `parseDeck` throws a `DeckParseError` carrying a `reason`
drawn from a small union — `not-an-array`, `not-an-object`, `invalid-suit`, `invalid-value` — plus
the index of the offending card. The messages stay specific
(`card at index 1, field "suit": Invalid option: expected one of …`) because a human reads them on
stderr under A9, but nothing has to *match* on them.

*Alternative considered and rejected:* a plain `Error` per failure, distinguished by its message.
Cheaper, and honest about the fact that no caller currently branches on the reason — `main.ts`
prints `.message` and exits non-zero for every failure alike. Rejected because the tests do need to
tell the failures apart, and asserting on message substrings couples the suite to prose: rewording
an error message for clarity would break tests that have nothing to do with the wording. A union
member is a fact about the code; a sentence fragment is not.

**Zod does not leak past `parseDeck`.** No Zod type appears in an exported signature; `ZodError` is
translated into `DeckParseError` at the boundary and discarded. Even the internal helper that picks
the reason takes `PropertyKey[]` — the TypeScript built-in that `issue.path` happens to be — rather
than a library type. The validator is an implementation detail of one function, and replacing it
would change no other module.

**The reason is read from the failure's path, not from Zod's issue code.** A missing enum field and
an invalid one are *indistinguishable* to Zod: `{ value: "5" }` and `{ suit: "SPADE", value: "5" }`
produce byte-identical issues — same code, same path, same message — because an enum asks one
question, and `undefined` fails it for the same reason `"SPADE"` does. So the mapping keys on
position (`[]` → the deck, `[1]` → a card, `[1, "suit"]` → a field), which is the part that carries
meaning, and `invalid-suit` covers absence as well as a bad member.

This is also why there is no `missing-field` reason. An earlier draft had one; it could not have
been implemented honestly without asking Zod to attach the offending input to every issue, and it
would have promised a distinction the error message itself cannot make.

**The lookup tables are checked against the schema.** `RANK_VALUES` and `SUIT_LETTERS` are typed
`Record<Rank, number>` and `Record<Suit, string>`, where `Rank` and `Suit` come from the schema. The
compiler rejects either object if a member is missing, so the enum in the schema is the one list of
suits and ranks in the program, and everything else is checked against it.

**`hand.ts` split from `card.ts`.** Under A1, `score` is a one-line sum — arguably too small to
deserve a module. It gets one anyway, because it is the seam F1 (soft aces) would be implemented
behind. Naming a seam before it is needed costs one file; extracting it afterwards costs a
refactor across the call sites.

**The rules read like the brief.** `playRound` follows the spec's ordering — deal player, deal
dealer, check blackjack, player draws, dealer draws — so the function can be read side by side with
[`SPEC.md`](SPEC.md). That traceability is worth more than a cleverer factoring.

**Drawing is explicit, not clever.** The deck is consumed via an index into the array rather than by
mutation or destructuring. A `drawn` counter makes A8 (exhaustion) a single bounds check and keeps
the input array untouched, so a test can reuse a deck fixture across cases.

**The result types are declared in `game.ts`.** `Participant` and `RoundResult` live with the
function that constructs them rather than in a shared `types.ts`. `render.ts` and `main.ts` import
them from there, which is the honest direction of the dependency: they consume a round's result, and
nothing else in the program produces one. A types module would add a file that owns no behaviour and
that every other module has to depend on.

`src/non-empty.ts` (X2, on `backlog-exploration`) is not that file, and the difference is the test
this decision was really making. It owns behaviour — `mapNonEmpty` is the only way to get a
`NonEmptyArray` through a `map` — and it is named for the one concept it holds rather than for being
a place to put things. Two modules need it, `cli.ts` and `table.ts`, and neither is its natural owner:
`cli.ts` makes the guarantee and `table.ts` spends it. A shared module is the right answer when the
alternative is one of two peers importing from the other in the wrong direction; it is the wrong
answer when it exists so that types can be somewhere.

**The dealer's loop has one condition, not two.** R13 gives the dealer two ways to stop — strictly
ahead of the player, or bust — and the code tests only the first:

```ts
while (score(dealerHand) <= score(playerHand)) { dealerHand.push(draw()); }
```

The second is not missing; it is *unreachable as a separate exit*. The dealer only plays when the
player has not busted (R12), so the player's score is at most 21 by the time this loop runs, and a
dealer total above 21 is therefore already strictly higher. Bust and ahead become true on the same
card, always. Written as two clauses, the bust half could never be the one that fired, and no deck
could be constructed to cover it.

*Alternative considered and rejected:* spelling out `&& !isBust(dealerHand)` anyway, mirroring the
brief's wording. It reads closer to R13, and it would keep the loop terminating if someone later
deleted the player-bust return above. Rejected because that is a defensive check against an edit
three lines away, paid for with a branch that no test can reach — and "this clause is unreachable,
and here is the invariant that makes it so" is the better thing to be able to say about the code.
The invariant is stated in a comment at the loop, where the next reader will be standing.

**`DeckExhaustedError` carries no reason.** A8's error is a plain class with the deck's size on it,
deliberately unlike `DeckParseError` next door: there is exactly one way to run out of cards, so the
class itself already tells the caller everything, and a union of one member would be ceremony. The
distinction is worth naming because the two errors sit one module apart and look inconsistent
otherwise — `parseDeck` needs a discriminator because four different shapes of bad input reach it,
and `playRound` does not because one does.

**`render.test.ts` imports no runtime value from `game.ts`.** Only the `RoundResult` and
`Participant` types, with every fixture written as a literal. The tempting alternative is to build
the deck that deals the spec's example — `D2,H2,S7,S10,C6,H9,CJ`, which runs through `playRound` to
`Dealer | 27` and `Ivar | 19` exactly — and render the result of playing it. Rejected: that test
fails identically whether the bug is in the scoring or in the formatting, and a test should be
isolated to the thing it names. Proving the rules and the formatter agree end to end is a different
claim at a different tier, and the E2E tests own it.

The cost, stated: nothing in `render.test.ts` proves the printed `27` is a total the rules would
ever reach. `hand.test.ts` asserts both of the example's sums independently, which is where that
belongs.

**`renderResult` returns its trailing newline rather than leaving it to the caller.** A10 makes one
trailing newline part of the format, so the module that owns the format emits it. The consequence is
that `main.ts` must write the string verbatim with `process.stdout.write` — `console.log` would
append a second.

**A deck source returns cards, not a decoded body.** The HTTP boundary and the schema boundary are
the same line, so one method crosses both. The reason is narrower than tidiness: `Response.json()`
is typed `any`, not `unknown` — `const leaked: number = await response.json()` compiles silently
under `strict`. Handing that value straight to `parseDeck(input: unknown)` absorbs it structurally,
by a signature that already exists. The alternative — returning the decoded body and letting
`main.ts` call `parseDeck` — contains the same `any` only through a `Promise<unknown>` return
annotation, and deleting that annotation would let `any` flow through the whole pipeline without a
single compiler complaint. A load-bearing annotation that looks decorative is a bad thing to depend
on.

**The program's one outward edge is an interface (X5).** `DeckSource` has three implementations and
one of them is a decorator — a retry, wrapping another source — so `main.ts` composes the policy for
a run out of constructor calls rather than out of branches inside a fetch. Three things are worth
defending about it:

- **It went where the I/O already was, and nowhere else.** X5 was planned to put a second interface
  on the other edge — an `Actor` answering hit-or-stand — and that half was built and removed. The
  reason is worth keeping: a decision seam has exactly one honest implementation in this program, the
  person at the terminal, and an interface over one implementation is a diagram rather than a design.
  The round remains a resumable value that `main.ts` drives, which is what F2 chose and what an
  `Actor` would have quietly started to undo.
- **The timeout is not a decorator, and could not be.** A retry composes because it is made of whole
  calls. A timeout has to reach the `fetch` holding the socket, and giving a decorator that reach
  means putting an `AbortSignal` into `DeckSource`, where the other implementations have no use for
  one. The part that composes is composed; the rest stays with whoever makes the request.
- **The usual argument for an interface at an I/O boundary is testability, and this branch has no
  tests.** `FixedDeckSource` earns its place another way — it makes a run reproducible from the
  command line, which the program could not do before, because the endpoint reshuffles every call.
  The testability half of the argument is on credit until the suite comes back.

**`main.ts` sets `process.exitCode` rather than calling `process.exit()`.** Writes to stdout are
asynchronous when it is a pipe or a file, and `process.exit()` tears the process down without
waiting for a queued write to drain — truncated output, visible only once someone pipes it. Setting
the code lets Node exit on its own. The usual objection is that a lingering socket then hangs the
CLI; measured, a keep-alive connection to a local `node:http` server does delay exit by ~3s, but the
live sandbox endpoint exits cleanly in ~0.3s. The risk `process.exit()` guards against does not
exist here; the one it creates does. If a lingering socket ever appears, the fix is a `connection:
close` header, not `process.exit()`.

**Immutability is `readonly`, not `Object.freeze`.** *(`backlog-exploration` only.)* Every field of
every type in `src/` is `readonly`, and every array that crosses a signature is a `readonly T[]`.
The rule it replaces was prose: three separate comments — in `settleBets`, `hit` and `dealerPlays` —
each said a version of *"a new array rather than an update in place, because the caller is still
holding what they passed in"*, and each described a discipline a later edit could quietly break.
`readonly` turns all three into compile errors and the comments into one sentence apiece.

Two limits, stated because they are the first thing a reviewer should ask about. `readonly` is
erased with the rest of the types, so it constrains this codebase and not a JavaScript caller
reaching in from outside; `Object.freeze` is the runtime version of the same claim and is
deliberately not used, because every caller is in this repo — the compiler is the right place to
catch this, and freezing would cost a call per allocation to defend against nobody. And `readonly
T[]` is *shallow*: it freezes the array, not the cards in it. That is why `Card` is declared as
`Readonly<z.infer<typeof CardSchema>>` at the schema, rather than wrapped at each use.

The cost is that assignability runs one way — a `Card[]` is a `readonly Card[]`, never the reverse.
Arrays built with `push` stay mutable locals and widen on the way out, which is the shape to expect
where it still applies: `parseDeck` in `card.ts`, at the schema boundary. It used to apply to hands
too — `dealerPlays` was the one function that had to copy in order to get a mutable array back, and
was already copying for correctness. X4 removed that: `Hand.add` returns the next hand, so the deal
and the dealer's loop reassign a binding instead of pushing onto an array, and the copy is fused into
the operation the way `DeckCursor.draw` already fused it into a draw.

**`src/` carries no comments (X6).** *(`backlog-exploration` only.)* Every comment in every
`src/*.ts` file was removed in the last session: 2176 lines became 799, and nearly all of the 1377
that went were prose. The reasoning did not go anywhere — it is in this document, in
`docs/TASKS.md`'s session records, and unchanged on `main`, which is the frozen submission and still
carries all of it.

The honest accounting, since this reverses a rule the repo states elsewhere:

- **What it costs is locality.** An argument standing next to the code it governs is read by
  whoever is standing there; the same argument in a document is read by whoever goes looking. That
  is a real loss and no amount of cross-referencing quite repairs it. The requirement map above is
  the part of it that was cheapest to rebuild, and is the only part that was rebuilt.
- **What it buys is that the code is now visible.** `game.ts` was 659 lines of which 449 were
  comment; it is 205 lines now, and the whole of the round — deal, turn, dealer, settle — fits on
  two screens. Several of the deleted paragraphs argued for constructs whose *point* was that the
  compiler now states the rule, which made them the second copy of a claim the code already makes.
- **It is a branch decision, not a general one.** `main` is a graded artefact read once by somebody
  with no context; this branch is a workshop read repeatedly by the person who wrote it. The two
  want different densities, and only one of them is being submitted.

**Unreachable branches are handled, not asserted.** Two of them, and neither is dead code by
accident. `parseDeck` in `card.ts` checks `result.error.issues.at(0)` for `undefined` — a failed Zod
parse always carries at least one issue, but `noUncheckedIndexedAccess` types it as optional and the
alternative is a `!` that puts the invariant back into prose. `activePlayer` in `game.ts` does the
same for `players.at(active)`: `game.ts` never builds a turn past the last seat, and no type on that
field can say so. Both throw rather than silently proceeding. The third of the family is
`assertNever` in `table.ts`, which is the same idea with the compiler doing the checking.

**A `for` loop rather than a `reduce`, in `hand.ts`.** In the author's words, kept from the comment
that used to sit on `score`: *"I originally had a reduce function in here but I replaced with a for
loop as it's closer to my latest commercial experience which is in Go. I have mostly done this for
the purpose of the interview as it's something I know — but otherwise, in the job, I would have no
problem with more declarative-style programming."*

## Testing strategy

> **Not in force on this branch.** `backlog-exploration` has no tests — the whole tier was removed
> so that the only gate is `npm run typecheck`, and several of its sessions are about moving a check
> out of a test and into the type system. The section below describes the submission on `main`,
> where the suite and `docs/AUDIT.md` still live. It is kept because the *reasoning* — why the split
> falls on network egress, why the pure core is trivial to test at all — is what the design is for,
> and because the tests are one `git checkout main -- src` away.

Node's built-in runner (`node --test`) throughout. Test names cite the R or A they cover, so a
failure names the rule it broke.

Three tiers, split by what each can prove and what each costs to run:

| Tier | Location | Command | Network |
|---|---|---|---|
| Unit | `src/*.test.ts` | `npm test` | none |
| Integration | `src/deck-source.test.ts`, `src/main.test.ts` | `npm test` | loopback only |
| E2E | `e2e/blackjack.test.ts` | `npm run test:e2e` | real |

`npm test` stays hermetic — it passes offline, on a plane, in CI without egress. Verified by running
the suite in a network namespace with nothing but loopback up: 134 tests, all passing. E2E is a
separate command precisely so a network outage never looks like a broken game.

**Why the integration tier shares `npm test` rather than having its own script.** The split that
earns a separate command is *network egress*, not test style: one command for everything that runs
offline, one for everything that needs the internet. That distinction has consequences — it decides
what CI can run without credentials or a proxy. "Unit versus integration" is a taxonomy nothing acts
on, and a `test:integration` target would name it without changing what anyone runs. Either file can
already be run alone with `node --test src/deck-source.test.ts` when diagnosing. Splitting by
directory instead was considered and rejected: it would move `deck-source.test.ts` away from
`deck-source.ts`, breaking a co-location convention every other test in the repo follows. (Node
offers no file-level exclude flag — only `--test-name-pattern` and `--test-skip-pattern`, which
match test *names* — so a co-located split would have to couple an npm script to a `describe`
title.)

### Unit — the pure core

The bulk of the suite, and where the rules are actually proven. No I/O, no mocks, no fixtures beyond
plain arrays.

| Module | What is tested |
|---|---|
| `card.ts` | Value of every rank (R5, A1). Suit and rank formatting (R14, A11). `parseDeck` rejecting bad JSON, unknown suits, unknown values, non-arrays (R4, A9). |
| `hand.ts` | Scoring including the `A,A` = 22 case (A1). Blackjack only on two cards (R7). Bust boundary at exactly 21 versus 22. |
| `game.ts` | Every winner branch: both blackjack → dealer (R8), each one-sided blackjack (A4), player bust (R11), dealer bust (R13), dealer exceeding the player (R13). Player standing at 17+ without drawing (R10). Dealer not playing after a player bust (R12, A7). The A13 already-bust-at-two-cards cases. Deck exhaustion raising (A8). |
| `render.ts` | **The golden test**: reproduce the spec's example output byte-for-byte from a constructed `RoundResult`. Plus the busted-score-uncapped case (A6) and `Winner: Dealer` (A12). |
| `cli.ts` | Default URL with no arguments (R2). Supplied URL (R1). Supplied name, default name (A3). A lone argument read as the URL, never as the name — the combination positional arguments cannot express. |

The golden test is the one that matters most. Asserting *"the output contains the winner"* passes
against a dozen wrong formats; asserting the exact bytes of their published example is the only
check that proves R14 and R15 compliance.

### Integration — `deck-source.ts` against a local server

A `node:http` server on an ephemeral port (`listen(0, "127.0.0.1")`), started once per file and torn
down after. Each test sets the reply it wants and calls `fetchDeck` against the real address, so the
request crosses a real socket and nothing about the call is simulated. Asking the OS for the port
rather than fixing one keeps the suite runnable on a machine already using it.

Covers: a well-formed deck returning parsed cards; the requested path arriving as given; an empty
deck; four non-200 statuses; a 200 whose body is not JSON; a host that is not listening; a URL that
is not a URL; and the message naming both the cause and the URL. Plus a fifth kind of case — a body
that arrives intact but is not a deck — asserting that `parseDeck`'s `DeckParseError` reaches the
caller unchanged rather than being swallowed or rewrapped as a fetch failure. That one is a
propagation test; what counts as a malformed deck stays `card.test.ts`'s question.

Still hermetic: loopback is the only interface it needs. Two details worth keeping, both learned by
measurement — an unreachable host must be a port that was bound and released, because a hardcoded
one may be in use and a low one like `127.0.0.1:1` is rejected as `bad port` before any connection is
attempted, passing the test for the wrong reason; and `node:test` runs tests within a file strictly
sequentially, which is what makes one shared server with a per-test reply safe.

### Integration — `main.ts` as a process, against the same kind of server

The same loopback server, one tier up: `src/main.test.ts` spawns `node src/main.ts` and points it at
a deck the test wrote. Five runs — the spec's own deck end to end, the same deck with the player's
name left to its default, and one per error class that can reach the program's catch block.

**This reverses an earlier decision, and half of that decision was right.** The original position was
that a unit test of `main.ts` would have to fake `process` and would then prove only that the fake
was called. That still holds, and nothing here fakes `process`: the program is spawned, so the argv
is a real argv, the exit code a real exit code, and the asserted bytes are the bytes a user sees. The
part that was wrong was the conclusion — that the entry point therefore belonged to the E2E tier
alone. Three things turned out to be provable offline and were being proven nowhere:

- **A8 had never reached `main.ts`'s catch block in any tier.** `game.test.ts` proves
  `DeckExhaustedError` is *raised*; the E2E tier proves 52 real cards never raise it. Neither says
  what the program does when it is raised, and a short deck served on loopback settles it.
- **A9 was proven at process level for one failure mode out of three.** The E2E tier uses an
  unresolvable host. A body that arrived and was not a deck, and an HTTP error status, both reached
  stderr for the first time here.
- **A10's single trailing newline depended on egress.** The `console.log`-would-double-it bug the
  code warns about in a comment was caught only by the E2E regex — in the CI job that is allowed to
  fail. It is now caught by a byte-for-byte assertion in the gating one.

**Why the golden test is duplicated here, when `render.test.ts` refuses to make it.** That refusal
(below) is an argument about fault localisation *inside one module*: a render test that played a
round would fail identically whether the scoring or the formatting broke. It holds, and that file
still imports no runtime value from `game.ts`. The process-level version is a different claim — that
the rules, the formatter and the wiring between them agree on one deck — and its localisation
argument runs the other way: with every module beneath it independently proven, this test going red
while they stay green means the *wiring* is wrong, which is the one fault nothing else can see.
Measured by mutation: transposing `playRound`'s two arguments, swapping `process.stdout.write` for
`console.log`, deleting `process.exitCode = 1`, and slicing `process.argv` at 1 instead of 2 each
turned `npm test` red, and before this file existed all four passed it.

**Cost, and why it is worth paying.** A spawn is ~200ms against ~1ms for an in-process test, taking
the offline suite from 0.3s to 1.1s. The alternative that would have avoided it — exporting
`run(argv, stdout, stderr)` from `main.ts` and calling it with string sinks — was rejected twice
over: it changes production code to suit a test, and it does not even close the gap, because
`process.argv.slice(2)`, the stream arguments and the `exitCode` assignment would all still sit in an
untested shim. That shim is precisely where the four mutations above live.

### E2E — against the live sandbox endpoint

Hits `https://sandbox.getunleash.io/blackjack/shuffle` for real. The deck is randomised per call, so
these assert what is *stable* rather than a specific outcome:

- **`parseDeck` accepts the real response.** The highest-value assertion in the repo: it proves the
  card schema in R4 matches what the endpoint actually sends, rather than matching my reading of
  the spec. Every unit test in the suite is built on fixtures I wrote myself — this is the only
  check that those fixtures resemble reality.
- **The deck is 52 cards with none repeated.** `parseDeck` accepts any list of well-formed cards, so
  "is this a deck" is a claim about the list rather than about its members, and this is the only
  place it is made. It is what would catch jokers, a duplicate, or a truncated response.
- **The CLI end to end produces R15's exact shape** — `Winner:` line, blank line, two participant
  lines, trailing newline — verified by regex against the real process output.
- **The printed score is the total of the printed hand.** The claim `render.test.ts` deliberately
  does not make (see below): the formatter is proven against hand-built results and the arithmetic
  against hand-built hands, so nothing below this tier proves the two agree on a round nobody
  arranged.
- **A deck it cannot fetch exits non-zero with an empty stdout** (A9). Specifically an unresolvable
  host, which is the one failure mode the integration tier above cannot stage — a server on loopback
  has to be listening to answer at all.

These are the tests that would catch the endpoint returning jokers, lowercase suits, numeric values
instead of strings, or a deck of a different size. No amount of unit testing can.

**One file, not one per module.** Every other test file sits beside the module it covers, because it
covers one module. An end-to-end test covers the seams *between* modules, so there is nothing for it
to sit beside; splitting it would mean inventing a taxonomy for tests that exist precisely to ignore
module boundaries. The two `describe` blocks — the endpoint, and the program — carry the structure
instead.

**One live fetch for the endpoint block, shared by its assertions.** A fresh shuffle per test would
cost three more requests against someone else's sandbox to learn nothing extra: the questions asked
are about any deck it serves, not about a particular one. `node:test` runs tests within a file
sequentially, which is what makes one `before` hook safe here — the same property the integration
tier relies on for its shared server.

**The program is spawned, not imported** — here and in `main.test.ts`, for the same reason. `main.ts`
runs its work at module scope and communicates through `process.exitCode`, stdout and stderr, so
importing it would prove nothing about the three things worth proving. Both files spawn
`process.execPath` and read all three back. `spawn` rather than `execFile` because a non-zero exit is
*data* in these tests, and `execFile` reports it by rejecting with an error whose `code` is typed as
both a string and a number; `close` gives `number | null` and needs no unpicking.

The two `runCli` helpers are near-identical and stay separate, on the convention every builder in the
suite follows: test files restate what they need rather than importing it from each other. A shared
helper would also couple the tier that must keep running offline to the one that must not.

**The constants are restated locally, not imported.** The sandbox URL, the default player name and
the rank values are all written out again in the E2E file. `cli.test.ts` already does this and gives
the reason — comparing against the exported constant asserts that a value equals itself — and it
binds harder here: this tier exists to check the program against the brief, so importing the
program's own answer would make the test agree by construction. The rank table is the sharpest case.
Scoring the printed hand with `cardValue` would compare the program's arithmetic with itself; a
second, independent statement of R5 in the test is the only version of that check that can fail.
