export type NonEmptyArray<T> = readonly [T, ...T[]];

export function mapNonEmpty<T, U>(
  items: NonEmptyArray<T>,
  transform: (item: T, index: number) => U,
): NonEmptyArray<U> {
  const [first, ...rest] = items;
  return [transform(first, 0), ...rest.map((item, index) => transform(item, index + 1))];
}
