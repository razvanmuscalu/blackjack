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
| `src/round.ts` | `LiveRound` and `SettledRound`, the two states a round can be in (X7), and the `Identity`/`Player`/`SettledPlayer`/`RoundResult` types they produce — turn order and nothing else, since Y1 | pure |
| `src/deck.ts` | `DeckCursor` and `DeckExhaustedError` (Y1) — a position in a dealt deck | pure |
| `src/dealer.ts` | `Dealer`, `DealerUpcard`, `DEALER_NAME` (Y1) — who the dealer is, when they stop drawing, and what they show | pure |
| `src/outcome.ts` | `Outcome` and `decideOutcome` (Y1) — the comparison rules, over two hands | pure |
| `src/render.ts` | `renderResult` | pure |
| `src/cli.ts` | `parseArgs` | pure |
| `src/table.ts` | `Seat`, `House`, and the `Table` class that owns the seats (X7) — chips across rounds (F6) | pure |
| `src/non-empty.ts` | `NonEmptyArray<T>`, `mapNonEmpty` (X2) — the active player's guarantee too, since X7 | pure |
| `src/deck-source.ts` | `DeckSource` and its three implementations — the one network call (X5) | **I/O** |
| `src/main.ts` | wiring, stderr, exit codes | **I/O** |

Ten of twelve modules are pure. Data flows one way and never loops back:

```
argv → parseArgs → DeckSource → parseDeck → LiveRound.deal → renderResult → stdout
       (cli)       (deck-source) (card)      (round)          (render)      (main)
```

`deck.ts` and `deck-source.ts` are neighbours with different jobs, and the names are close enough to
say which is which: `deck-source.ts` is *where a deck comes from*, `deck.ts` is *where you are in
one*.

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
| `round.ts` — `LiveRound.deal`, `dealTo`, `dealToEach` | R6, F5 (round the table, not down it), F8 |
| `round.ts` — `LiveRound.deal`'s early settle | R7, R8, A4 |
| `round.ts` — `LiveRound.apply`, `#hit`, `#advance` | R10, R11, R12, F8 (a bust advances the seat) |
| `round.ts` — `#dealerPlays` | R12 (the dealer's turn comes after every seat has acted) |
| `dealer.ts` — `Dealer.playOut`, `DEALER_STANDS_AT` | R13, F3 (stands at 17) |
| `dealer.ts` — `Dealer.upcard`, `#hand` | R6 (the hole card), F2 |
| `outcome.ts` — `decideOutcome` | R7, R11, R13, F3, F4, F8 |
| `deck.ts` — `DeckCursor`, `DeckExhaustedError` | A2, A8 |
| `render.ts` — `formatPlayer`, `formatDealerLine`, `renderResult` | R15, A6, A7, A10, F8 |
| `render.ts` — `formatDealerUpcard`, `renderLiveRound` | F2 (invented format), R6, R12, R15 |
| `render.ts` — `renderStandings` | F6 (invented format) |
| `cli.ts` — `parseArgs` | R1, R2, A3, F8 |
| `cli.ts` — `parsePlayerAction`, `parseAnotherRound` | F2, F6 |
| `deck-source.ts` — `HttpDeckSource` | R1, R3, A9, F10 (timeout) |
| `deck-source.ts` — `RetryingDeckSource` | F10 (bounded retry) |
| `deck-source.ts` — `FixedDeckSource`, `fixedDeckIn` | X5's reproducible run; R4 through `parseDeck` |
| `table.ts` — all of it | F6 |
| `main.ts` — the session loop, `HOUSE` | R1, R2, R15, A3, A9, F6 (the stake and starting chips) |
| `non-empty.ts` | no rule — X2's guarantee that a table has a seat, and X7's that a turn has an active player |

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

**Extended by X7 on `backlog-exploration`.** `LiveRound` and `SettledRound` are no longer type
declarations at all — they are classes, and `Round` is the union of the two. The record types above
that they are built from (`Participant`, `RoundResult`, `SettledPlayer`, `Outcome`) are unchanged
and stay plain declarations, for the reason given: nothing validates them.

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

- **`Pick<LiveRound, "dealerUpcard" | "players">` for `LiveTable` (`render.ts`).** `LiveTable` is
  almost exactly that shape, and `Pick` would re-establish in one line the coupling that was
  deliberately cut when `renderLiveRound` stopped taking a whole round. Hiding the dealer made the
  argument easier rather than harder: `Pick<LiveRound, "dealer">` is no longer expressible at all,
  and the member `LiveTable` actually wants — `dealerUpcard` — is the narrowed view rather than the
  round's own state, so writing the three fields out is both the looser coupling and the shorter
  line.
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
the input array untouched, so a test can reuse a deck fixture across cases. On `backlog-exploration` that counter is
`DeckCursor`'s `#drawn` (X1) and the fixture argument is on credit with the rest of the suite; the
bounds check and the untouched input are unchanged.

**The result types are declared in `round.ts`** (`game.ts` before Y1)**.** `Player` and
`RoundResult` live with the function that constructs them rather than in a shared `types.ts`.
`render.ts` and `main.ts` import them from there, which is the honest direction of the dependency:
they consume a round's result, and nothing else in the program produces one. A types module would
add a file that owns no behaviour and that every other module has to depend on.

`src/non-empty.ts` (X2, on `backlog-exploration`) is not that file, and the difference is the test
this decision was really making. It owns behaviour — `mapNonEmpty` is the only way to get a
`NonEmptyArray` through a `map` — and it is named for the one concept it holds rather than for being
a place to put things. Two modules need it, `cli.ts` and `table.ts`, and neither is its natural owner:
`cli.ts` makes the guarantee and `table.ts` spends it. A shared module is the right answer when the
alternative is one of two peers importing from the other in the wrong direction; it is the wrong
answer when it exists so that types can be somewhere.

X7 added a third importer, `game.ts`, and it is the one that justifies the module in retrospect. In
`cli.ts` and `table.ts`, `NonEmptyArray` records a fact about the command line — somebody is sitting
at the table. In `game.ts` it holds the active player as the head of `#remaining`, which makes "there
is always someone whose turn it is" a property of the type rather than a bounds check, and makes the
transition to the dealer's turn the only way to stop having one. A type that started as an argument
guard became the shape of a game rule.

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

**A round is two classes and a union (X7).** `Round` is `LiveRound | SettledRound`, both of them
classes with private constructors, and the entry point is a static: `LiveRound.deal(deck, names)`.
Before X7 the same two states were record types and the operations on them were exported free
functions — `startRound`, `applyPlayerAction`, `activePlayer` — each taking the state as its first
argument and returning the next one. That is a class written out longhand, and `DeckCursor` (X1) and
`Hand` (X4) had already made the same move. Four things are worth defending:

- **One `Round` class would have been a reversal.** The obvious shape is a single class with
  `apply` and a `result`, and it does not survive contact with X3's split: `result` becomes
  `RoundResult | undefined` and `active` becomes optional, so `main.ts` goes back to checking a
  field the compiler used to guarantee. That is the exact trade this branch exists to run in the
  other direction. Two classes keep the union, and the union is the sealing.
- **The discriminator is the class, not a `status` field.** The `status: "player-turn" | "settled"`
  tags are gone; `round instanceof SettledRound` narrows, and the negative branch is a `LiveRound`.
  One representation of one fact instead of two that can drift. The limit is real and worth saying
  out loud in an interview before being asked: `instanceof` narrowing rides on prototype identity,
  so it does not survive a serialisation boundary — a round through `structuredClone`, a cache, or a
  wire would narrow to the wrong arm or to neither. There is no such boundary here; the program is
  one process and a round never outlives it. If F9 ever parks a round between rounds, the tag comes
  back. This is also the other end of X3's finding — that write-up recorded `isSettled`'s `in`-check
  as the disorienting part coming from sealed hierarchies in Java and Scala, and `instanceof` is the
  one place where TypeScript does give that shape back.
- **The private constructor is what forced the static.** TypeScript's `private` is class-scoped, not
  module-scoped, so a free `startRound` sitting next to the class in the same file could not call
  `new LiveRound(...)`. Keeping the constructor private meant moving the factory inside, and a
  union type alias cannot hold a static — there is no `Round.start`. So it lands on one arm and reads
  slightly off: `LiveRound.deal` can return a `SettledRound`, because a dealer blackjack settles the
  round before anyone acts. That awkwardness is the price of the invariant, paid knowingly. (Worth
  noting the constructor modifier is erasable, unlike the parameter properties `erasableSyntaxOnly`
  rejects — `private constructor` is a type-level modifier, `constructor(private x: T)` is a runtime
  assignment TypeScript would have to synthesise.)
- **What it bought, concretely — and it took two attempts, which is the useful part.** The first
  shape kept `players` and `#seat` and *added* the resolved `active` alongside them, because
  `#advance` already had to look the player up and could hand the value to the constructor instead
  of discarding it. That deleted `activePlayer`'s throw (see *Unreachable branches* above) at the
  price of a constructor taking two parameters that had to agree: `seat: 1, active: Bjorn` when
  `players[1]` is Astrid typechecks, and would prompt one seat while playing another's cards. A
  private constructor *contains* that — one caller, four lines away, same class — but containment is
  not elimination, and this branch's whole test is that a compiler check beats a careful caller.

  The second shape stops storing an index at all. `LiveRound` holds `#acted` (seats that have
  finished) and `#remaining: NonEmptyArray<Participant>` (the active player, then those still to
  act); `active` is `#remaining[0]`, a `Participant` rather than `Participant | undefined` because a
  literal index into `readonly [T, ...T[]]` is exempt from `noUncheckedIndexedAccess`. There is no
  index to be wrong, no second copy of the active player to disagree, and no `players.with()`. The
  check in `#advance` also changes character: it is no longer a bounds test written by choice, it is
  the only way to obtain a `NonEmptyArray<Participant>` from a possibly-empty one, and deleting it
  fails to compile.

  Why not derive `active` in the constructor the way `Hand` derives `score`? Because the derivation
  is `players.at(seat)`, which can be `undefined`, and when it is, the right answer is not a broken
  turn but *a different class* — the dealer plays, and that is a `SettledRound`. A constructor cannot
  return a different class, so the decision has to happen before construction. That is the general
  shape of why some constructors here are private and `Hand`'s is not.

- **The private constructor survives the second shape, on one invariant instead of two.** What went:
  the seat-versus-active agreement. What stays: `#cursor` must be positioned past every card already
  in a hand, which no type says and which `DeckCursor`'s public constructor makes reachable — a
  caller could pair dealt hands with a cursor at zero and the next `hit` would deal a duplicate card,
  silently. What is weakened rather than gone: `#acted` and `#remaining` should be disjoint and in
  seat order. Any pair is representable, so this is not zero — but a duplicate renders visibly twice
  instead of quietly mis-attributing a card, which is a different class of failure from the index
  bug and a much easier one to notice.

**`Table` owns the seats, and the rules cannot learn about money (X7).** `openTable`, `settleBets`
and `tableIsOpen` became `Table.open`, `Table.settle` and `Table.isOpen`, over a private
`NonEmptyArray<Seat>`. Two arguments, one of which is really a rescue:

- **The rule about money had lost its home.** `table.ts` used to carry a comment — *"no rule of
  blackjack reads a chip count, so `game.ts` does not learn about money"* — and X6 deleted it with
  the rest, leaving it quoted only in `BACKLOG.md`'s F7 and `TASKS.md`'s X4, neither of which is
  where a reader would look for it. X7 turns it into structure rather than restoring the sentence:
  `table.ts` imports `RoundResult` and `Outcome` from the rules, the rules import nothing from
  `table.ts`, and the arrow is one-way because the seats live on this side of it. F7 (double down) is
  still the first rule that would make it be re-argued, since a double is a bet decision taken inside
  a turn.

  *Y1 sharpened the import rather than changing the direction.* `RoundResult` now comes from
  `round.ts` and `Outcome` from `outcome.ts`, so the two things `table.ts` needs arrive from the two
  modules that own them instead of from one module that owned everything. The claim it makes is
  narrower and therefore stronger: the wagering layer depends on *who played and how it came out*,
  not on the round's machinery.
- **The non-emptiness stops being re-threaded.** With a private constructor, `NonEmptyArray<Seat>` is
  a fact about a `Table` rather than a type every signature between `parseArgs` and `isOpen` has to
  carry. `Table.names` is the visible win: `main.ts` used to write `seats.map(seat => seat.name)`,
  which silently degrades to `string[]` one call short of the deal. Routing it through `mapNonEmpty`
  keeps the guarantee, which is what `non-empty.ts` was built for.

  *Y2 deleted the getter, and that is not a reversal of this argument.* Once `LiveRound.deal` takes
  entrants rather than names, `main.ts` writes `LiveRound.deal(deck, table.seats)` — no `.map` at the
  call site, so there is no longer a projection to degrade. The guarantee this bullet protects moved
  from being *re-established* by `mapNonEmpty` to never being *dismantled*, which is the stronger
  version of it. `NonEmptyArray<Seat>` remains a fact about a `Table`.

- **The rules are injected, because otherwise the class is lying about its name.** The first version
  of `Table` kept `STAKE = 10` and `STARTING_CHIPS = 100` as module consts, and the argument for that
  was about namespacing — a `static readonly Table.STAKE` is a class used as a namespace, which is
  not a check the compiler makes. That argument was answering the wrong question. The problem was
  never where to *put* the constants, it was that a class called `Table` silently decided what a
  table costs: `Table` might as well have been called `OneHundredStakeTable`. `STARTING_CHIPS` was
  the mild case, read once at construction; `STAKE` was the real one, read by `payout` and `isOpen`,
  so it was in the behaviour rather than the initial state and no amount of moving construction to
  the caller would have shifted it.

  So both became one `House` — `{ stake, startingChips }` — passed to `Table.open` and stored on the
  table. `table.ts` now contains no numbers. Three things are worth defending about the shape:

  - **`House` is a type, not a class.** Two numbers and no behaviour; a class would be the ceremony
    this branch keeps rejecting. It is declared in `table.ts` beside `Seat`, for the reason given
    above — types live with what consumes them, not in a shared types module.
  - **The default lives in `main.ts`**, next to `DECK_TIMEOUT_MS`, `DECK_ATTEMPTS` and
    `DECK_RETRY_DELAY_MS`, because it is the same category of thing: a policy for one run, composed
    at the edge. Leaving the default in `table.ts` would have put the numbers back exactly where the
    objection found them. It is written `const HOUSE: House = { … }` rather than with `satisfies` —
    nothing needs the literal types `10` and `100` preserved, only the shape checked, which is the
    case X6's entry describes as the annotation's.
  - **The house is stored, not passed per call.** `settle(result, house)` and `isOpen(house)` would
    have worked and would have left `Table` holding only seats — but they would also have allowed
    round three to run at a different stake from round one. Storing it at `open` and carrying it
    through every `settle` makes the rules fixed for a session by construction. That is the one
    structurally load-bearing part of this change; the rest is honesty about what the class is.

  What it does not do is make the stake configurable from the command line. That would be new
  `parseArgs` surface and new failure modes for a knob nothing has asked for; what this buys is that
  adding it later is a small change rather than a reshape.

The honest limit of the whole edit was that `settle` still paired seats to players by array index and
still carried the `undefined` branch X2 left there. **Y2 closed it** — see *A seat and a participant
share an identity, not a position* below. The prediction here was that closing it meant threading
`NonEmptyArray` through `game.ts`; that turned out to be the wrong shape of fix, and the right one
threads an identity instead and leaves the array types alone.

**The dealer's hole card is unreachable during a live round.** *(`backlog-exploration` only.)*
`LiveRound` holds the dealer as `#dealer` and exposes only a `dealerUpcard` getter returning
`{ name, shown, hidden }` — the name, the cards the player may see, and a count of the ones they may
not. `render.ts` is never handed the full hand, so `formatDealerUpcard` cannot leak the hole card or
the true score even by accident.

Before this, `dealer` was a public `readonly Participant` and the masking lived entirely in
`formatDealerUpcard`, which printed `??` for every card after the first and `?` for the score. That
made *the player must not see the hole card* — R6's requirement, and the one rule of the game that is
about concealment — a convention the renderer observed rather than a property the type had. A second
renderer, a debug print, or a future stats feature would have got the secret for free. This is the
selection test of the branch applied to encapsulation rather than to a language feature: the
paragraph that used to explain the convention is now a compile error instead.

Three details worth defending:

- **`shown` and `hidden` are derived with `slice`, so nothing throws.** `hand.cards.slice(0, 1)` and
  `hand.cards.slice(1).length` are total on a `readonly Card[]`; reading `cards[0]` instead would be
  `Card | undefined` under `noUncheckedIndexedAccess` and would need a branch that cannot fire. The
  alternative considered and rejected was typing `Hand`'s cards as `NonEmptyArray<Card>`, which is a
  true statement about a dealt hand but forces `deal` to split its round-robin into an opening pass
  that *creates* each hand and a loop that adds to it, because `new Hand()` starts empty. Ten lines
  of restructuring to delete a branch that `slice` deletes for free.
- **`hidden` is a count, not a constant.** The renderer still derives how many `??` to print from the
  real hand rather than duplicating `CARDS_PER_HAND` on the far side of the boundary.
- **It is a getter, not a method, and that is load-bearing.** A getter is indistinguishable from a
  property to a reader, so `LiveRound` still satisfies `LiveTable` structurally and
  `renderLiveRound(turn)` compiles with no annotation. A method would type as a function-valued
  property, `LiveTable` would have to declare a callback into the round, and X7's structural-typing
  finding would have been spent to buy nothing.

**Y1 moved this guarantee down a level, and that is what earned `Dealer` its class.** The masking
above was a property of `LiveRound`: the round held a `Participant` privately and chose to publish
only part of it. True while nobody else holds a dealer — but *the round* was the thing keeping the
secret, and concealment is not a fact about turn order. `Dealer` now holds `#hand`, publishes
`upcard`, and has exactly one exit: `playOut(cursor)` returns the full `Hand`, after drawing to 17.
So the only way to see the dealer's cards is to play the dealer's turn, which is precisely the moment
R6 stops applying. `LiveRound`'s `#dealer` privacy stays as a second lock rather than the only one.

This is the pair of decisions in Y1 worth being able to say in one breath, because they look
contradictory and are not. `Participant` was **declined** a class in the same session, on the grounds
that wrapping a `Hand` in an object whose every method forwards buys nothing. `Dealer` wraps a `Hand`
and forwards `isBlackjack()` — and gets the class anyway, because it does something `Participant`
never does: it **withholds**. The test is not *does this type have behaviour*, it is *does this type
have something to defend*. A `#` field is the only thing in TypeScript that genuinely cannot be
reached from outside, so a type whose whole job is concealment is exactly the case where a class is
the mechanism and not the decoration.

**`PlayerTurn` was renamed to `LiveRound`.** *(`backlog-exploration` only.)* The old name described a
move; the object is a round — it holds the dealer, every player and the cursor, and it outlives each
seat's action. Three things read wrong because of it: `Round = PlayerTurn | SettledRound` was a union
of a phase and a noun-plus-state rather than one noun in two states; `PlayerTurn.deal(...)` had a
turn dealing a round, and could return a `SettledRound`; and `askUntilSettled`'s parameter was
immediately reassigned across seats, outliving the thing its type was named after. `Live` was already
this codebase's word for the state, in `render.ts`'s `LiveTable`. `renderPlayerTurn` became
`renderLiveRound` with it, pairing with `renderResult`: one renderer per round state.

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

**Unreachable branches are handled, not asserted.** One of them, and it is not dead code by
accident. `parseDeck` in `card.ts` checks `result.error.issues.at(0)` for `undefined` — a failed Zod
parse always carries at least one issue, but `noUncheckedIndexedAccess` types it as optional and the
alternative is a `!` that puts the invariant back into prose. It throws rather than silently
proceeding. The other of the family is `assertNever` in `table.ts`, which is the same idea with the
compiler doing the checking.

*(X7, `backlog-exploration`.)* There were two, and the second is worth recording because of how it
went. `activePlayer` in `game.ts` did the same `players.at(seat)` check, on the grounds that
`game.ts` never builds a turn past the last seat and no type on that field could say so. That was
true of a turn whose active seat was a number. X7 made it a `Participant`, so the branch is not
handled better — it does not exist. The pattern generalises: an unreachable branch is often a
signal that a value was reduced to an index somewhere upstream and has to be looked up again.

X7 then demonstrated the second half of that sentence on itself. Holding the resolved `Participant`
*beside* the index removed the branch but left the two able to disagree; removing the index — the
active player is now the head of a `NonEmptyArray` — is what removed the possibility. Stop
re-deriving the value, then stop having the index.

**A `for` loop rather than a `reduce`, in `hand.ts`.** In the author's words, kept from the comment
that used to sit on `score`: *"I originally had a reduce function in here but I replaced with a for
loop as it's closer to my latest commercial experience which is in Go. I have mostly done this for
the purpose of the interview as it's something I know — but otherwise, in the job, I would have no
problem with more declarative-style programming."*

*(Y1 applied the same preference to `dealToEach`, which had the same choice to make: a fold over the
dealing passes, or a loop with a local accumulator. It is a loop, for the reason above.)*

**`game.ts` was a name for "everything not yet placed" (Y1).** *(`backlog-exploration` only.)* At 216
lines it held four responsibilities — the initial deal, turn order, the dealer's play, and the
outcome decision — plus the deck cursor and its error, which belong to none of them. The name never
said what was in it, and a file whose name is a category rather than a subject will accept anything.
It became four, and the test applied to each was *can this be read alone and understood as one rule?*

- **`deck.ts`** takes `DeckCursor` and `DeckExhaustedError`. A position in a dealt deck is not a rule
  of the round; it sits between `card.ts` and the round exactly where `deck-source.ts` sits beside
  it. This also puts the error back with its kin: `DeckParseError` lives in the module that throws
  it and so does `DeckFetchError`, and now so does this one.
- **`outcome.ts`** takes `Outcome` and `decideOutcome`, and the signature narrowed on the way:
  `(player: Hand, dealer: Hand)` rather than two `Participant`s. That is the real gain and it is not
  "smaller file" — **these rules were reading a field they do not use.** Nothing about comparing two
  totals depends on whose they are, and the file now imports `hand.ts` and nothing else. Someone
  auditing R7–R11 can read it without meeting a single other concept.
- **`dealer.ts`** takes the draw-to-17 loop, `DEALER_STANDS_AT`, `DEALER_NAME` and the upcard. It is
  the seam that had to be argued rather than assumed, and the argument is under *the dealer's hole
  card* above. One side-effect worth naming: `DEALER_STANDS_AT` is no longer exported by anything.
  It had been a round-visible constant that only the dealer's own loop ever read.
- **`round.ts`** keeps what is left, which is turn order and the types the round produces — and
  which is now what the file is called.

*The risk, stated because it is real:* four files out of 216 lines is a plausible over-split, and the
honest check is per file rather than in aggregate. Each of the three new ones answers the read-alone
test with a sentence; `round.ts` is the one that would have failed it before and passes now. A fifth
seam was available — pulling `Participant`/`SettledPlayer`/`RoundResult` into a `participant.ts` —
and was declined, because it would be a file of types owning no behaviour, which *The result types
are declared in `round.ts`* already rejects.

*The seam inside `outcome.ts` that was declined:* `TASKS.md` proposed it take the settling helpers
(`withOutcome`, `allLose`) as well. They build a `SettledPlayer`, which is a round type, so
`outcome.ts` would import types from `round.ts` while `round.ts` imported values back — values along
one arrow, types along the other. Go makes that a compile error outright; TypeScript allows it, and
`verbatimModuleSyntax` even erases the type-only half at runtime so nothing would break. It was
declined anyway, because `CLASS-DIAGRAM.md` claims *"the arrows never cycle"* and that document is
now the thing this series of tasks is measured against. A cycle the compiler tolerates is still a
cycle in the drawing.

**`Participant` is a record, and that is a decision rather than an omission (Y1).**
*(`backlog-exploration` only.)* The audit's question was *promote these to classes, or accept them as
DTOs deliberately* — and the answer is accept, with the constructor functions (`participant`,
`withOutcome`) remaining the only way one is built and living beside the type they build. Three
reasons, and the second is the one a Java reflex gets wrong about TypeScript:

- **It already is a record.** `type Participant = { readonly name: string; readonly hand: Hand }` is
  the same artefact as Java's `record Participant(String name, Hand hand)` or Go's
  `type Participant struct { … }` — same fields, same immutability, same compile-time check. The
  choice was never *typed versus untyped*; it was the Java shape (a record with methods) against the
  Go shape (a struct plus module-level functions). A struct with package-level functions is a design,
  not the absence of one.
- **A TypeScript class is structurally typed too, unless it has a `#` field.** `class Participant {
  readonly name: string; readonly hand: Hand }` still accepts `{ name, hand }`, because TypeScript
  compares shapes rather than declarations. So promoting buys **no** nominal identity — no
  "you cannot fake one of these" — without inventing private state the type does not need. This is
  worth knowing cold: it is the single most common wrong assumption carried in from Java, and it is
  why `Dealer` (which does have a `#` field, for a reason) is not the same case.
- **X4's bar.** What earns a class here is *a derived value that could drift* — `Hand` computes
  `score` in its constructor and the two can never disagree. `Participant` has nothing to keep in
  step, so `withCard`, `isBust` and `settle` would each be a one-line forward to `Hand`, and
  "what does this class defend?" would have no answer. `RoundResult`'s invariant is *every player has
  an outcome*, and the type already says that.

*The door this leaves open, deliberately:* Y2 has to decide what a seat's identity is. **Y2 walked
through it and found the sentence that stood here was wrong**, which is worth leaving in place rather
than quietly correcting. It read: *"a `#` field is the only unforgeable thing in the language, so if
that identity needs to be unforgeable, some class will hold it."* That conflates two properties. A
`#` field is the only **nominal** thing in the language; **unforgeability is a runtime property**, and
`Symbol()` has it too — no second call produces an equal value. No class holds the identity, and the
half of the prediction that held is the half that mattered: it is minted by `table.ts` and merely
*carried* by a `Participant`, which did not reopen this decision.

*Vocabulary note, for reading the entries above.* Y2's second pass renamed `Participant` to `Player`
and `Entrant` to `Identity` — see *The dealer is not a player* below. Entries written before it keep
the vocabulary they were written in, the same way `game.ts` still appears in entries that predate
Y1's split. The decision this entry records is unaffected by what the type is called: `Player` is
still a record, for the three reasons above.

**The deal assigns nothing after construction (Y1).** `LiveRound.deal` used to build
`readonly { name, hand: Hand }[]` and reassign `player.hand` once per card — the one lapse in an
otherwise total immutability discipline (*Immutability is `readonly`, not `Object.freeze`* above),
and one the type had to be widened to permit. It is now two functions:

```ts
function dealTo(player: Participant, cursor: DeckCursor): [Participant, DeckCursor]
function dealToEach(players: readonly Participant[], cursor: DeckCursor):
  [readonly Participant[], DeckCursor]
```

and the deal reads as the rule it implements — one card to each player in seat order, then one to
the dealer, twice:

```ts
for (let pass = 0; pass < CARDS_PER_HAND; pass += 1) {
  [players, cursor] = dealToEach(players, cursor);
  [dealer, cursor] = dealer.draw(cursor);
}
```

Two things this was careful about. **Draw order is behaviour** — R3 and F5 send the cards round the
table rather than down it, so any rewrite that reorders the loop changes which card lands where;
sixteen scripted runs were pinned before the change and diffed byte-for-byte after, stdout, stderr
and exit code separately. And **no index was introduced to do it**: the tempting version keeps one
array of hands and writes `hands[seat]`, which reintroduces exactly the lookup X7 spent a session
removing (*Unreachable branches are handled, not asserted*). `dealTo` reuses the existing
`participant` constructor, and `#hit` now calls it too — the deal and a hit were already the same
operation, and only one of them said so.

**A seat and a participant share an identity, not a position (Y2).** *(`backlog-exploration` only.)*
`Table.settle` used to walk its own seats and reach into `result.players` **by array index**, paying
zero and saying nothing on a miss. Two modules agreed on ordering by convention and nothing checked
it. The audit named this; X7 named it too and declined to fix it.

It was wrong in two ways rather than one, and the second is the one that costs money. The silent
`undefined` branch is the obvious half. The other half is that an index cannot detect a
**reordering** at all — and `LiveRound` moves a player from `#remaining` to `#acted` on a stand or a
bust, so seat order was preserved by an argument rather than by a check. A permutation would have
paid the right amounts to the wrong people, in silence, and no amount of bounds-checking an index
would have noticed.

The fix is an identity minted by `table.ts` and carried through the round:

```ts
export type PlayerId = symbol;
export type Identity = { readonly id: PlayerId; readonly name: string };
export type Player = Identity & { readonly hand: Hand };
```

**Why `Identity` exists, rather than an id on `Player` alone.** This is the question to expect,
because the extra declaration looks like ceremony. What `deal` receives must not have a hand. Were
the caller to hand over `Player`s, `deal` would either trust hands it did not create or rebuild them —
and if it rebuilds them, the field it was given was never used. The absent field *is* the guarantee
that the round creates every hand, and it is the same guarantee `deal(deck, names)` used to get for
free from the fact that strings do not have hands. `table.ts` would also have gained **value** imports
of `Hand` and the player constructor, where every import it has today is type-only.

**Why `id` on both, rather than `Seat.id` and `Player.seatId`.** `table.ts` imports `round.ts` and
nothing goes back, so a type declared in `round.ts` may only use vocabulary the rules own — and a seat
is a table concept. Nothing links the two `id` fields by convention either: `PlayerId` is the only
identity type in the program, and the compiler is what relates them.

*The other half of this argument was deleted rather than kept, and the deletion is the point.* The
first version of this entry also argued that `seatId` would force `Player` to split, "because the
dealer has an identity but no seat" — which was true of a `RoundResult` that carried the dealer as a
participant-shaped record. It no longer does; see *The dealer is not a player* below. An argument
that survives only because of a shape you have since removed is not an argument.

**Why a `symbol`, and the two rejections behind it.** Reference identity is what does the work: no
second call to `Symbol()` produces an equal value, so the only way to hold a seat's id is to have
been given it.

- **A class with a `#` field** is the codebase's own precedent for nominal typing (`DeckCursor`).
  Both candidates were written out and compiled side by side rather than compared in prose, and the
  comparison is short. The class is genuinely nominal — an object literal annotated as one is
  rejected, and a `private constructor` keeps minting inside the module — where **any** symbol
  satisfies `type PlayerId = symbol`. That is the whole of the difference, and collecting on it needs
  a *second* identity type for the first to be confused with; this program has one. Everywhere else
  they are equal: neither can be forged into a value that is `===` to a real one, and both are Map
  keys, which is all `settle` asks. Declined for a module and a private constructor bought nothing.
- **A branded primitive** (`string & { __brand }`) **reopens a rejection the X-series recorded as
  closed**, and the reopening is the interesting part. That entry — now only at
  `git show 3dbeafe:docs/TASKS.md` — turned it down because branding "would guard against a bug this
  program does not have". The audit found the bug, so the premise is gone and the conclusion has to
  be re-argued rather than inherited. It survives for a different reason: **a brand is castable**, so
  `"Ivar" as PlayerId` compiles and a forged value can be made *equal* to a real one, which defeats a
  lookup instead of failing it. A fresh `Symbol()` can only ever miss. Branding is documentation
  where a symbol is a mechanism.

**Matching by name was the other real candidate, and it is cheaper.** It needs no new type and no
change outside `table.ts` — but `parseArgs` accepts `Ivar Ivar`, so the name is not a key until
`Table.open` is made to reject duplicates. That is a new assumption in `REQUIREMENTS.md` and a new
user-visible rejection: a rule invented so that an implementation detail could work. `REQUIREMENTS.md`
is **unchanged by this task**, which is the clearest statement of what option 2 bought, and two seats
named `Ivar` still play and are still paid separately.

**The residue, stated rather than dressed up.** This makes the wrong pairing *detected*, not
unconstructible. Two independently built lists cannot be made to correspond by a type — there is no
compile-time claim that a seat's id appears in the result, and a scratch file compiled the proof of
it: `table.settle(someoneElsesRound)` type-checks. So `settle` checks rather than trusts, under
`card.ts`'s phrase *handled rather than asserted*, and it is a bijection or a throw:

- **A seat the round returned no outcome for.** Checked per seat, so the message names the seat.
- **More settled players than seats** — someone played and would be paid nothing. Checked *after* the
  per-seat pass rather than before it, because a count check placed first catches a *dropped* player
  and reports it as the opposite failure.

**Both throw a plain `Error`, and the first draft of this got it wrong.** That draft gave them a
`SettlementError` class with a `SettlementFailure` reason union, on the grounds of consistency with
`DeckParseError` and `DeckFetchError`. It contradicted the paragraph directly above it. The reason
this codebase gives an error a reason union is written down — *"the tests do need to tell the failures
apart, and asserting on message substrings couples the suite to prose"* — and **this branch deleted
the suite**. Nothing reads the reason: not a test, not `main.ts`, which prints `.message` and exits.
A union nothing consumes is documentation, which is the exact ground the branded primitive was
rejected on four paragraphs earlier. Same test, and it has to be answered the same way both times.

What is left is the shape `table.ts` already had for an invariant that holds by construction:
`assertNever` throws a plain `Error` a few lines below. These are not typed failures a caller might
branch on; they are checks that a correspondence held. `DeckExhaustedError` keeps its class for the
reason it always had — A8 is a documented assumption about input that arrives from outside.

Both branches are unreachable from the CLI today, and both were **run** rather than argued:
`#dealerPlays` was temporarily made to drop a player and then to settle each one twice, and each
produced its message on stderr with exit 1 and an empty stdout, where the old code paid zero and
printed a standings table.

**The cost.** A `symbol` does not survive JSON or `structuredClone`. Nothing here serialises a
`RoundResult`, and if anything ever did — a round settled by another process — that is the one case
where the branded string rejected above would win instead.

*A side-effect worth naming:* `mapNonEmpty`'s `index` argument now has no caller, and was removed. A
position is no longer available to reach for in the one place that used to pair by one.

**The dealer is not a player, and `RoundResult` now says so (Y2, second pass).**
*(`backlog-exploration` only.)* The first version of Y2 left `RoundResult.dealer` typed
`Participant` — the same shape as a seated player, id and all — while the dealer was a `Dealer` class
everywhere else in the program. The same actor was two different things depending on which line you
were reading, and the only reason was convenience: `Dealer` conceals, so `playOut` hands back a bare
`Hand`, and `RoundResult` needed *some* shape for `render.ts` to print a line from, so it borrowed
the one that already existed.

The fix is one field, and it turns on a fact A12 already settled:

```ts
readonly dealerHand: Hand;        // was: readonly dealer: Participant
```

**The dealer's name is a constant.** A12 fixed it as the literal `Dealer` and says *"not
configurable — nothing suggests it should be"*. So the record was carrying one field that varies and
one that cannot, and the one that cannot belongs to `dealer.ts`. `render.ts` — which already imported
from `dealer.ts` for `DealerUpcard` — takes `DEALER_NAME` from there and builds the line in
`formatDealerLine`. The gain is not the field count: **`round.ts` no longer imports `DEALER_NAME` at
all**, so the dealer's name is now read only by the two modules that print a dealer, instead of
travelling through a module with no opinion about names.

Four things fell out of that one change, and the fourth is why it was worth doing:

- **The `Dealer`/`Participant` conflation is gone.** There is exactly one dealer type, and it is the
  class that conceals.
- **`const DEALER` is gone.** It existed only to satisfy a field the dealer had no use for, and it
  had to live in `round.ts` rather than beside `DEALER_NAME`, because `dealer.ts` naming the identity
  type would have drawn the first cycle into the module graph. A constant whose *location* is decided
  by a cycle it would otherwise cause is a constant that should not exist.
- **The dealer stops carrying an `id`.** It never used one; only seats are looked up.
- **`Participant` lost its last non-player consumer, so it could be renamed.**

**The types are now named after states, not roles.** `Entrant`/`Participant`/`SettledPlayer` were
three role nouns that had to be memorised before the pipeline could be read — the objection was
raised as *"the more of these we introduce, the harder it becomes to reason about the program"*, and
it was right about the names without being right about the count. The count is unchanged:

```ts
export type Identity      = { id, name };            // seated, no cards
export type Player        = Identity & { hand };     // dealt
export type SettledPlayer = Player & { outcome };    // finished
```

Each name is now readable off the transition it marks, and each transition is a thing the compiler
enforces: a hand cannot be smuggled into `deal`, and an unsettled player cannot reach `Table.settle`.
The two constructors were renamed to match — `withHand(identity, hand)` beside the existing
`withOutcome(player, outcome)`, so the two state changes read alike. `withHand` rather than the
obvious `player(…)` for a dull reason worth knowing: `dealTo`'s parameter is named `player`, and it
would have shadowed the function.

**This crossed Y2's own scope line, and the reason matters.** The task said *"`render.ts` prints names
and should not need to change — if it does, the identity has been put in the wrong place."* It
changed. But the identity work itself left it untouched, which eighteen byte-identical pinned runs
proved before this pass began; what changed it was a later decision to reshape `RoundResult`. The
test was for identity placement and identity placement passed it. Recording the distinction is the
difference between a scope line that means something and one that gets quietly redefined.

**The retry decorator asks the error, not its type (Y3).** *(`backlog-exploration` only.)*
`RetryingDeckSource` takes any `DeckSource`, and until Y3 the predicate it consulted opened with
`if (!(caught instanceof DeckFetchError)) return false`. So a decorator wearing a general interface
was a decorator for `HttpDeckSource` in particular, and nothing broke only because `FixedDeckSource`
never fails. That is luck, not design, and it was finding 5 of the audit.

The fix is one field. `DeckFetchError` computes `transient` in its constructor — a 429, a 5xx, a
timeout and a dead connection *are* transient, and that is a fact about the failure rather than a
policy about what to do next. `RetryingDeckSource` now asks whatever it caught whether it says so,
and names no error class at all. Four things are worth defending:

- **The exhaustive `switch` survived the move, which was the constraint.** It is now `transientFor`,
  a module-level function over `(reason, status)` with no `default` branch, so a fifth
  `DeckFetchFailure` member still cannot be added without someone deciding whether it is worth
  retrying. That claim is made in three documents and it is now compiled: a copy of the union with a
  fifth member makes the function fail to return on every path.
- **A `TransientFailure` interface was considered and declined.** It would have exactly one
  implementer, which is the ground the `Actor` seam was killed on four hundred lines above — an
  interface over one implementation is a diagram rather than a design. It was compiled anyway, and
  the compile is the argument: `DeckFetchError` satisfies it *without declaring it*, so the
  interface adds nothing the structural type does not already give.
- **The `catch` end is dynamic, and no interface could have changed that.** TypeScript has no
  checked exceptions; a `catch` binding is `unknown` and there is no way to say in a signature what
  a method throws. So the honest description of `isTransient` is a runtime duck-check —
  `caught instanceof Error && "transient" in caught && caught.transient === true` — and declaring an
  interface would have typed the *throw* side only, which was never the side in doubt. This is the
  seam where structural typing runs out, and it is worth being able to say why rather than reaching
  for a type that looks like it helps.
- **The cost, measured rather than assumed.** The decorator now trusts any `Error` that claims
  transience. Twelve throws were run through it: a `DeckParseError`, a `DeckExhaustedError`, a plain
  `Error`, a bare `{ transient: true }` and a string all get one attempt; every transient
  `DeckFetchError` gets three; and `Object.assign(new Error(), { transient: true })` gets three too.
  That last one is the price, and the previous shape did not pay it. It buys genericity for a
  decorator that composes over an interface, which is what the interface claimed all along.

**What a hierarchy of interfaces buys here, and what it does not (Y3).**
*(`backlog-exploration` only.)* The Java reflex for finding 5 is an abstract base class or an
extended interface. TypeScript's answer is neither, and the session's real deliverable is being able
to say why with this codebase as the example. All four candidates were written into a scratch file
and compiled side by side rather than compared in prose. The word `implements` had appeared nowhere
in this document before Y3, which is itself the gap this entry closes.

- **`implements` is a check on the declaration, not a contract of identity.** A class that never
  writes `implements DeckSource` still satisfies it, and so does a bare object literal
  `{ nextDeck: async () => deck }` — both compiled, and a function taking a `DeckSource` accepts
  them beside a `FixedDeckSource` with no way to tell which one declared anything. What `implements`
  does buy is a mistake caught where it is made rather than at the call site. **The first version of
  that claim was wrong and compiling it is how that was found:** it predicted the error would land
  on the class declaration line, and it lands on the *member* — `implements` is checked member by
  member, which is a sharper statement than the one first written.
- **An extended interface (`RetryableDeckSource extends DeckSource`) is interface pollution, and the
  compiler says so.** Both `FixedDeckSource` and `HttpDeckSource` fail to satisfy it: the decorator's
  requirement would be paid for by every implementation, including two that have no opinion about
  retrying. Escaping it means writing `isWorthRetrying() { return false }` on a class whose whole
  point is that it cannot fail. Declined.
- **An abstract base class buys nothing here, and the reason is the same one Y1 and Y2 both turned
  on.** There is no shared implementation to hoist — the body would be a single `abstract` signature
  — and an abstract class with no `#` field is still structurally typed: an object literal is
  assignable to it, and so is an unrelated class. Add one `#` field and both are rejected. So the
  only thing a base class offers over the interface is nominal identity, it offers it via `#` rather
  than via `extends`, and nominal identity was not the problem. Declined.
- **An injected policy** (`new RetryingDeckSource(source, { attempts, delayMs, isWorthRetrying })`)
  **is the one that would have worked, and it is declined on the record.** It compiles, it is
  genuinely generic, and it moves the coupling to `deckSourceFor` in `main.ts`, which already knows
  both sides. But `attempts` and `delayMs` are injected because they vary; a predicate with one
  caller passing one value does not vary, and widening a constructor for a knob nothing turns is the
  `Actor` argument again. If a second policy ever appears, this is the shape it takes.

**Getters are projections, methods are questions and transitions (Y3).**
*(`backlog-exploration` only.)* Finding 6 asked why `Hand.isBust()` is a method while `Table.isOpen`
is a getter. Y1 sharpened it rather than answering it, adding a fifth class with `get upcard` beside
`isBlackjack()` — inconsistent within one class, and left that way on purpose so this task would
decide it once for all five.

The rule: **a property is a value you have; a method is a question you ask or a transition you
make.** `isX()` reads as an interrogation and keeps its parentheses; a projection of current state
does not. Measured against the five classes, the rule already explained every member except one:

| Property | Method |
|---|---|
| `Hand.score`, `Hand.cards` | `Hand.add`, `Hand.isBust()`, `Hand.isBlackjack()` |
| `Dealer.upcard` | `Dealer.draw`, `Dealer.playOut`, `Dealer.isBlackjack()` |
| `LiveRound.dealerUpcard`, `.active`, `.players` | `LiveRound.deal`, `LiveRound.apply` |
| `SettledRound.result` | — |
| `Table.seats` | `Table.open`, `Table.settle`, `Table.isOpen()` |

`Table.isOpen` is the one member that moved, and it is a two-line change. That the rule explains
everything else is the result rather than a coincidence to skip past: the codebase had a convention
and one exception to it, not five arbitrary choices.

Two things this had to reconcile with rather than override:

- **It agrees with the structural constraint, which is why it is safe to state.** `dealerUpcard`,
  `active` and `players` are getters because `render.ts` matches a `LiveRound` as a `LiveTable` and a
  method would type as a function-valued property — the argument is above, under *The dealer's hole
  card is unreachable during a live round*. All three are projections, so the rule wants them to be
  properties anyway. A rule that had forced them the other way would have been a rule to reject.
- **`Hand.score` as a `readonly` field beside `Hand.cards` as a getter is confirmed, not changed.**
  One is computed once in the constructor, the other on demand, and from outside they read
  identically — which is the whole point, and the same indistinguishability the bullet above
  depends on. The rule is about the *shape a caller sees*, so it has nothing to say about which side
  of that line an implementation sits.

The honest limit: this is a naming convention, not a check the compiler makes. It replaces a
paragraph with a shorter paragraph rather than with a compile error, which is a weaker result than
the X-series aimed for and is the correct one here — there is no version of this the type system can
enforce.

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
