type Positioned = { id: string; position?: number };

export function byPosition<T extends Positioned>(a: T, b: T) {
  return (a.position ?? 0) - (b.position ?? 0) || a.id.localeCompare(b.id);
}

export function nextPosition(list: Positioned[]) {
  return Math.min(0, ...list.map((x) => x.position ?? 0)) - 1;
}
