/**
 * Arrangement of sibling blocks (nested regions and loose element clusters) inside one region.
 *
 * Blocks are laid out on shelves ("lines"): rows stacked top to bottom for `TB`, columns placed
 * left to right for `LR`. Relationships between blocks decide which line a block joins and its
 * order in that line; the overall aspect ratio is kept close to a readable landscape page instead
 * of chaining every region into one long row.
 */
export interface BlockSize { width: number; height: number }
export interface BlockArrangement {
  positions: { x: number; y: number }[]
  width: number; height: number
  /** Vertical stacks; each tier lists blocks that sit side by side (sharing one top edge for TB). */
  stacks: number[][][]
}

/** Landscape width / height band that reads well on screens and document pages. */
const ratioBand = [1.25, 2.1] as const

/** Net block relations: positive `links[a][b]` counts relationships from a to b. */
export function arrangeBlocks(sizes: BlockSize[], links: number[][], direction: 'TB' | 'LR', gap: number): BlockArrangement {
  const count = sizes.length
  const horizontal = direction === 'LR'
  // Along: the axis blocks follow inside one line; across: the axis lines are stacked on.
  const along = (size: BlockSize) => horizontal ? size.height : size.width
  const across = (size: BlockSize) => horizontal ? size.width : size.height
  const directed: [number, number, number][] = [], peers: [number, number, number][] = []
  for (let a = 0; a < count; a++) for (let b = a + 1; b < count; b++) {
    const forward = links[a]?.[b] ?? 0, backward = links[b]?.[a] ?? 0
    if (forward > backward) directed.push([a, b, forward + backward])
    else if (backward > forward) directed.push([b, a, forward + backward])
    else if (forward) peers.push([a, b, forward * 2])
  }
  const layers = layer(count, directed, peers, sizes, along)
  const scale = Math.sqrt(sizes.reduce((sum, size) => sum + (size.width + gap) * (size.height + gap), 0) / Math.max(1, count))

  const place = (lines: number[][]) => {
    const positions = sizes.map(() => ({ x: 0, y: 0 }))
    const extents = lines.map(line => line.reduce((sum, index) => sum + along(sizes[index]), 0) + gap * Math.max(0, line.length - 1))
    const depths = lines.map(line => Math.max(0, ...line.map(index => across(sizes[index]))))
    const length = Math.max(0, ...extents)
    let offset = 0
    lines.forEach((line, row) => {
      let cursor = (length - extents[row]) / 2
      for (const index of line) {
        const size = sizes[index]
        const shift = horizontal ? (depths[row] - size.width) / 2 : 0
        positions[index] = horizontal ? { x: offset + shift, y: cursor } : { x: cursor, y: offset }
        cursor += along(size) + gap
      }
      offset += depths[row] + gap
    })
    const depth = Math.max(0, offset - gap)
    return { positions, width: horizontal ? depth : length, height: horizontal ? length : depth }
  }
  const score = (lines: number[][]): number => {
    const { positions, width, height } = place(lines)
    const line = new Map<number, number>()
    lines.forEach((members, index) => members.forEach(member => line.set(member, index)))
    const centre = (index: number) => ({ x: positions[index].x + sizes[index].width / 2, y: positions[index].y + sizes[index].height / 2 })
    const ratio = Math.max(1, width) / Math.max(1, height)
    let cost = Math.max(0, Math.log(ratioBand[0] / ratio), Math.log(ratio / ratioBand[1])) * 3
    const used = sizes.reduce((sum, size) => sum + size.width * size.height, 0)
    cost += Math.log(Math.max(1, width * height) / Math.max(1, used))
    // Relation distance is averaged; each related pair adds its own flow-direction penalty.
    const pairs = [...directed, ...peers]
    for (const [from, to] of pairs) {
      const a = centre(from), b = centre(to)
      cost += (Math.abs(a.x - b.x) + Math.abs(a.y - b.y)) / scale * 0.6 / pairs.length
    }
    for (const [from, to] of directed) {
      const step = line.get(to)! - line.get(from)!
      cost += step < 0 ? 2.4 : step === 0 ? 0.9 : (step - 1) * 0.3
    }
    return cost
  }

  const ordered = [...new Set(layers)].sort((a, b) => a - b).map(value => sizes.map((_, index) => index).filter(index => layers[index] === value))
  orderLines(ordered, directed, peers)
  const candidates: number[][][] = [ordered, [ordered.flat()]]
  // Wrapped variants of the layered order cover unrelated or weakly related blocks.
  for (let limit = 1; limit < count; limit++) {
    const wrapped: number[][] = []
    for (const members of ordered) for (let start = 0; start < members.length; start += limit) wrapped.push(members.slice(start, start + limit))
    candidates.push(wrapped)
    const flat = ordered.flat(), rows: number[][] = []
    for (let start = 0; start < flat.length; start += limit) rows.push(flat.slice(start, start + limit))
    candidates.push(rows)
  }
  let best = candidates[0], bestScore = score(best)
  for (const candidate of candidates.slice(1)) {
    const value = score(candidate)
    if (value < bestScore - 1e-9) { best = candidate; bestScore = value }
  }
  // Local search: move one block to another slot (or a new line), or swap two blocks.
  const clone = (lines: number[][]) => lines.map(line => [...line])
  for (let round = 0; round < 60; round++) {
    let improved: number[][] | undefined, improvedScore = bestScore - 1e-6
    const consider = (lines: number[][]) => {
      const compact = lines.filter(line => line.length)
      const value = score(compact)
      if (value < improvedScore) { improved = compact; improvedScore = value }
    }
    for (let block = 0; block < count; block++) {
      const base = clone(best)
      const row = base.findIndex(line => line.includes(block))
      base[row].splice(base[row].indexOf(block), 1)
      for (let target = 0; target <= base.length; target++) {
        if (target < base.length) for (let slot = 0; slot <= base[target].length; slot++) {
          const lines = clone(base); lines[target].splice(slot, 0, block); consider(lines)
        }
        const lines = clone(base); lines.splice(target, 0, [block]); consider(lines)
      }
      for (let other = block + 1; other < count; other++) {
        const lines = clone(best)
        const a = lines.findIndex(line => line.includes(block)), b = lines.findIndex(line => line.includes(other))
        const ia = lines[a].indexOf(block), ib = lines[b].indexOf(other)
        lines[a][ia] = other; lines[b][ib] = block; consider(lines)
      }
    }
    if (!improved) break
    best = improved; bestScore = improvedScore
  }
  const { positions, width, height } = place(best)
  const stacks = horizontal ? best.map(line => line.map(index => [index])) : [best]
  return { positions, width, height, stacks }
}

/** Longest-path layers over the acyclic part of the block relations; sources sit right above their targets. */
function layer(count: number, directed: [number, number, number][], peers: [number, number, number][], sizes: BlockSize[], along: (size: BlockSize) => number): number[] {
  const outgoing = sizes.map(() => [] as number[])
  const state = sizes.map(() => 0), kept: [number, number][] = []
  for (const [from, to] of directed) outgoing[from].push(to)
  const visit = (node: number): void => {
    state[node] = 1
    for (const next of outgoing[node]) {
      if (state[next] === 1) kept.push([next, node])
      else { kept.push([node, next]); if (!state[next]) visit(next) }
    }
    state[node] = 2
  }
  for (let node = 0; node < count; node++) if (!state[node]) visit(node)
  const preds = sizes.map(() => [] as number[]), succs = sizes.map(() => [] as number[])
  for (const [from, to] of kept) { preds[to].push(from); succs[from].push(to) }
  const layers = sizes.map(() => -1)
  const depth = (node: number): number => {
    if (layers[node] >= 0) return layers[node]
    layers[node] = 0
    return layers[node] = Math.max(0, ...preds[node].map(pred => depth(pred) + 1))
  }
  for (let node = 0; node < count; node++) depth(node)
  for (const node of [...layers.keys()].sort((a, b) => layers[b] - layers[a])) {
    if (!preds[node].length && succs[node].length) layers[node] = Math.min(...succs[node].map(next => layers[next])) - 1
  }
  const related = new Set(kept.flat())
  for (let pass = 0; pass < count; pass++) for (const [a, b] of peers) {
    if (related.has(a) && !related.has(b)) { layers[b] = layers[a]; related.add(b) }
    else if (related.has(b) && !related.has(a)) { layers[a] = layers[b]; related.add(a) }
  }
  if (related.size) {
    // Unrelated blocks fill the shortest line instead of forming a line of their own.
    for (let node = 0; node < count; node++) if (!related.has(node)) {
      const totals = new Map<number, number>()
      for (const other of related) totals.set(layers[other], (totals.get(layers[other]) ?? 0) + along(sizes[other]))
      layers[node] = [...totals].sort((a, b) => a[1] - b[1] || a[0] - b[0])[0][0]
      related.add(node)
    }
  } else layers.fill(0)
  const minimum = Math.min(...layers)
  return layers.map(value => value - minimum)
}

/** Barycentre sweeps keep related blocks of adjacent lines in the same order. */
function orderLines(lines: number[][], directed: [number, number, number][], peers: [number, number, number][]): void {
  const neighbours = new Map<number, number[]>()
  for (const [a, b] of [...directed, ...peers]) {
    neighbours.set(a, [...(neighbours.get(a) ?? []), b]); neighbours.set(b, [...(neighbours.get(b) ?? []), a])
  }
  const position = new Map<number, number>()
  const index = () => lines.forEach(line => line.forEach((member, slot) => position.set(member, (slot + 0.5) / line.length)))
  index()
  for (let sweep = 0; sweep < 4; sweep++) {
    const order = sweep % 2 ? [...lines.keys()].reverse() : [...lines.keys()]
    for (const row of order) {
      const adjacent = new Set([...(lines[row - 1] ?? []), ...(lines[row + 1] ?? [])])
      const key = (member: number) => {
        const values = (neighbours.get(member) ?? []).filter(other => adjacent.has(other)).map(other => position.get(other)!)
        return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : position.get(member)!
      }
      lines[row].sort((a, b) => key(a) - key(b))
      index()
    }
  }
}
