export type NonEmptyArray<T> = readonly [T, ...T[]];

export function mapNonEmpty<T, U>(
  items: NonEmptyArray<T>,
  transform: (item: T) => U,
): NonEmptyArray<U> {
  const [first, ...rest] = items;
  return [transform(first), ...rest.map((item) => transform(item))];
}
