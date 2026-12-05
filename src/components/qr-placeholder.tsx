function hash(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h ^= h << 13;
    h ^= h >>> 17;
    h ^= h << 5;
    return ((h >>> 0) % 1000) / 1000;
  };
}

const N = 29;

function inFinder(x: number, y: number) {
  const zones = [
    [0, 0],
    [N - 7, 0],
    [0, N - 7],
  ];
  return zones.some(([zx, zy]) => x >= zx - 1 && x <= zx + 7 && y >= zy - 1 && y <= zy + 7);
}

export function QrPlaceholder({ seed, className }: { seed: string; className?: string }) {
  const rand = hash(seed);
  const cells: [number, number][] = [];
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      if (inFinder(x, y)) continue;
      if (x > 11 && x < 17 && y > 11 && y < 17) continue;
      if (rand() > 0.52) cells.push([x, y]);
    }
  }
  const finders = [
    [0, 0],
    [N - 7, 0],
    [0, N - 7],
  ];
  return (
    <svg viewBox={`-2 -2 ${N + 4} ${N + 4}`} className={className} role="img" aria-label="QRIS placeholder">
      <rect x="-2" y="-2" width={N + 4} height={N + 4} fill="#fff" />
      {cells.map(([x, y]) => (
        <rect key={`${x}-${y}`} x={x} y={y} width="1.02" height="1.02" fill="#3D2E36" />
      ))}
      {finders.map(([x, y]) => (
        <g key={`${x}-${y}`}>
          <rect x={x} y={y} width="7" height="7" fill="#3D2E36" />
          <rect x={x + 1} y={y + 1} width="5" height="5" fill="#fff" />
          <rect x={x + 2} y={y + 2} width="3" height="3" fill="#3D2E36" />
        </g>
      ))}
      <rect x="12" y="12" width="5" height="5" rx="1" fill="#F28AB8" />
      <text x="14.5" y="15.4" textAnchor="middle" fontSize="2.6" fontWeight="800" fill="#fff" fontFamily="sans-serif">
        S&amp;B
      </text>
    </svg>
  );
}
