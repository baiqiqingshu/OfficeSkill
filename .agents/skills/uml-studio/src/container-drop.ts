export type LayoutBox = { left: number; top: number; right: number; bottom: number };
export type ContainerDropTarget = { kind: 'group' | 'lane'; id: string };
export type ContainerDropRegion = ContainerDropTarget & { box: LayoutBox; depth: number };

/** Pick among stationary, schema-compatible regions captured before the drag transforms the SVG. */
export function pickContainerDrop(body: LayoutBox, regions: ContainerDropRegion[], dx: number, dy: number): ContainerDropRegion | null {
  const left = body.left + dx, right = body.right + dx, top = body.top + dy, bottom = body.bottom + dy;
  if (right <= left || bottom <= top) return null;
  const area = (right - left) * (bottom - top), cx = (left + right) / 2, cy = (top + bottom) / 2;
  let best: { region: ContainerDropRegion; coverage: number; containsCenter: boolean } | undefined;
  for (const region of regions) {
    const box = region.box;
    const w = Math.max(0, Math.min(right, box.right) - Math.max(left, box.left));
    const h = Math.max(0, Math.min(bottom, box.bottom) - Math.max(top, box.top));
    const coverage = w * h / area;
    const containsCenter = cx >= box.left && cx <= box.right && cy >= box.top && cy <= box.bottom;
    // A centre hit is enough for ordinary drops, but not when a tiny target lies under a large
    // dragged outline. Near the border, substantial overlap also counts before the centre enters.
    if (coverage < (containsCenter ? 0.25 : 0.45)) continue;
    // A real group is more specific than a lane; deepest group wins. For equally specific
    // regions prefer a centre hit, then more overlap, then the frontmost one (later in SVG order).
    if (best) {
      if (region.kind !== best.region.kind) {
        if (region.kind === 'lane') continue;
      } else if (region.depth !== best.region.depth) {
        if (region.depth < best.region.depth) continue;
      } else if (containsCenter !== best.containsCenter) {
        if (!containsCenter) continue;
      } else if (coverage < best.coverage) continue;
    }
    best = { region, coverage, containsCenter };
  }
  return best?.region ?? null;
}
