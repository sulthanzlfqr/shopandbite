let bumps = 0;
const listeners = new Set<() => void>();

export function bumpCart() {
  bumps += 1;
  for (const listener of listeners) listener();
}

export function subscribeCartBump(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function cartBumpCount() {
  return bumps;
}
