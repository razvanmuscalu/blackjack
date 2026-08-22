// A list that cannot be empty, and the one operation that preserves that.
//
// The program's first generic, and the reason it exists is a single sentence that used to be a
// comment on `CommandLine`'s list of players: *"Never empty: no names means one player"*. `parseArgs`
// guarantees it, `openTable` and `tableIsOpen` depend on it, and until now nothing checked it.
//
// A module of its own rather than the shared `types.ts` DESIGN.md argues against — that argument was
// about the *round's* types, which belong beside the function that builds them. This file is not
// that: it owns a value and the function that maps it, it is named for the one concept it holds, and
// both `cli.ts` and `table.ts` need it without either of them being its natural owner. A file called
// `types.ts` would be the thing DESIGN.md objected to; a file called `non-empty.ts` is a module.

/**
 * A list with at least one element.
 *
 * A tuple with a rest element: one `T` that is definitely there, and any number after it. That is the
 * whole trick — `xs[0]` is a `T` rather than a `T | undefined`, because position 0 is part of the
 * type, while `xs[n]` for a computed `n` is still `T | undefined` under
 * `noUncheckedIndexedAccess`. The type promises non-emptiness, not that any *particular* index
 * exists, and it is worth being clear about which of the two a piece of code actually needs.
 *
 * `readonly`, in step with the rest of the codebase (see the header of `game.ts`). It also has to be:
 * a mutable tuple would let a caller `pop` the one element the type says is there.
 */
export type NonEmptyArray<T> = readonly [T, ...T[]];

/**
 * `map`, with the non-emptiness kept.
 *
 * `Array.prototype.map` returns a plain `U[]` whatever it was called on, so a `NonEmptyArray` that
 * goes through it comes out ordinary — and the chain this codebase cares about is exactly a chain of
 * maps: names become seats (`openTable`), seats become seats again (`settleBets`). Losing the
 * guarantee at the first `map` would mean it never reached the place that depends on it.
 *
 * Two type parameters and no constraints, which is what makes it an honest generic rather than a
 * demonstration: it works for any element type because it never looks at one. The implementation is
 * the type in miniature — destructure the head the type promises, map the tail with the ordinary
 * `map`, put a tuple back together.
 *
 * `transform` takes the index because `settleBets` needs it to pair a seat with its player. Passed
 * explicitly, offset by one for the tail, rather than left to whatever arity the callback happens to
 * have — `render.ts` makes the same argument about point-free `map` callbacks.
 */
export function mapNonEmpty<T, U>(
  items: NonEmptyArray<T>,
  transform: (item: T, index: number) => U,
): NonEmptyArray<U> {
  const [first, ...rest] = items;
  return [transform(first, 0), ...rest.map((item, index) => transform(item, index + 1))];
}
