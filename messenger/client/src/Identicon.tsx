// The avatar is derived from the authenticated key fingerprint, with no remote image request.
export function Identicon({ fingerprint }: { fingerprint: string }) {
  const cells = Array.from(
    { length: 15 },
    (_, index) => parseInt(fingerprint[index] || '0', 16) % 2 === 0,
  );
  const hue = parseInt(fingerprint.slice(-4), 16) % 360;
  return (
    <svg viewBox="0 0 7 7" aria-hidden="true" shapeRendering="crispEdges">
      <rect width="7" height="7" fill={`hsl(${hue} 24% 87%)`} />
      {Array.from({ length: 25 }, (_, index) => {
        const x = index % 5,
          y = Math.floor(index / 5);
        return cells[y * 3 + Math.min(x, 4 - x)] ? (
          <rect key={index} x={x + 1} y={y + 1} width="1" height="1" fill="#191919" />
        ) : null;
      })}
    </svg>
  );
}
