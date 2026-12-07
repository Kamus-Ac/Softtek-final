/** Screen-space layout shared by badges and their hit targets. No business state. */
export type BadgeAnchor = {
  id: string;
  x: number;
  y: number;
  priority: number;
  rank: number;
};
export type BadgeRect = { x: number; y: number; width: number; height: number };
export const overlaps = (a: BadgeRect, b: BadgeRect, gap = 6) =>
  a.x < b.x + b.width + gap &&
  a.x + a.width + gap > b.x &&
  a.y < b.y + b.height + gap &&
  a.y + a.height + gap > b.y;

export function layoutServiceBadges(
  anchors: BadgeAnchor[],
  width: number,
  height: number,
  reserved: BadgeRect[] = [],
) {
  const result: (BadgeRect & { id: string })[] = [];
  const w = width < 480 ? 64 : 72;
  const h = (w * 260) / 192;
  const padding = 8;
  if (width < w + padding * 2 || height < h + padding * 2) return result;
  const occupied = [...reserved];
  const rows = [...anchors].sort(
    (a, b) =>
      a.priority - b.priority || a.rank - b.rank || a.id.localeCompare(b.id),
  );
  for (const row of rows) {
    if (result.length >= (width < 480 ? 6 : 18)) break;
    // Don't imply an offscreen table is located at the edge of the current view.
    if (row.x < 0 || row.x > width || row.y < 0 || row.y > height) continue;
    let best: BadgeRect | null = null;
    let cost = Infinity;
    for (const dx of [0, -w - 8, w + 8, -w / 2, w / 2, -2 * w - 16, 2 * w + 16])
      for (const dy of [
        -h / 2 - 24,
        -h * 1.5 - 32,
        h / 2 + 24,
        0,
        h * 1.5 + 32,
      ]) {
        const rect = {
          x: Math.max(
            padding,
            Math.min(width - w - padding, row.x + dx - w / 2),
          ),
          y: Math.max(
            padding,
            Math.min(height - h - padding, row.y + dy - h / 2),
          ),
          width: w,
          height: h,
        };
        if (occupied.some((other) => overlaps(rect, other))) continue;
        const distance =
          (rect.x + w / 2 - row.x) ** 2 +
          (rect.y + h / 2 - row.y) ** 2 +
          (rect.y > row.y ? 400 : 0);
        if (distance < cost) {
          cost = distance;
          best = rect;
        }
      }
    if (best) {
      occupied.push(best);
      result.push({ ...best, id: row.id });
    }
  }
  return result;
}
