import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { renderDiagram, resolveLayout, validateSpec } from '../dist/core.mjs'

const scenario = async id => JSON.parse(await readFile(new URL('../examples/scenarios.json', import.meta.url), 'utf8')).diagrams.find(d => d.id === id)

function geometry(svg) {
  const nodes = new Map(), containers = new Map(), routes = []
  for (const [, tag, body] of svg.matchAll(/<g\b([^>]*class="uml-(?:node|container|edge)\b[^>]*)>([\s\S]*?)<\/g>/g)) {
    const id = tag.match(/data-node-id="([^"]+)"/)?.[1]
    const group = tag.match(/data-(?:group|lane)-id="([^"]+)"/)?.[1]
    const rect = body.match(/<rect\b[^>]*x="([\d.-]+)"[^>]*y="([\d.-]+)"[^>]*width="([\d.-]+)"[^>]*height="([\d.-]+)"/)
    const circle = body.match(/<circle\b[^>]*cx="([\d.-]+)"[^>]*cy="([\d.-]+)"[^>]*r="([\d.-]+)"/)
    const polygon = body.match(/<path\b[^>]*d="(M[\d .-]+(?: L[\d .-]+)+ Z)"/)
    let box
    if (rect) box = { x: +rect[1], y: +rect[2], width: +rect[3], height: +rect[4] }
    else if (circle) box = { x: +circle[1] - +circle[3], y: +circle[2] - +circle[3], width: +circle[3] * 2, height: +circle[3] * 2 }
    else if (polygon) {
      const points = [...polygon[1].matchAll(/[ML]([\d.-]+) ([\d.-]+)/g)].map(([, x, y]) => ({ x: +x, y: +y }))
      const x = Math.min(...points.map(p => p.x)), y = Math.min(...points.map(p => p.y))
      box = { x, y, width: Math.max(...points.map(p => p.x)) - x, height: Math.max(...points.map(p => p.y)) - y }
    }
    if (!box) {
      const cube = body.match(/d="M([\d.-]+) [\d.-]+ L[\d.-]+ ([\d.-]+) H([\d.-]+) V[\d.-]+ L[\d.-]+ ([\d.-]+) H[\d.-]+ Z/)
      if (cube) box = { x: +cube[1], y: +cube[2], width: +cube[3] - +cube[1], height: +cube[4] - +cube[2] }
    }
    if (!box && tag.includes('uml-node-database')) {
      const cylinder = body.match(/d="M([\d.-]+) ([\d.-]+) A([\d.-]+) ([\d.-]+) 0 0 1 [\d.-]+ [\d.-]+ V([\d.-]+)/)
      if (cylinder) box = { x: +cylinder[1], y: +cylinder[2] - +cylinder[4], width: +cylinder[3] * 2, height: +cylinder[5] - +cylinder[2] + +cylinder[4] * 2 }
    }
    if (id && box) nodes.set(id, box)
    else if (group && box && tag.includes('uml-container')) containers.set(group, box)
    if (tag.includes('uml-edge ')) {
      const from = tag.match(/data-from="([^"]+)"/)[1], to = tag.match(/data-to="([^"]+)"/)[1]
      const paths = [...body.matchAll(/<path\b[^>]*\sd="([^"]+)"/g)].map(([, d]) => {
        assert.ok(!/[CQ]/i.test(d), 'routes must be polylines')
        return [...d.matchAll(/[ML]([\d.-]+) ([\d.-]+)/g)].map(([, x, y]) => ({ x: +x, y: +y }))
      })
      routes.push({ from, to, paths, merged: /data-merged="true"/.test(tag) })
    }
  }
  return { nodes, containers, routes }
}

function assertRoutes(graph, edges) {
  assert.equal(graph.routes.length, edges.length, 'every relationship must remain visible')
  for (const route of graph.routes) {
    assert.equal(route.paths.length, 1, 'a relationship must be continuous')
    const path = route.paths[0]
    assert.ok(path.length >= 2)
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i]
      assert.ok(Math.abs(a.x - b.x) < .01 || Math.abs(a.y - b.y) < .01, 'non-orthogonal segment')
      for (const [id, box] of graph.nodes) {
        if (id === route.from || id === route.to) continue
        const crosses = Math.abs(a.y - b.y) < .01
          ? a.y > box.y + .1 && a.y < box.y + box.height - .1 && Math.max(a.x, b.x) > box.x + .1 && Math.min(a.x, b.x) < box.x + box.width - .1
          : a.x > box.x + .1 && a.x < box.x + box.width - .1 && Math.max(a.y, b.y) > box.y + .1 && Math.min(a.y, b.y) < box.y + box.height - .1
        assert.ok(!crosses, `${route.from} → ${route.to} crosses ${id}`)
      }
    }
    const endpoints = route.merged ? [[path[0], route.from]] : [[path[0], route.from], [path.at(-1), route.to]]
    for (const [point, id] of endpoints) {
      const box = graph.nodes.get(id)
      assert.ok(point.x >= box.x - 1 && point.x <= box.x + box.width + 1 && point.y >= box.y - 1 && point.y <= box.y + box.height + 1, `detached endpoint ${id}`)
    }
    if (route.merged) {
      const end = path.at(-1)
      const joined = graph.routes.some(other => other !== route && other.paths[0].some((b, i) => {
        if (!i) return false
        const a = other.paths[0][i - 1]
        const horizontal = Math.abs(a.y - b.y) < .01
        const lo = horizontal ? Math.min(a.x, b.x) : Math.min(a.y, b.y)
        const hi = horizontal ? Math.max(a.x, b.x) : Math.max(a.y, b.y)
        const fixed = horizontal ? a.y : a.x
        const at = horizontal ? end.x : end.y
        const off = horizontal ? end.y : end.x
        return Math.abs(off - fixed) < .01 && at >= lo - .01 && at <= hi + .01
      }))
      assert.ok(joined, `${route.from} → ${route.to} merged end must join another route`)
    }
  }
}

test('review gallery preserves routes and exterior terminal bands with column and spacing settings', async () => {
  const gallery = JSON.parse(await readFile(new URL('../examples/documents/gallery.json', import.meta.url), 'utf8'))
  const review = gallery.diagrams.find(diagram => diagram.id === 'review-ocean')
  for (const layout of [review.layout, { regionGap: 72 }, { mode: 'grid' }, { maxPerColumn: 2 }]) {
    const graph = geometry((await renderDiagram(validateSpec({ ...review, layout }))).svg)
    assertRoutes(graph, review.edges)
    const start = graph.nodes.get('start'), end = graph.nodes.get('end')
    assert.ok(Math.abs(start.x + start.width / 2 - end.x - end.width / 2) < .01)
    assert.ok(graph.nodes.get('submit').y < graph.nodes.get('review').y, 'feedback must not reorder the entry path')
    assert.ok(graph.nodes.get('revise').y >= graph.nodes.get('review').y, 'the correction branch must not precede review')
    const entry = graph.routes.find(route => route.from === 'start').paths[0]
    assert.equal(entry.length, 2, 'aligned entry should be a straight connection')
    for (const [id, box] of graph.nodes) if (!['start', 'end'].includes(id)) {
      assert.ok(start.y + start.height < box.y, `start is not above ${id}`)
      assert.ok(end.y > box.y + box.height, `end is not below ${id}`)
    }
  }
})

test('folded chain follows relationships rather than input order and aligns column hand-offs', async () => {
  const spec = { version: 1, type: 'component', title: '折列', layout: { maxPerColumn: 2 },
    nodes: ['e', 'c', 'a', 'd', 'b'].map(id => ({ id, label: id, kind: 'action' })),
    edges: ['a', 'b', 'c', 'd'].map((id, i) => ({ from: id, to: ['b', 'c', 'd', 'e'][i] })) }
  const graph = geometry((await renderDiagram(validateSpec(spec))).svg)
  assertRoutes(graph, spec.edges)
  const [a, b, c, d, e] = ['a', 'b', 'c', 'd', 'e'].map(id => graph.nodes.get(id))
  assert.ok(a.y < b.y && a.x === b.x)
  assert.ok(c.x > b.x && c.y === b.y, 'first hand-off should share a row')
  assert.ok(d.y < c.y && d.x === c.x)
  assert.ok(e.x > d.x && e.y === d.y, 'second hand-off should share a row')
})

test('physical nested groups reclaim pre-alignment blank space while enclosing every member', async () => {
  const spec = await scenario('commerce-physical')
  const graph = geometry((await renderDiagram(validateSpec(spec))).svg)
  const pad = Math.max(40, Math.min(56, Math.round(resolveLayout(spec).regionGap * .45)))
  for (const group of spec.groups) {
    const box = graph.containers.get(group.id)
    const children = [
      ...spec.nodes.filter(node => node.group === group.id).map(node => graph.nodes.get(node.id)),
      ...spec.groups.filter(child => child.parent === group.id).map(child => graph.containers.get(child.id)),
    ]
    const bottom = Math.max(...children.map(child => child.y + child.height))
    assert.ok(box.y + box.height >= bottom, `${group.id} clips content`)
    // Route reflow may raise container padding to its 56px cap, not hundreds of blank pixels.
    assert.ok(box.y + box.height - bottom <= Math.max(pad, 56) + 1, `${group.id} retains stale column height`)
    for (const child of children) {
      assert.ok(child.x >= box.x && child.x + child.width <= box.x + box.width, `${group.id} clips horizontally`)
      assert.ok(child.y >= box.y, `${group.id} clips vertically`)
    }
  }
  assert.equal(graph.containers.get('zone-a').height, graph.containers.get('zone-b').height)
  assert.equal(graph.containers.get('host-a').height, graph.containers.get('host-b').height)
})

test('nested sibling regions are horizontal and direct cross-region links align without overlap', async () => {
  const spec = { version: 1, type: 'component', title: '区域',
    groups: [{ id: 'outer', label: '系统' }, { id: 'left', label: '左区', parent: 'outer' }, { id: 'right', label: '右区', parent: 'outer' }],
    nodes: [{ id: 'a', label: 'A', group: 'left', kind: 'action' }, { id: 'b', label: 'B', group: 'left', kind: 'action' }, { id: 'c', label: 'C', group: 'right', kind: 'action' }, { id: 'd', label: 'D', group: 'right', kind: 'action' }],
    edges: [{ from: 'a', to: 'b' }, { from: 'c', to: 'd' }, { from: 'b', to: 'c' }] }
  const graph = geometry((await renderDiagram(validateSpec(spec))).svg)
  assertRoutes(graph, spec.edges)
  const left = graph.containers.get('left'), right = graph.containers.get('right')
  assert.ok(left.x + left.width < right.x)
  assert.equal(left.y, right.y)
  assert.equal(graph.nodes.get('b').y, graph.nodes.get('c').y)
  for (const node of spec.nodes) {
    const box = graph.nodes.get(node.id), group = graph.containers.get(node.group)
    assert.ok(box.x >= group.x && box.y >= group.y && box.x + box.width <= group.x + group.width && box.y + box.height <= group.y + group.height)
  }
})

/** Container outlines of any kind (rectangle, package tab, 3D node) as bounding boxes. */
function containerBoxes(svg) {
  const boxes = new Map()
  for (const [, id, body] of svg.matchAll(/<g\b[^>]*class="uml-container[^"]*"[^>]*data-group-id="([^"]+)"[^>]*>([\s\S]*?)<\/g>/g)) {
    const rect = body.match(/<rect\b[^>]*x="([\d.-]+)"[^>]*y="([\d.-]+)"[^>]*width="([\d.-]+)"[^>]*height="([\d.-]+)"/)
    if (rect) { boxes.set(id, { x: +rect[1], y: +rect[2], width: +rect[3], height: +rect[4] }); continue }
    const xs = [], ys = []
    let x = 0, y = 0
    for (const [, command, values] of body.match(/<path\b[^>]*\sd="([^"]+)"/)[1].matchAll(/([MLHV])([\d. -]+)/g)) {
      const numbers = values.trim().split(/\s+/).map(Number)
      if (command === 'H') x = numbers[0]; else if (command === 'V') y = numbers[0]; else [x, y] = numbers
      xs.push(x); ys.push(y)
    }
    boxes.set(id, { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) })
  }
  return boxes
}

test('sibling regions follow their relationships into tiers instead of one long row', async () => {
  const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
  for (const id of ['commerce-development', 'commerce-architecture', 'commerce-physical', 'monorepo-packages', 'checkout-components']) {
    const spec = await scenario(id)
    const rendered = await renderDiagram(validateSpec(spec))
    const graph = geometry(rendered.svg), containers = containerBoxes(rendered.svg)
    assert.ok(rendered.width / rendered.height <= 2.2, `${id} is ${rendered.width}×${rendered.height}`)
    const parents = new Map(spec.groups.map(group => [group.id, group.parent]))
    for (const a of spec.groups) for (const b of spec.groups) {
      if (a.id >= b.id || parents.get(a.id) !== parents.get(b.id)) continue
      assert.ok(!overlaps(containers.get(a.id), containers.get(b.id)), `${id}: ${a.id} overlaps ${b.id}`)
    }
    for (const node of spec.nodes.filter(node => node.group && graph.nodes.has(node.id))) {
      const box = graph.nodes.get(node.id), group = containers.get(node.group)
      assert.ok(box.x >= group.x && box.y >= group.y && box.x + box.width <= group.x + group.width && box.y + box.height <= group.y + group.height, `${id}: ${node.id} escapes ${node.group}`)
    }
  }
  // Callers sit above the regions they depend on; storage and integration share the lowest tier.
  const architecture = containerBoxes((await renderDiagram(validateSpec(await scenario('commerce-architecture')))).svg)
  const [clients, services, storage, integration] = ['clients', 'services', 'storage', 'integration'].map(id => architecture.get(id))
  assert.ok(clients.y + clients.height < services.y && services.y + services.height < storage.y)
  assert.equal(storage.y, integration.y)
  // The load balancer feeds both zones from above; both zones archive into the store below them.
  const physicalSvg = (await renderDiagram(validateSpec(await scenario('commerce-physical')))).svg
  const physical = { nodes: geometry(physicalSvg).nodes, containers: containerBoxes(physicalSvg) }
  const lb = physical.nodes.get('lb'), objects = physical.nodes.get('objects')
  for (const zone of ['zone-a', 'zone-b'].map(id => physical.containers.get(id))) assert.ok(lb.y + lb.height < zone.y && zone.y + zone.height < objects.y)
  // The legacy single row remains available.
  const row = await scenario('commerce-architecture')
  row.layout = { regionArrangement: 'row' }
  const legacy = containerBoxes((await renderDiagram(validateSpec(row))).svg)
  const boxes = ['clients', 'services', 'storage', 'integration'].map(id => legacy.get(id))
  for (let i = 1; i < boxes.length; i++) { assert.equal(boxes[i].y, boxes[0].y); assert.ok(boxes[i - 1].x + boxes[i - 1].width < boxes[i].x) }
})

test('disproportionately tall regions fold automatically unless unlimited columns are explicit', async () => {
  const base = { version: 1, type: 'component', title: '不均衡区域', groups: [{ id: 'long', label: '长流程' }, { id: 'short', label: '短流程' }],
    nodes: [...Array.from({ length: 12 }, (_, i) => ({ id: `n${i}`, label: `步骤 ${i}`, kind: 'action', group: 'long' })), { id: 'peer', label: '处理', kind: 'action', group: 'short' }],
    edges: Array.from({ length: 11 }, (_, i) => ({ from: `n${i}`, to: `n${i + 1}` })) }
  const folded = geometry((await renderDiagram(validateSpec(base))).svg)
  const unlimited = geometry((await renderDiagram(validateSpec({ ...base, layout: { maxPerColumn: 0 } }))).svg)
  assertRoutes(folded, base.edges)
  assert.ok(folded.containers.get('long').height < unlimited.containers.get('long').height)
  assert.ok(new Set([...folded.nodes].filter(([id]) => id !== 'peer').map(([, box]) => box.x)).size > 1)
})

test('swimlane cross-links share rows and remain visible in grid mode', async () => {
  const spec = { version: 1, type: 'swimlane', title: '职责', layout: { mode: 'grid', regionGap: 64 }, lanes: [{ id: 'l', label: '申请方' }, { id: 'r', label: '审批方' }],
    nodes: [{ id: 'a', label: '提交', lane: 'l' }, { id: 'b', label: '补充', lane: 'l' }, { id: 'c', label: '审核', lane: 'r' }],
    edges: [{ from: 'a', to: 'b' }, { from: 'b', to: 'c' }] }
  const graph = geometry((await renderDiagram(validateSpec(spec))).svg)
  assertRoutes(graph, spec.edges)
  assert.equal(graph.nodes.get('b').y, graph.nodes.get('c').y)
})

test('lanes touch and share their full flow extent in either direction and every layout mode', async () => {
  const source = await scenario('expense-swimlane')
  for (const direction of ['TB', 'LR']) for (const mode of ['compact', 'balanced', 'spacious', 'grid']) {
    const spec = { ...source, direction, layout: { mode, regionGap: 180, edgeCrossing: 'plain' } }
    const graph = geometry((await renderDiagram(spec)).svg)
    assertRoutes(graph, spec.edges)
    const axis = direction === 'TB' ? 'x' : 'y', size = direction === 'TB' ? 'width' : 'height'
    const flow = direction === 'TB' ? 'y' : 'x', extent = direction === 'TB' ? 'height' : 'width'
    const lanes = source.lanes.map(lane => graph.containers.get(lane.id))
    for (let index = 1; index < lanes.length; index++) {
      assert.ok(Math.abs(lanes[index][axis] - lanes[index - 1][axis] - lanes[index - 1][size]) < .01, `${direction}/${mode}: lane gap`)
      assert.equal(lanes[index][flow], lanes[0][flow])
      assert.equal(lanes[index][extent], lanes[0][extent])
    }
  }
})

test('swimlane fragments follow one lane axis and global flow order through feedback', async () => {
  const source = await scenario('expense-swimlane')
  for (const direction of ['TB', 'LR']) for (const mode of ['compact', 'balanced', 'spacious']) {
    const spec = { ...source, direction, layout: { mode, edgeCrossing: 'plain' } }
    const graph = geometry((await renderDiagram(spec)).svg)
    const axis = direction === 'TB' ? 'y' : 'x', cross = direction === 'TB' ? 'x' : 'y'
    const size = direction === 'TB' ? 'height' : 'width', crossSize = direction === 'TB' ? 'width' : 'height'
    const terminal = new Set(['start', 'end'])
    for (const lane of source.lanes) {
      const region = graph.containers.get(lane.id)
      const members = source.nodes.filter(node => node.lane === lane.id && !terminal.has(node.id)).map(node => graph.nodes.get(node.id))
      for (const box of members) {
        assert.ok(Math.abs(box[cross] + box[crossSize] / 2 - region[cross] - region[crossSize] / 2) < .01, `${direction}/${mode}: node leaves lane axis`)
        assert.ok(box.x >= region.x && box.y >= region.y && box.x + box.width <= region.x + region.width && box.y + box.height <= region.y + region.height)
      }
    }
    for (const ids of [['submit', 'revise', 'notify'], ['invoice', 'valid', 'record'], ['pay', 'paid', 'retry']]) {
      for (let index = 1; index < ids.length; index++) {
        const from = graph.nodes.get(ids[index - 1]), to = graph.nodes.get(ids[index])
        assert.ok(to[axis] >= from[axis] + from[size], `${direction}/${mode}: ${ids[index - 1]} precedes ${ids[index]}`)
      }
    }
    for (const [from, to] of [['invoice', 'valid'], ['pay', 'paid'], ['paid', 'retry']]) {
      const path = graph.routes.find(route => route.from === from && route.to === to).paths[0]
      assert.equal(path.length, 2, `${direction}/${mode}: unnecessary lateral detour ${from} to ${to}`)
    }
  }
})

test('self relationships keep distinct ports and do not collapse into invisible paths', async () => {
  const spec = { version: 1, type: 'flowchart', title: '重试', nodes: [{ id: 'a', label: '处理' }], edges: [{ from: 'a', to: 'a', label: '重试' }] }
  const graph = geometry((await renderDiagram(validateSpec(spec))).svg)
  assertRoutes(graph, spec.edges)
  const path = graph.routes[0].paths[0]
  assert.ok(path.length >= 4)
  assert.notDeepEqual(path[0], path.at(-1))
})

test('balanced is the default and same-side fan-out reuses one source port', async () => {
  assert.equal(resolveLayout({ version: 1, type: 'flowchart', title: '默认' }).mode, 'balanced')
  const spec = { version: 1, type: 'flowchart', title: '共点', direction: 'LR',
    nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }, { id: 'c', label: 'C' }],
    edges: [{ from: 'a', to: 'b' }, { from: 'a', to: 'c' }] }
  const graph = geometry((await renderDiagram(validateSpec(spec))).svg)
  assertRoutes(graph, spec.edges)
  assert.deepEqual(graph.routes[0].paths[0][0], graph.routes[1].paths[0][0])
})

test('mixed-height LR chains retain straight connections through branching and feedback', async () => {
  const source = await scenario('commerce-process')
  for (const mode of ['compact', 'balanced', 'spacious', 'grid']) {
    const spec = { ...source, layout: { mode, maxPerColumn: 0, edgeCrossing: 'plain' } }
    const graph = geometry((await renderDiagram(spec)).svg)
    const chain = ['client', 'api', 'db', 'relay', 'queue']
    let baseline
    for (let index = 1; index < chain.length; index++) {
      const path = graph.routes.find(route => route.from === chain[index - 1] && route.to === chain[index]).paths[0]
      assert.equal(path.length, 2, `${mode}: ${chain[index - 1]} → ${chain[index]} has an unnecessary bend`)
      assert.ok(Math.abs(path[0].y - path[1].y) < .01, `${mode}: chain leaves its horizontal baseline`)
      baseline ??= path[0].y
      assert.ok(Math.abs(path[0].y - baseline) < .01, `${mode}: consecutive links must share a baseline`)
    }
    // One branch may continue the baseline straight; the others must leave it, and feedback must loop back.
    const fanout = ['fulfill', 'notify'].map(to => graph.routes.find(route => route.from === 'queue' && route.to === to).paths[0])
    assert.ok(fanout.filter(path => path.length > 2).length >= 1, `${mode}: fan-out branches must separate`)
    assert.notDeepEqual(fanout[0].at(-1), fanout[1].at(-1), `${mode}: fan-out branches must reach distinct targets`)
    for (const [from, to] of [['fulfill', 'fulfill'], ['replay', 'queue']]) {
      assert.ok(graph.routes.find(route => route.from === from && route.to === to).paths[0].length > 2, `${mode}: feedback route must remain visible`)
    }
  }
})

test('usecase relationships are direct lines and sequence databases use cylinder outlines', async () => {
  const usecase = { version: 1, type: 'usecase', title: '直线', direction: 'LR',
    nodes: [{ id: 'actor', label: '用户', kind: 'actor' }, { id: 'one', label: '用例一', kind: 'usecase' }, { id: 'two', label: '用例二', kind: 'usecase' }],
    edges: [{ from: 'actor', to: 'one' }, { from: 'actor', to: 'two' }] }
  const graph = geometry((await renderDiagram(validateSpec(usecase))).svg)
  assert.equal(graph.routes.length, 2)
  for (const route of graph.routes) assert.equal(route.paths[0].length, 2)
  const sequence = { version: 1, type: 'sequence', title: '数据库', participants: [{ id: 'db', label: '数据库', kind: 'database' }, { id: 'user', label: '用户' }], messages: [{ from: 'user', to: 'db', label: '写入' }] }
  const svg = (await renderDiagram(validateSpec(sequence))).svg
  assert.match(svg, /M [^\"]+ A [^\"]+ V [^\"]+ A [^\"]+ Z/)
})

test('manual sizes enlarge nodes and groups about their pins but never clip text or members', async () => {
  const spec = { version: 1, type: 'component', title: '尺寸', groups: [{ id: 'g', label: '系统' }],
    nodes: [{ id: 'a', label: 'A', kind: 'component', group: 'g' }, { id: 'b', label: 'B', kind: 'database', group: 'g' }, { id: 'c', label: '外部', kind: 'component' }],
    edges: [{ from: 'a', to: 'b' }, { from: 'c', to: 'a' }] }
  const natural = containerBoxes((await renderDiagram(validateSpec(spec))).svg)
  const rect = (svg, id) => {
    const match = svg.match(new RegExp(`data-node-id="${id}"[^>]*><title>[^<]*</title><rect x="([\\d.-]+)" y="([\\d.-]+)" width="([\\d.-]+)" height="([\\d.-]+)"`))
    return { x: +match[1], y: +match[2], width: +match[3], height: +match[4] }
  }
  const sized = structuredClone(spec)
  sized.layout = { adjustments: { elements: { 'nodes/a': { cx: 300, cy: 150, width: 320, height: 120 }, 'groups/g': { cx: 300, cy: 300, width: 900, height: 640 } } } }
  const svg = (await renderDiagram(validateSpec(sized))).svg
  assert.deepEqual(rect(svg, 'a'), { x: 140, y: 90, width: 320, height: 120 })
  assert.deepEqual(containerBoxes(svg).get('g'), { x: -150, y: -20, width: 900, height: 640 })
  const small = structuredClone(spec)
  small.layout = { adjustments: { elements: { 'nodes/a': { cx: 300, cy: 150, width: 10, height: 10 }, 'groups/g': { cx: 300, cy: 300, width: 20, height: 20 } } } }
  const tiny = (await renderDiagram(validateSpec(small))).svg
  const node = rect(tiny, 'a'), group = containerBoxes(tiny).get('g')
  assert.ok(node.width >= 100 && node.height >= 40, 'nodes keep their automatic size as a minimum')
  assert.ok(group.width < natural.get('g').width * 2 && node.x >= group.x && node.y >= group.y && node.x + node.width <= group.x + group.width && node.y + node.height <= group.y + group.height)
})
