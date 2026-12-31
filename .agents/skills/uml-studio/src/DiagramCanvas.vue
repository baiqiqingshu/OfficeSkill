<script lang="ts">
import type { ContainerDropTarget, LayoutBox } from './container-drop';
export type { LayoutBox } from './container-drop';
/** cx/cy: new absolute centre in layout-root coordinates; dx/dy kept for compatibility. */
export interface ElementMove {
  key: string; cx: number; cy: number; dx: number; dy: number;
  /** false when the start centre was estimated from geometry (unadjusted render without data-layout-cx). */
  exact: boolean;
  /** Followers of a container drag with their new centres. */
  members?: { key: string; cx: number; cy: number }[];
  /** Corner-drag resize: the new outline size around (cx, cy). */
  size?: { width: number; height: number };
  /** The visible drop target, null for a measured drop outside, absent for other gestures. */
  dropTarget?: ContainerDropTarget | null;
}
/** One adjustable element of the current render, in layout-root coordinates. */
export interface LayoutItem { key: string; box: LayoutBox; center: { x: number; y: number }; exact: boolean; pinned: boolean; container: boolean; groupId?: string; laneId?: string;
  /** Renderer's exact box top-left (data-layout-x/y), the `{x, y}` pin of this element. */
  origin?: { x: number; y: number } }
export interface LayoutSnapshot { items: LayoutItem[]; bounds?: LayoutBox; viewport?: LayoutBox }
export interface AnchorEdit {
  key: string;
  end: 'sourceAnchor' | 'targetAnchor' | 'both';
  nodeId?: string;
  point?: { x: number; y: number };
}
</script>

<script setup lang="ts">
import { computed, getCurrentInstance, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, toRaw, watch } from 'vue';
import { pickContainerDrop } from './container-drop';
import type { ContainerDropRegion } from './container-drop';
import { renderDiagram } from './render';
import { resolveTheme } from './themes';
import { createHtml, exportSvgImage } from './export';
import type { StudioRuntime } from './export';
import type { DiagramSpec, ExportOptions, RenderedDiagram } from './types';

const props = withDefaults(defineProps<{
  spec: DiagramSpec; runtime?: StudioRuntime; elementSelection?: boolean; positionEditing?: boolean;
  interactionMode?: 'select' | 'connect';
  selectedKeys?: string[]; marqueeKeys?: string[];
}>(), { interactionMode: 'select' });
const emit = defineEmits<{
  rendered: [diagram: RenderedDiagram, spec: DiagramSpec];
  error: [error: Error];
  loading: [loading: boolean];
  selectElement: [key: string];
  selectionChange: [keys: string[]];
  requestDelete: [keys: string[]];
  connectNodes: [nodes: { from: string; to: string }];
  adjustElement: [change: ElementMove];
  adjustWaypoints: [change: { key: string; waypoints: { x: number; y: number }[] }];
  adjustAnchor: [change: AnchorEdit];
}>();
const diagram = shallowRef<RenderedDiagram>();
const applied = shallowRef<DiagramSpec>();
const pending = ref(false);
const failure = ref('');
const stage = ref<HTMLElement>();
const artboard = ref<HTMLElement>();
const availableWidth = ref(900);
const availableHeight = ref(600);
const zoom = ref<number | 'fit'>('fit');
const zoomValue = computed(() => zoom.value === 'fit' ? Math.min(1, Math.max(0.05, Math.min(availableWidth.value / (diagram.value?.width ?? 900), availableHeight.value / (diagram.value?.height ?? 600)))) : zoom.value);
const transparent = computed(() => applied.value ? resolveTheme(applied.value).background === 'transparent' : false);
const dragging = ref(false);
const activeType = computed(() => applied.value?.type ?? props.spec.type);
const isMilestone = computed(() => activeType.value === 'milestone');
const connectMode = computed(() => !isMilestone.value && props.interactionMode === 'connect');
const selectMode = computed(() => !connectMode.value);
const editingEnabled = computed(() => selectMode.value && !isMilestone.value && props.positionEditing !== false);
const selectedEdge = ref('');
const selectedEdgeKey = ref('');
const connectSource = ref('');
const marqueeBox = ref<{ left: number; top: number; width: number; height: number }>();
const selectedPoint = ref(-1);
const selectedAdjustment = computed(() => applied.value?.layout?.adjustments?.edges?.[selectedEdge.value]);
const selectedWaypoints = computed(() => selectedAdjustment.value?.waypoints ?? []);
const supportsWaypoints = computed(() => activeType.value !== 'sequence' && activeType.value !== 'fishbone' && !isMilestone.value);
const edgeHint = computed(() => supportsWaypoints.value
  ? '拖动端点调整或改接，移到节点中心恢复自动。按住 Alt 取消吸附，双击连线添加途经点，Esc 取消。'
  : '已选中连线：Delete 删除，Esc 取消。');
const interactionHint = computed(() => isMilestone.value
  ? '单击选中里程碑 · 拖动平移画布 · 滚轮缩放'
  : connectMode.value
    ? '依次点击两个节点创建连线 · 左右键同按拖动平移 · 滚轮缩放'
    : '单击选中 · 拖动调整 · 右键拖动框选（或 Shift+左键） · 左右键同按拖动平移 · 滚轮缩放');
type PositionPoint = { x: number; y: number };
let positionDrag: { pointerId: number; origin: PositionPoint; clientX: number; clientY: number; moved: boolean; key: string; element?: SVGGraphicsElement; originalTransform?: string | null; pointIndex?: number; points?: PositionPoint[]; dx: number; dy: number; preview?: DragPreview; center?: PositionPoint; anchor?: AnchorDrag } | undefined;
let pan: { pointerId: number; x: number; y: number; left: number; top: number; target?: Element; moved: boolean; marquee?: Marquee } | undefined;
type Corner = 'nw' | 'ne' | 'sw' | 'se';
let resizeDrag: { pointerId: number; key: string; corner: Corner; start: PositionPoint; box: LayoutBox; current: LayoutBox; moved: boolean; element: SVGGraphicsElement; preview?: SVGRectElement } | undefined;
interface Marquee { active: boolean; rightButton: boolean; startX: number; startY: number; x: number; y: number }
// Retain the completed right-drag flag until its contextmenu (which may follow pointerup).
let suppressContextMenu = false;
function canvasContextMenu(event: MouseEvent): void {
  if (!suppressContextMenu || event.button !== 2) return;
  event.preventDefault();
  event.stopPropagation();
  suppressContextMenu = false;
}
/**
 * Left+right held together pans the viewport. The second button of a chord arrives as a
 * pointermove (same pointerId) whose `buttons` is 3, not as a new pointerdown.
 */
let chordPan: { pointerId: number; x: number; y: number; left: number; top: number } | undefined;
const panning = ref(false);
// A click may still follow the chord's final button release; it must not select anything.
let suppressClick = false;
const isChord = (event: PointerEvent): boolean => (event.buttons & 3) === 3;
function canvasClick(event: MouseEvent): void {
  if (!suppressClick) return;
  suppressClick = false;
  event.preventDefault();
  event.stopPropagation();
}
function beginChordPan(event: PointerEvent): void {
  const viewport = stage.value;
  if (!viewport) return;
  // Like Esc: drop an element drag without committing, and discard any (un)armed marquee.
  finishPositionDrag();
  endPan();
  marqueeBox.value = undefined;
  chordPan = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, left: viewport.scrollLeft, top: viewport.scrollTop };
  suppressContextMenu = true;
  suppressClick = true;
  dragging.value = true;
  panning.value = true;
  try { viewport.setPointerCapture(event.pointerId); } catch { /* pointer already gone */ }
  viewport.focus({ preventScroll: true });
  event.preventDefault();
}
function endChordPan(event?: PointerEvent): void {
  const drag = chordPan;
  if (!drag) return;
  chordPan = undefined;
  dragging.value = false;
  panning.value = false;
  // While the remaining button is held, keep capture so its release (and contextmenu) stays on
  // the stage; no drag or marquee state is left for it to resume. pointerup releases implicitly.
  if (event?.buttons) return;
  if (stage.value?.hasPointerCapture(drag.pointerId)) stage.value.releasePointerCapture(drag.pointerId);
}
function lostCapture(event: PointerEvent): void {
  // beginChordPan() may release and immediately re-take capture from an aborted drag.
  if (chordPan && stage.value?.hasPointerCapture(event.pointerId)) return;
  endPan(event);
}
let request = 0;
const instance = getCurrentInstance();
let zoomRequest = 0;
let observer: ResizeObserver | undefined;
let firstRender = true;
let resolveReady!: () => void;
let rejectReady!: (reason: Error) => void;
const ready = new Promise<void>((resolve, reject) => { resolveReady = resolve; rejectReady = reject; });
void ready.catch(() => {});

async function setSpec(input: DiagramSpec): Promise<void> {
  finishPositionDrag();
  const ticket = ++request;
  pending.value = true;
  failure.value = '';
  emit('loading', true);
  try {
    // renderDiagram() validates the same object; a second validateSpec pass here was redundant.
    const candidate = structuredClone(toRaw(input));
    const rendered = await renderDiagram(candidate);
    if (ticket !== request) return;
    const anchor = pendingAnchor;
    pendingAnchor = undefined;
    // The new SVG replaces any live drag growth; reset before the single re-render.
    frameState = undefined;
    grow.value = zeroBox;
    shift.value = { x: 0, y: 0 };
    if (artboard.value) artboard.value.style.translate = '';
    diagram.value = rendered;
    applied.value = candidate;
    await nextTick();
    if (ticket !== request) return;
    if (anchor) {
      // Keep the dropped element where the pointer released it, even if the canvas grew left/up.
      const screen = layoutToScreen(anchor.layout);
      if (screen && stage.value) { stage.value.scrollLeft += screen.x - anchor.screen.x; stage.value.scrollTop += screen.y - anchor.screen.y; }
    }
    refreshPositionHandles();
    refreshSelectionOverlay();
    // Clone for listeners only; Studio does not listen, so large specs are not copied per render.
    if (instance?.vnode.props?.onRendered) emit('rendered', rendered, structuredClone(candidate));
    if (firstRender) { firstRender = false; resolveReady(); }
  } catch (reason) {
    if (ticket !== request) return;
    pendingAnchor = undefined;
    const error = reason instanceof Error ? reason : new Error(String(reason));
    failure.value = error.message;
    emit('error', error);
    if (firstRender) { firstRender = false; rejectReady(error); }
    throw error;
  } finally {
    if (ticket === request) { pending.value = false; emit('loading', false); }
  }
}
function getSpec(): DiagramSpec {
  if (!applied.value) throw new Error('图表尚未完成渲染。');
  return structuredClone(applied.value);
}
function getSvg(): string {
  if (!diagram.value) throw new Error('图表尚未完成渲染。');
  return diagram.value.svg;
}
async function exportImage(options?: ExportOptions): Promise<Blob> {
  const svg = diagram.value?.svg;
  await ready;
  return exportSvgImage(svg ?? getSvg(), options);
}
function saveHtml(): string { return createHtml(getSpec(), props.runtime); }
async function setZoom(value: number, anchor?: { x: number; y: number }): Promise<void> {
  const viewport = stage.value;
  const board = artboard.value;
  if (!viewport || !board || !diagram.value) return;
  const viewportRect = viewport.getBoundingClientRect();
  const point = anchor ?? { x: viewportRect.left + viewport.clientWidth / 2, y: viewportRect.top + viewport.clientHeight / 2 };
  const before = board.getBoundingClientRect();
  const oldScale = zoomValue.value;
  const localX = (point.x - before.left) / oldScale;
  const localY = (point.y - before.top) / oldScale;
  const ticket = ++zoomRequest;
  zoom.value = Math.min(4, Math.max(0.05, value));
  await nextTick();
  if (ticket !== zoomRequest || !artboard.value || !stage.value) return;
  const after = artboard.value.getBoundingClientRect();
  stage.value.scrollLeft += after.left + localX * zoomValue.value - point.x;
  stage.value.scrollTop += after.top + localY * zoomValue.value - point.y;
}
function changeZoom(delta: number): void { void setZoom(Math.round((zoomValue.value + delta) * 100) / 100); }
async function fitCanvas(): Promise<void> {
  zoomRequest++;
  zoom.value = 'fit';
  await nextTick();
  if (stage.value) { stage.value.scrollLeft = 0; stage.value.scrollTop = 0; }
}
function wheelZoom(event: WheelEvent): void {
  if (!diagram.value || !artboard.value) return;
  if (event.target instanceof Element && event.target.closest('input, textarea, select, button, [contenteditable="true"]')) return;
  event.preventDefault();
  const pixels = event.deltaY * (event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? availableHeight.value : 1);
  void setZoom(zoomValue.value * Math.exp(-Math.max(-300, Math.min(300, pixels)) * 0.0015), { x: event.clientX, y: event.clientY });
}
function layoutRoot(): SVGGraphicsElement | undefined {
  return artboard.value?.querySelector<SVGGraphicsElement>('[data-layout-root]') ?? artboard.value?.querySelector<SVGSVGElement>('svg') ?? undefined;
}
function layoutPoint(clientX: number, clientY: number): PositionPoint | undefined {
  const root = layoutRoot();
  const matrix = root?.getScreenCTM();
  if (!matrix) return;
  const point = new DOMPoint(clientX, clientY).matrixTransform(matrix.inverse());
  return { x: point.x, y: point.y };
}
function refreshPositionHandles(): void {
  const root = layoutRoot();
  if (!root) return;
  root.querySelector('[data-position-handles]')?.remove();
  artboard.value?.querySelectorAll('[data-selected-waypoint-edge]').forEach(element => element.removeAttribute('data-selected-waypoint-edge'));
  if (!editingEnabled.value) {
    artboard.value?.querySelectorAll('.canvas-edge-hit').forEach(element => element.remove());
    return;
  }
  const namespace = 'http://www.w3.org/2000/svg';
  artboard.value?.querySelectorAll<SVGGraphicsElement>('[data-waypoint-key]').forEach(edge => {
    if (edge.getAttribute('data-waypoint-key') === selectedEdge.value) edge.setAttribute('data-selected-waypoint-edge', '');
    if (edge.querySelector('.canvas-edge-hit')) return;
    edge.querySelectorAll<SVGPathElement>('path').forEach(path => {
      const hit = document.createElementNS(namespace, 'path');
      hit.setAttribute('d', path.getAttribute('d') ?? '');
      hit.setAttribute('class', 'canvas-edge-hit');
      hit.setAttribute('fill', 'none');
      hit.setAttribute('stroke', 'transparent');
      hit.setAttribute('stroke-width', '16');
      hit.setAttribute('vector-effect', 'non-scaling-stroke');
      path.parentElement?.append(hit);
    });
  });
  if (!selectedEdge.value) return;
  const edge = root.querySelector<SVGGraphicsElement>('[data-selected-waypoint-edge]');
  if (!edge) {
    selectedEdge.value = selectedEdgeKey.value = '';
    selectedPoint.value = -1;
    return;
  }
  selectedEdgeKey.value = edge.getAttribute('data-editor-key') ?? '';
  if (selectedPoint.value >= selectedWaypoints.value.length) selectedPoint.value = -1;
  const overlay = document.createElementNS(namespace, 'g');
  overlay.setAttribute('data-position-handles', '');
  const paths = edgePaths(edge);
  if (paths.length) {
    for (const end of ['sourceAnchor', 'targetAnchor'] as const) {
      const source = end === 'sourceAnchor';
      const path = source ? paths[0] : paths[paths.length - 1];
      const point = path.getPointAtLength(source ? 0 : path.getTotalLength());
      const handle = anchorCircle(point, 7, 'canvas-anchor');
      handle.setAttribute('data-edge-anchor', end);
      const title = document.createElementNS(namespace, 'title');
      title.textContent = `${source ? '起点' : '终点'}：拖动调整，移到节点中心恢复自动`;
      handle.append(title);
      overlay.append(handle);
    }
  }
  selectedWaypoints.value.forEach((point, index) => {
    const circle = document.createElementNS(namespace, 'circle');
    circle.setAttribute('cx', String(point.x));
    circle.setAttribute('cy', String(point.y));
    circle.setAttribute('r', '7');
    circle.setAttribute('class', `canvas-waypoint${selectedPoint.value === index ? ' is-selected' : ''}`);
    circle.setAttribute('data-waypoint-index', String(index));
    circle.setAttribute('vector-effect', 'non-scaling-stroke');
    circle.setAttribute('tabindex', '0');
    circle.setAttribute('role', 'button');
    circle.setAttribute('aria-label', `途经点 ${index + 1}，拖动调整，Delete 删除`);
    overlay.append(circle);
  });
  root.append(overlay);
}
function selectWaypointEdge(key: string): void {
  selectedEdge.value = key;
  selectedPoint.value = -1;
  refreshPositionHandles();
}
function clearWaypointEdge(): void {
  selectedEdge.value = '';
  selectedEdgeKey.value = '';
  selectedPoint.value = -1;
  refreshPositionHandles();
}
/** Selected/marquee highlight outlines drawn in an SVG overlay; original shapes untouched. */
function refreshSelectionOverlay(): void {
  const root = layoutRoot();
  if (!root) return;
  const namespace = 'http://www.w3.org/2000/svg';
  const overlay = root.querySelector<SVGGElement>('[data-selection-overlay]') ?? document.createElementNS(namespace, 'g');
  overlay.setAttribute('data-selection-overlay', '');
  overlay.setAttribute('pointer-events', 'none');
  const existing = new Map([...overlay.querySelectorAll<SVGRectElement>('rect')].map(rect => [rect.getAttribute('data-selection-key')!, rect]));
  const retained = new Set<string>();
  const inverse = root.getScreenCTM()?.inverse();
  if (!inverse) return;
  const draw = (keys: string[] | undefined, cls: string) => {
    for (const key of keys ?? []) {
      const element = artboard.value?.querySelector<SVGGraphicsElement>(`[data-editor-key="${CSS.escape(key)}"]`);
      if (!element || element.closest('[data-selection-overlay]')) continue;
      const box = layoutBox(element, inverse);
      if (!box) continue;
      const identity = `${cls}:${key}`;
      if (retained.has(identity)) continue;
      retained.add(identity);
      const rect = existing.get(identity) ?? document.createElementNS(namespace, 'rect');
      rect.setAttribute('data-selection-key', identity);
      rect.setAttribute('x', String(box.left - 4));
      rect.setAttribute('y', String(box.top - 4));
      rect.setAttribute('width', String(box.right - box.left + 8));
      rect.setAttribute('height', String(box.bottom - box.top + 8));
      rect.setAttribute('rx', '4');
      rect.setAttribute('class', cls);
      overlay.append(rect);
    }
  };
  draw(props.marqueeKeys, 'canvas-marquee-pick');
  draw(props.selectedKeys, 'canvas-selection-rect');
  for (const [identity, rect] of existing) if (!retained.has(identity)) rect.remove();
  if (overlay.childElementCount) root.append(overlay);
  else overlay.remove();
  refreshResizeHandles();
}
/* ---------- Corner-drag resize of the selected node or group ---------- */
// Symbols with outside captions, actors, images and decisions keep their own proportions.
const fixedShapes = new Set(['start', 'end', 'fork', 'join', 'actor', 'image', 'decision']);
/** The renderer's outline of a node or group: its first drawn shape, without captions or labels. */
function outlineBox(element: SVGGraphicsElement, inverse: DOMMatrix): Box | undefined {
  const shape = [...element.children].find(child => !['title', 'defs', 'text'].includes(child.tagName)) as SVGGraphicsElement | undefined;
  return shape && geometryBox(shape, inverse);
}
/** Container body, not the SVG group bbox (which also includes text and decoration). */
function containerBody(element: SVGGraphicsElement, inverse: DOMMatrix, horizontal: boolean): Box | undefined {
  const body = outlineBox(element, inverse);
  if (!body) return;
  if (element.matches('.uml-lane')) {
    const plate = element.querySelector<SVGRectElement>(':scope > rect:nth-of-type(2)');
    const header = plate && geometryBox(plate, inverse);
    if (header) {
      if (horizontal) body.left = header.right;
      else body.top = header.bottom;
    }
  } else if (element.matches('.uml-package')) {
    // The painted tab (or divider in the outline-only variant) ends where the full body begins.
    const tab = element.querySelector<SVGRectElement>(':scope > rect');
    const header = tab && geometryBox(tab, inverse);
    if (header) body.top = header.bottom;
    else {
      const divider = element.querySelector<SVGPathElement>(':scope > path:nth-of-type(2)');
      const line = divider && geometryBox(divider, inverse);
      if (line && line.top === line.bottom) body.top = line.top;
    }
  }
  return body.right > body.left && body.bottom > body.top ? body : undefined;
}
function resizeTarget(): SVGGraphicsElement | undefined {
  if (!editingEnabled.value || props.selectedKeys?.length !== 1 || props.marqueeKeys?.length) return;
  const selected = artboard.value?.querySelector<SVGGraphicsElement>(`[data-editor-key="${props.selectedKeys[0]!.replace(/"/g, '')}"]`);
  const element = selected?.closest<SVGGraphicsElement>('[data-adjustment-key]');
  const key = element?.getAttribute('data-adjustment-key') ?? '';
  if (!element || element.closest('[data-selection-overlay], [data-resize-handles]')) return;
  if (key.startsWith('groups/')) return element;
  if (!key.startsWith('nodes/')) return;
  const node = element.matches('.uml-node') ? element : element.querySelector('.uml-node');
  const kind = [...(node?.classList ?? [])].find(name => name.startsWith('uml-node-'))?.slice(9);
  return kind && !fixedShapes.has(kind) ? element : undefined;
}
function refreshResizeHandles(): void {
  const root = layoutRoot();
  root?.querySelector('[data-resize-handles]')?.remove();
  if (!root || resizeDrag) return;
  const element = resizeTarget(), inverse = root.getScreenCTM()?.inverse();
  const box = element && inverse && outlineBox(element, inverse);
  const a = layoutPoint(0, 0), b = layoutPoint(10, 0);
  if (!element || !box || !a || !b) return;
  const size = Math.abs(b.x - a.x);
  const group = document.createElementNS(svgNamespace, 'g');
  group.setAttribute('data-resize-handles', '');
  group.setAttribute('data-resize-key', element.getAttribute('data-adjustment-key')!);
  for (const corner of ['nw', 'ne', 'sw', 'se'] as const) {
    const handle = document.createElementNS(svgNamespace, 'rect');
    const x = corner.endsWith('w') ? box.left : box.right, y = corner.startsWith('n') ? box.top : box.bottom;
    for (const [name, value] of Object.entries({ x: x - size / 2, y: y - size / 2, width: size, height: size })) handle.setAttribute(name, String(value));
    handle.setAttribute('class', `canvas-resize-handle is-${corner}`);
    handle.setAttribute('data-resize-corner', corner);
    handle.setAttribute('role', 'button');
    handle.setAttribute('aria-label', '拖动调整大小');
    group.append(handle);
  }
  root.append(group);
}
function beginResizeDrag(event: PointerEvent): boolean {
  if (pending.value || !(event.target instanceof Element)) return false;
  const handle = event.target.closest<SVGRectElement>('[data-resize-corner]');
  const key = handle?.closest('[data-resize-handles]')?.getAttribute('data-resize-key');
  const element = resizeTarget(), inverse = layoutRoot()?.getScreenCTM()?.inverse();
  const start = layoutPoint(event.clientX, event.clientY);
  if (!handle || !key || !element || element.getAttribute('data-adjustment-key') !== key || !inverse || !start) return false;
  const box = outlineBox(element, inverse);
  if (!box) return false;
  stage.value?.focus({ preventScroll: true });
  stage.value?.setPointerCapture(event.pointerId);
  resizeDrag = { pointerId: event.pointerId, key, corner: handle.getAttribute('data-resize-corner') as Corner, start, box, current: { ...box }, moved: false, element };
  dragging.value = true;
  event.preventDefault();
  return true;
}
function moveResizeDrag(event: PointerEvent): boolean {
  const drag = resizeDrag;
  if (!drag || event.pointerId !== drag.pointerId) return false;
  const point = layoutPoint(event.clientX, event.clientY);
  if (!point) return true;
  const dx = point.x - drag.start.x, dy = point.y - drag.start.y, minimum = 24;
  if (!drag.moved && Math.hypot(dx, dy) < 2) return true;
  drag.moved = true;
  const { box } = drag, next = { ...box };
  // The opposite corner stays fixed.
  if (drag.corner.endsWith('w')) next.left = Math.min(box.left + dx, box.right - minimum); else next.right = Math.max(box.right + dx, box.left + minimum);
  if (drag.corner.startsWith('n')) next.top = Math.min(box.top + dy, box.bottom - minimum); else next.bottom = Math.max(box.bottom + dy, box.top + minimum);
  drag.current = next;
  if (!drag.preview) {
    layoutRoot()?.querySelector('[data-resize-handles]')?.remove();
    drag.preview = document.createElementNS(svgNamespace, 'rect');
    drag.preview.setAttribute('class', 'canvas-resize-preview');
    drag.preview.setAttribute('data-resize-handles', '');
    layoutRoot()?.append(drag.preview);
  }
  for (const [name, value] of Object.entries({ x: next.left, y: next.top, width: next.right - next.left, height: next.bottom - next.top })) drag.preview.setAttribute(name, String(value));
  event.preventDefault();
  return true;
}
function finishResizeDrag(event?: PointerEvent): boolean {
  const drag = resizeDrag;
  if (!drag || (event && event.pointerId !== drag.pointerId)) return false;
  resizeDrag = undefined;
  dragging.value = false;
  if (stage.value?.hasPointerCapture(drag.pointerId)) stage.value.releasePointerCapture(drag.pointerId);
  const inverse = layoutRoot()?.getScreenCTM()?.inverse();
  if (event?.type !== 'pointerup' || !drag.moved || !inverse) { drag.preview?.remove(); refreshResizeHandles(); return true; }
  const round = (value: number) => Math.round(value * 100) / 100;
  const { left, top, right, bottom } = drag.current;
  // Members of a resized group keep their current place: they are pinned where they are now.
  const members: { key: string; cx: number; cy: number }[] = [];
  if (drag.key.startsWith('groups/')) {
    const groups = descendantGroups(drag.key.slice(7)), seen = new Set<string>();
    artboard.value?.querySelectorAll<SVGGraphicsElement>('.uml-node[data-node-id], .uml-container[data-group-id]').forEach(item => {
      const group = item.getAttribute('data-group-id'), target = item.closest<SVGGraphicsElement>('[data-adjustment-key]') ?? item;
      const key = target.getAttribute('data-adjustment-key');
      if (!group || !groups.has(group) || !key || key === drag.key || seen.has(key)) return;
      const center = elementCenter(target, inverse);
      if (center) { seen.add(key); members.push({ key, cx: round(center.x), cy: round(center.y) }); }
    });
  }
  const cx = round((left + right) / 2), cy = round((top + bottom) / 2);
  pendingAnchor = anchorFor({ x: cx, y: cy });
  emit('adjustElement', { key: drag.key, cx, cy, dx: 0, dy: 0, exact: true, size: { width: round(right - left), height: round(bottom - top) }, ...(members.length ? { members } : {}) });
  return true;
}
function clearConnectSource(): void {
  connectSource.value = '';
  artboard.value?.querySelectorAll('[data-connect-source]').forEach(element => element.removeAttribute('data-connect-source'));
}
function currentSelectionKeys(): string[] {
  if (props.marqueeKeys?.length) return [...props.marqueeKeys];
  if (selectedEdge.value && selectedEdgeKey.value) return [selectedEdgeKey.value];
  return [...(props.selectedKeys ?? [])];
}
type Box = LayoutBox;
type Moved = { element: SVGGraphicsElement; transform: string | null; factor: number; box?: Box };
type LiveEdge = { group: SVGGraphicsElement; originals: SVGPathElement[]; preview: SVGPathElement; start: PositionPoint; end: PositionPoint; startVertical: boolean; endVertical: boolean; moveStart: boolean; moveEnd: boolean };
function edgePaths(group: SVGGraphicsElement): SVGPathElement[] {
  return [...group.querySelectorAll<SVGPathElement>('path:not(.canvas-edge-hit):not(.canvas-live-edge)')];
}
function liveEdge(group: SVGGraphicsElement, moveStart: boolean, moveEnd: boolean): LiveEdge | undefined {
  const originals = edgePaths(group);
  const first = originals[0], last = originals[originals.length - 1];
  if (!first || !last) return;
  const firstLength = first.getTotalLength(), lastLength = last.getTotalLength();
  const start = first.getPointAtLength(0), startNext = first.getPointAtLength(Math.min(8, firstLength));
  const end = last.getPointAtLength(lastLength), endPrevious = last.getPointAtLength(Math.max(0, lastLength - 8));
  const preview = last.cloneNode(false) as SVGPathElement;
  preview.removeAttribute('mask');
  preview.setAttribute('class', 'canvas-live-edge');
  const markerStart = first.getAttribute('marker-start');
  if (markerStart) preview.setAttribute('marker-start', markerStart);
  group.append(preview);
  for (const path of originals) path.setAttribute('visibility', 'hidden');
  return { group, originals, preview, start, end,
    startVertical: Math.abs(startNext.y - start.y) > Math.abs(startNext.x - start.x),
    endVertical: Math.abs(end.y - endPrevious.y) > Math.abs(end.x - endPrevious.x), moveStart, moveEnd };
}
function restoreEdge(edge: LiveEdge): void {
  edge.preview.remove();
  for (const path of edge.originals) path.removeAttribute('visibility');
}
interface DropPreview { body: Box; regions: ContainerDropRegion[]; target: ContainerDropRegion | null; outline?: SVGRectElement }
interface DragPreview { moved: Moved[]; edges: LiveEdge[]; box?: Box; candidates: Box[]; extent?: Box; threshold: number; guides?: SVGGElement; centers: Map<string, PositionPoint>; drop?: DropPreview }
const svgNamespace = 'http://www.w3.org/2000/svg';
function layoutBox(element: Element, inverse = layoutRoot()?.getScreenCTM()?.inverse()): Box | undefined {
  if (!inverse) return;
  const rect = element.getBoundingClientRect();
  if (!rect.width && !rect.height) return;
  const a = new DOMPoint(rect.left, rect.top).matrixTransform(inverse);
  const b = new DOMPoint(rect.right, rect.bottom).matrixTransform(inverse);
  return { left: Math.min(a.x, b.x), top: Math.min(a.y, b.y), right: Math.max(a.x, b.x), bottom: Math.max(a.y, b.y) };
}
function unionBox(a: Box | undefined, b: Box): Box {
  return a ? { left: Math.min(a.left, b.left), top: Math.min(a.top, b.top), right: Math.max(a.right, b.right), bottom: Math.max(a.bottom, b.bottom) } : { ...b };
}
/** Geometry box (getBBox, transformed into layout-root coordinates); excludes stroke and is zoom independent. */
function geometryBox(element: SVGGraphicsElement, inverse: DOMMatrix): Box | undefined {
  let bbox: DOMRect;
  try { bbox = element.getBBox(); } catch { return; }
  const matrix = element.getScreenCTM();
  if (!matrix || (!bbox.width && !bbox.height)) return;
  const local = inverse.multiply(matrix);
  const corners = [[bbox.x, bbox.y], [bbox.x + bbox.width, bbox.y], [bbox.x, bbox.y + bbox.height], [bbox.x + bbox.width, bbox.y + bbox.height]]
    .map(([x, y]) => new DOMPoint(x, y).matrixTransform(local));
  return { left: Math.min(...corners.map(p => p.x)), top: Math.min(...corners.map(p => p.y)), right: Math.max(...corners.map(p => p.x)), bottom: Math.max(...corners.map(p => p.y)) };
}
/** Rendered centre: the renderer's data-layout-cx/cy when present, else the geometry box centre. */
function elementCenter(element: SVGGraphicsElement, inverse: DOMMatrix): PositionPoint | undefined {
  const cx = element.getAttribute('data-layout-cx'), cy = element.getAttribute('data-layout-cy');
  if (cx !== null && cy !== null && Number.isFinite(Number(cx)) && Number.isFinite(Number(cy))) return { x: Number(cx), y: Number(cy) };
  // Unadjusted renders carry no centre metadata (byte-stable output): estimate the renderer's
  // box centre from geometry. Edge labels include a leader line, so measure their label plate.
  const plate = element.matches('.uml-edge-label') ? element.querySelector<SVGGraphicsElement>(':scope > rect') : null;
  const box = element.matches('.uml-container') ? outlineBox(element, inverse) : geometryBox(plate ?? element, inverse);
  if (!box) return;
  const centre = { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 };
  const kind = element.matches('.uml-node') ? [...element.classList].find(name => name.startsWith('uml-node-'))?.slice(9) : undefined;
  const layout = applied.value?.layout;
  if ((kind === 'start' || kind === 'end' || kind === 'fork' || kind === 'join') && !layout?.nodeMaxWidth && !layout?.nodeMaxHeight) {
    // The caption sits outside the node box; the symbol itself spans the box.
    const symbol = [...element.children].find(child => child.tagName === 'circle' || child.tagName === 'rect') as SVGGraphicsElement | undefined;
    const shape = symbol && geometryBox(symbol, inverse);
    if (shape) return { x: (shape.left + shape.right) / 2, y: (shape.top + shape.bottom) / 2 };
  }
  if (kind === 'actor') {
    // Label content is centred in the box area below the 88-unit stick figure:
    // label centre = top + 88 + (height - 88) / 2, so the box centre is 44 units above it.
    let label: Box | undefined;
    for (const child of element.children) if (child.tagName === 'text') { const value = geometryBox(child as SVGGraphicsElement, inverse); if (value) label = unionBox(label, value); }
    if (label) return { x: centre.x, y: (label.top + label.bottom) / 2 - 44 };
  }
  return centre;
}
function hasExactCenter(element: Element): boolean {
  return element.hasAttribute('data-layout-cx') && element.hasAttribute('data-layout-cy');
}
function descendantGroups(id: string): Set<string> {
  const groups = applied.value?.groups ?? [];
  const result = new Set([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const group of groups) if (group.parent && result.has(group.parent) && !result.has(group.id)) { result.add(group.id); grew = true; }
  }
  return result;
}
function captureDropPreview(element: SVGGraphicsElement, key: string, moving: Set<SVGGraphicsElement>, inverse: DOMMatrix): DropPreview | undefined {
  const spec = applied.value;
  if (!spec || (!spec.groups?.length && !spec.lanes?.length) || !/^(nodes|groups)\//.test(key)) return;
  const isNode = key.startsWith('nodes/');
  const source = isNode && !element.matches('.uml-node') ? element.querySelector<SVGGraphicsElement>('.uml-node') : element;
  // Scaled nodes have an outer adjustment wrapper; measuring the inner first shape excludes
  // separately drawn captions without losing the scale/translation from its SVG matrices.
  const body = source && outlineBox(source, inverse);
  if (!body || body.right <= body.left || body.bottom <= body.top) return;
  const parents = new Map((spec.groups ?? []).map(group => [group.id, group.parent]));
  const lanes = new Set((spec.lanes ?? []).map(lane => lane.id));
  const movingKeys = new Set([...moving].map(item => item.getAttribute('data-adjustment-key')));
  const horizontal = (spec.direction ?? (spec.type === 'usecase' ? 'LR' : 'TB')) === 'LR';
  const regions: ContainerDropRegion[] = [];
  artboard.value?.querySelectorAll<SVGGraphicsElement>('.uml-container[data-adjustment-key]').forEach(item => {
    const targetKey = item.getAttribute('data-adjustment-key');
    if (!targetKey || movingKeys.has(targetKey)) return; // includes the carried descendants of a dragged group
    const laneId = item.getAttribute('data-lane-id'), groupId = item.getAttribute('data-group-id');
    const isLane = item.matches('.uml-lane');
    const id = isLane ? laneId : groupId;
    if (!id || (isLane ? !isNode || !lanes.has(id) : !parents.has(id) || (isNode && spec.type === 'swimlane'))) return;
    const box = containerBody(item, inverse, horizontal);
    if (!box) return;
    const ancestors = new Set<string>();
    for (let parent = isLane ? undefined : parents.get(id); parent && !ancestors.has(parent); parent = parents.get(parent))
      ancestors.add(parent);
    regions.push({ kind: isLane ? 'lane' : 'group', id, box, depth: ancestors.size });
  });
  return { body, regions, target: null };
}
/** Elements that visibly move with the dragged one, plus connected edges re-drawn live. */
function createPreview(element: SVGGraphicsElement, key: string, clientX: number, clientY: number): DragPreview {
  const board = artboard.value!;
  const [prefix, id] = [key.slice(0, key.indexOf('/')), key.slice(key.indexOf('/') + 1)];
  const moving = new Set<SVGGraphicsElement>([element]);
  const nodeIds = new Set<string>();
  if (prefix === 'nodes') nodeIds.add(id);
  if (prefix === 'groups' || prefix === 'lanes') {
    const groups = prefix === 'groups' ? descendantGroups(id) : new Set<string>();
    board.querySelectorAll<SVGGraphicsElement>('.uml-node[data-node-id], .uml-container[data-group-id]').forEach(item => {
      const group = item.getAttribute('data-group-id'), lane = item.getAttribute('data-lane-id');
      const inside = prefix === 'lanes' ? lane === id : !!group && groups.has(group);
      if (!inside) return;
      const target = item.closest<SVGGraphicsElement>('[data-adjustment-key]') ?? item;
      moving.add(target);
      const node = item.getAttribute('data-node-id');
      if (node) nodeIds.add(node);
    });
  }
  const inverse = layoutRoot()?.getScreenCTM()?.inverse();
  const drop = inverse && captureDropPreview(element, key, moving, inverse);
  const centers = new Map<string, PositionPoint>();
  const moved: Moved[] = [...moving].map(item => {
    const itemKey = item.getAttribute('data-adjustment-key');
    // Container drags also pin the followers, so the committed layout matches the preview.
    if (inverse && itemKey && (itemKey === key || /^(nodes|groups|lanes)\//.test(itemKey)) && !centers.has(itemKey)) {
      const center = elementCenter(item, inverse);
      if (center) centers.set(itemKey, center);
    }
    return { element: item, transform: item.getAttribute('transform'), factor: 1, box: layoutBox(item, inverse) };
  });
  const edges: LiveEdge[] = [];
  if (nodeIds.size) {
    board.querySelectorAll<SVGGraphicsElement>('[data-waypoint-key]').forEach(group => {
      const moveStart = nodeIds.has(group.getAttribute('data-from') ?? ''), moveEnd = nodeIds.has(group.getAttribute('data-to') ?? '');
      if (!moveStart && !moveEnd) return;
      if (moveStart && moveEnd) { moved.push({ element: group, transform: group.getAttribute('transform'), factor: 1, box: layoutBox(group, inverse) }); return; }
      const edge = liveEdge(group, moveStart, moveEnd);
      if (edge) edges.push(edge);
    });
    board.querySelectorAll<SVGGraphicsElement>('.uml-edge-label[data-adjustment-key]').forEach(label => {
      const a = nodeIds.has(label.getAttribute('data-from') ?? ''), b = nodeIds.has(label.getAttribute('data-to') ?? '');
      if ((a || b) && !moving.has(label)) moved.push({ element: label, transform: label.getAttribute('transform'), factor: a && b ? 1 : 0.5, box: layoutBox(label, inverse) });
    });
  }
  const box = layoutBox(element);
  const candidates: Box[] = [];
  board.querySelectorAll<SVGGraphicsElement>(`[data-adjustment-key^="${prefix}/"]`).forEach(item => {
    if (moving.has(item) || item.closest('[data-position-handles]')) return;
    const candidate = layoutBox(item);
    if (candidate) candidates.push(candidate);
  });
  const all = box ? [box, ...candidates] : candidates;
  const extent = all.length ? { left: Math.min(...all.map(b => b.left)), top: Math.min(...all.map(b => b.top)), right: Math.max(...all.map(b => b.right)), bottom: Math.max(...all.map(b => b.bottom)) } : undefined;
  const a = layoutPoint(clientX, clientY), b = layoutPoint(clientX + 6, clientY);
  return { moved, edges, box, candidates, extent, threshold: a && b ? Math.abs(b.x - a.x) : 6, centers, drop };
}
function snapAxis(delta: number, own: number[], targets: number[], threshold: number): { delta: number; at?: number } {
  let best: { diff: number; at: number } | undefined;
  for (const value of own) for (const target of targets) {
    const diff = target - (value + delta);
    if (Math.abs(diff) <= threshold && (!best || Math.abs(diff) < Math.abs(best.diff))) best = { diff, at: target };
  }
  return best ? { delta: delta + best.diff, at: best.at } : { delta };
}
function orthogonal(start: PositionPoint, end: PositionPoint, startVertical: boolean, endVertical: boolean): string {
  const r = (value: number) => Math.round(value * 10) / 10;
  if (startVertical && endVertical) { const my = (start.y + end.y) / 2; return `M${r(start.x)} ${r(start.y)} V${r(my)} H${r(end.x)} V${r(end.y)}`; }
  if (!startVertical && !endVertical) { const mx = (start.x + end.x) / 2; return `M${r(start.x)} ${r(start.y)} H${r(mx)} V${r(end.y)} H${r(end.x)}`; }
  return startVertical ? `M${r(start.x)} ${r(start.y)} V${r(end.y)} H${r(end.x)}` : `M${r(start.x)} ${r(start.y)} H${r(end.x)} V${r(end.y)}`;
}
function drawGuides(preview: DragPreview, x?: number, y?: number): void {
  preview.guides?.remove();
  preview.guides = undefined;
  const root = layoutRoot();
  if (!root || !preview.extent || (x === undefined && y === undefined)) return;
  const group = document.createElementNS(svgNamespace, 'g');
  group.setAttribute('class', 'canvas-snap-guides');
  const add = (x1: number, y1: number, x2: number, y2: number) => {
    const guide = document.createElementNS(svgNamespace, 'line');
    for (const [name, value] of Object.entries({ x1, y1, x2, y2 })) guide.setAttribute(name, String(value));
    guide.setAttribute('vector-effect', 'non-scaling-stroke');
    group.append(guide);
  };
  const { left, top, right, bottom } = preview.extent;
  if (x !== undefined) add(x, top - 24, x, bottom + 24);
  if (y !== undefined) add(left - 24, y, right + 24, y);
  root.append(group);
  preview.guides = group;
}
function updateDropPreview(drop: DropPreview, dx: number, dy: number): void {
  const target = dx || dy ? pickContainerDrop(drop.body, drop.regions, dx, dy) : null;
  if (target === drop.target) return;
  drop.target = target;
  if (!target) {
    drop.outline?.remove();
    drop.outline = undefined;
    return;
  }
  const outline = drop.outline ?? document.createElementNS(svgNamespace, 'rect');
  const { left, top, right, bottom } = target.box;
  for (const [name, value] of Object.entries({ x: left, y: top, width: right - left, height: bottom - top })) outline.setAttribute(name, String(value));
  outline.setAttribute('class', 'canvas-container-drop');
  outline.setAttribute('aria-hidden', 'true');
  if (!drop.outline) layoutRoot()?.append(outline);
  drop.outline = outline;
}
function applyPreview(drag: NonNullable<typeof positionDrag>, dx: number, dy: number): void {
  const preview = drag.preview;
  if (!preview) {
    if (drag.element) drag.element.setAttribute('transform', `translate(${dx} ${dy}) ${drag.originalTransform ?? ''}`);
    return;
  }
  for (const item of preview.moved) item.element.setAttribute('transform', `translate(${dx * item.factor} ${dy * item.factor}) ${item.transform ?? ''}`);
  for (const edge of preview.edges) {
    const start = edge.moveStart ? { x: edge.start.x + dx, y: edge.start.y + dy } : edge.start;
    const end = edge.moveEnd ? { x: edge.end.x + dx, y: edge.end.y + dy } : edge.end;
    edge.preview.setAttribute('d', orthogonal(start, end, edge.startVertical, edge.endVertical));
  }
}
function restorePreview(drag: NonNullable<typeof positionDrag>): void {
  const preview = drag.preview;
  preview?.guides?.remove();
  if (preview) {
    for (const item of preview.moved) {
      if (item.transform === null) item.element.removeAttribute('transform');
      else item.element.setAttribute('transform', item.transform);
    }
    for (const edge of preview.edges) restoreEdge(edge);
  } else if (drag.element) {
    if (drag.originalTransform === null || drag.originalTransform === undefined) drag.element.removeAttribute('transform');
    else drag.element.setAttribute('transform', drag.originalTransform);
  }
}
/* ---------- Live canvas growth while dragging ---------- */
// The rendered SVG clips at its viewBox, so a drag past the edge temporarily widens the
// viewBox, the svg size and the frame() background rect; scrolling (or, when the artboard
// cannot scroll, a CSS translate) compensates so the layout root never moves on screen.
const zeroBox: Box = { left: 0, top: 0, right: 0, bottom: 0 };
/** Extra artboard size in physical (unzoomed) px. */
const grow = shallowRef<Box>(zeroBox);
const shift = shallowRef<PositionPoint>({ x: 0, y: 0 });
interface FrameState {
  svg: SVGSVGElement; background?: SVGRectElement; viewBox: [number, number, number, number]; ratio: number;
  /** layout-root -> svg user units */
  toSvg: DOMMatrix; original: [string, string | null][]; backgroundOriginal: [string, string | null][]; applied: Box;
}
let frameState: FrameState | undefined;
/** After a committed drag, keep this layout point at the same screen position across the re-render. */
let pendingAnchor: { layout: PositionPoint; screen: PositionPoint } | undefined;
function rootOrigin(): PositionPoint | undefined {
  const matrix = layoutRoot()?.getScreenCTM();
  return matrix ? { x: matrix.e, y: matrix.f } : undefined;
}
function layoutToScreen(point: PositionPoint): PositionPoint | undefined {
  const matrix = layoutRoot()?.getScreenCTM();
  if (!matrix) return;
  const value = new DOMPoint(point.x, point.y).matrixTransform(matrix);
  return { x: value.x, y: value.y };
}
function captureFrame(): FrameState | undefined {
  if (frameState) return frameState;
  const svg = artboard.value?.querySelector<SVGSVGElement>('.canvas-svg > svg');
  const root = layoutRoot();
  const box = svg?.viewBox.baseVal;
  const svgMatrix = svg?.getScreenCTM(), rootMatrix = root?.getScreenCTM();
  if (!svg || !root || !box || !box.width || !box.height || !svgMatrix || !rootMatrix || !diagram.value) return;
  // frame() emits the background as the first direct <rect> child spanning the whole viewBox.
  const first = [...svg.children].find(child => child.tagName.toLowerCase() === 'rect') as SVGRectElement | undefined;
  const background = first && !first.hasAttribute('x') && !first.hasAttribute('y') && Number(first.getAttribute('width')) === box.width && Number(first.getAttribute('height')) === box.height ? first : undefined;
  const names = ['viewBox', 'width', 'height'], backgroundNames = ['x', 'y', 'width', 'height'];
  frameState = {
    svg, background, viewBox: [box.x, box.y, box.width, box.height], ratio: diagram.value.width / box.width,
    toSvg: svgMatrix.inverse().multiply(rootMatrix),
    original: names.map(name => [name, svg.getAttribute(name)]),
    backgroundOriginal: background ? backgroundNames.map(name => [name, background.getAttribute(name)]) : [],
    applied: zeroBox,
  };
  return frameState;
}
function writeArtboardSize(): void {
  const board = artboard.value, view = diagram.value;
  if (!board || !view) return;
  const g = grow.value, width = view.width + g.left + g.right, height = view.height + g.top + g.bottom;
  board.style.width = `${width * zoomValue.value}px`;
  board.style.height = `${height * zoomValue.value}px`;
  board.style.translate = shift.value.x || shift.value.y ? `${shift.value.x}px ${shift.value.y}px` : '';
  const inner = board.querySelector<HTMLElement>('.canvas-svg');
  if (inner) { inner.style.width = `${width}px`; inner.style.height = `${height}px`; }
}
/** Keep the layout root fixed on screen after a size change measured from `before`. */
function compensate(before: PositionPoint | undefined, allowShift: boolean): void {
  const viewport = stage.value;
  const after = rootOrigin();
  if (!viewport || !before || !after) return;
  if (Math.abs(after.x - before.x) > 0.01) viewport.scrollLeft += after.x - before.x;
  if (Math.abs(after.y - before.y) > 0.01) viewport.scrollTop += after.y - before.y;
  if (!allowShift) return;
  const final = rootOrigin()!;
  const rx = final.x - before.x, ry = final.y - before.y;
  if (Math.abs(rx) < 0.01 && Math.abs(ry) < 0.01) return;
  shift.value = { x: shift.value.x - rx, y: shift.value.y - ry };
  writeArtboardSize();
}
/** Grow the canvas (svg user units beyond each viewBox edge). */
function setGrow(need: Box): void {
  const state = frameState;
  if (!state || !state.svg.isConnected) return;
  const same = (a: Box, b: Box) => Math.abs(a.left - b.left) < 0.5 && Math.abs(a.top - b.top) < 0.5 && Math.abs(a.right - b.right) < 0.5 && Math.abs(a.bottom - b.bottom) < 0.5;
  if (same(need, state.applied)) return;
  const before = rootOrigin();
  state.applied = need;
  const [x, y, w, h] = state.viewBox;
  const nx = x - need.left, ny = y - need.top, nw = w + need.left + need.right, nh = h + need.top + need.bottom;
  const round = (value: number) => String(Math.round(value * 1000) / 1000);
  state.svg.setAttribute('viewBox', `${round(nx)} ${round(ny)} ${round(nw)} ${round(nh)}`);
  state.svg.setAttribute('width', round(nw * state.ratio));
  state.svg.setAttribute('height', round(nh * state.ratio));
  if (state.background) {
    state.background.setAttribute('x', round(nx));
    state.background.setAttribute('y', round(ny));
    state.background.setAttribute('width', round(nw));
    state.background.setAttribute('height', round(nh));
  }
  grow.value = { left: need.left * state.ratio, top: need.top * state.ratio, right: need.right * state.ratio, bottom: need.bottom * state.ratio };
  writeArtboardSize();
  compensate(before, true);
}
/** Undo the live growth; `keepView` scrolls so the content stays put. */
function resetFrame(keepView: boolean): void {
  const state = frameState;
  frameState = undefined;
  if (!state) return;
  const before = keepView ? rootOrigin() : undefined;
  if (state.svg.isConnected) {
    for (const [name, value] of state.original) value === null ? state.svg.removeAttribute(name) : state.svg.setAttribute(name, value);
    for (const [name, value] of state.backgroundOriginal) value === null ? state.background!.removeAttribute(name) : state.background!.setAttribute(name, value);
  }
  grow.value = zeroBox;
  shift.value = { x: 0, y: 0 };
  writeArtboardSize();
  if (keepView) compensate(before, false);
}
/** Required growth for the current drag preview (moved boxes + live edges + a margin). */
function updateGrow(drag: NonNullable<typeof positionDrag>): void {
  const state = captureFrame();
  if (!state) return;
  let bounds: Box | undefined;
  const preview = drag.preview;
  if (preview) {
    for (const item of preview.moved) if (item.box) {
      const dx = drag.dx * item.factor, dy = drag.dy * item.factor;
      bounds = unionBox(bounds, { left: item.box.left + dx, top: item.box.top + dy, right: item.box.right + dx, bottom: item.box.bottom + dy });
    }
    for (const edge of preview.edges) for (const [point, moves] of [[edge.start, edge.moveStart], [edge.end, edge.moveEnd]] as const) {
      const x = point.x + (moves ? drag.dx : 0), y = point.y + (moves ? drag.dy : 0);
      bounds = unionBox(bounds, { left: x, top: y, right: x, bottom: y });
    }
  } else if (drag.pointIndex !== undefined && drag.points) {
    const point = drag.points[drag.pointIndex]!;
    const x = point.x + drag.dx, y = point.y + drag.dy;
    bounds = { left: x - 8, top: y - 8, right: x + 8, bottom: y + 8 };
  }
  if (!bounds) return;
  const pad = 24;
  const corners = [[bounds.left - pad, bounds.top - pad], [bounds.right + pad, bounds.bottom + pad]].map(([x, y]) => new DOMPoint(x, y).matrixTransform(state.toSvg));
  const [x, y, w, h] = state.viewBox;
  const ceil = (value: number) => Math.max(0, Math.ceil(value));
  setGrow({
    left: ceil(x - Math.min(corners[0]!.x, corners[1]!.x)), top: ceil(y - Math.min(corners[0]!.y, corners[1]!.y)),
    right: ceil(Math.max(corners[0]!.x, corners[1]!.x) - (x + w)), bottom: ceil(Math.max(corners[0]!.y, corners[1]!.y) - (y + h)),
  });
}
/* Endpoint gestures share pointer capture, cancellation and frame throttling with waypoints. */
interface AnchorNode { id: string; node: SVGGraphicsElement; box: Box }
interface AnchorDrag {
  end: 'sourceAnchor' | 'targetAnchor';
  group: SVGGraphicsElement;
  handle: SVGCircleElement;
  nodes: AnchorNode[];
  original: AnchorNode;
  target?: AnchorNode;
  outline?: PositionPoint[];
  stops?: PositionPoint[];
  center?: PositionPoint;
  guides?: SVGGElement;
  live?: LiveEdge;
  edit?: AnchorEdit;
}
function anchorCircle(point: PositionPoint, radius: number, cls: string): SVGCircleElement {
  const circle = document.createElementNS(svgNamespace, 'circle');
  circle.setAttribute('cx', String(point.x));
  circle.setAttribute('cy', String(point.y));
  circle.setAttribute('r', String(radius / zoomValue.value));
  circle.setAttribute('class', cls);
  circle.setAttribute('vector-effect', 'non-scaling-stroke');
  return circle;
}
function prepareAnchor(handle: SVGCircleElement): AnchorDrag | undefined {
  const root = layoutRoot(), inverse = root?.getScreenCTM()?.inverse();
  const group = root?.querySelector<SVGGraphicsElement>('[data-selected-waypoint-edge]');
  if (!root || !inverse || !group) return;
  const end = handle.getAttribute('data-edge-anchor') === 'sourceAnchor' ? 'sourceAnchor' : 'targetAnchor';
  const nodes: AnchorNode[] = [];
  root.querySelectorAll<SVGGraphicsElement>('.uml-node[data-node-id]').forEach(node => {
    const element = node.closest<SVGGraphicsElement>('[data-adjustment-key]') ?? node;
    const box = geometryBox(element, inverse);
    if (!box) return;
    const { layoutX, layoutY, layoutCx, layoutCy } = element.dataset;
    if (layoutX && layoutY) {
      box.left = Number(layoutX);
      box.top = Number(layoutY);
      if (layoutCx && layoutCy) {
        box.right = 2 * Number(layoutCx) - box.left;
        box.bottom = 2 * Number(layoutCy) - box.top;
      }
    }
    if (box.right > box.left && box.bottom > box.top) nodes.push({ id: node.dataset.nodeId!, node, box });
  });
  const original = nodes.find(node => node.id === (end === 'sourceAnchor' ? group.dataset.from : group.dataset.to));
  if (original) return { end, group, handle, nodes, original };
}
const distance = (a: PositionPoint, b: PositionPoint) => Math.hypot(a.x - b.x, a.y - b.y);
function nearestBoundary(point: PositionPoint, outline: PositionPoint[]): PositionPoint {
  let best = outline[0], previous = outline[outline.length - 1];
  for (const next of outline) {
    const dx = next.x - previous.x, dy = next.y - previous.y;
    const t = Math.max(0, Math.min(1, ((point.x - previous.x) * dx + (point.y - previous.y) * dy) / (dx * dx + dy * dy || 1)));
    const candidate = { x: previous.x + t * dx, y: previous.y + t * dy };
    if (distance(point, candidate) < distance(point, best)) best = candidate;
    previous = next;
  }
  return best;
}
function showAnchorGuides(drag: AnchorDrag, target: AnchorNode): void {
  const root = layoutRoot()!;
  drag.target = target;
  const { left, top, right, bottom } = target.box;
  const center = drag.center = { x: (left + right) / 2, y: (top + bottom) / 2 };
  const corners = [{ x: left, y: top }, { x: right, y: top }, { x: right, y: bottom }, { x: left, y: bottom }];
  let outline = corners;
  // Sample non-rectangular outlines once per target, in layout coordinates even for scaled nodes.
  const shape = target.node.querySelector<SVGGeometryElement>(':scope > :is(path, ellipse, circle, polygon, rect)');
  const inverse = root.getScreenCTM()?.inverse(), matrix = shape?.getScreenCTM();
  if (shape && matrix && inverse && !shape.matches('rect') && !target.node.matches('.uml-node-image')) {
    const local = inverse.multiply(matrix), length = shape.getTotalLength();
    if (length) outline = Array.from({ length: 96 }, (_, i) => shape.getPointAtLength(i * length / 96).matrixTransform(local));
  }
  drag.outline = outline;
  const guides = drag.guides ??= document.createElementNS(svgNamespace, 'g');
  guides.setAttribute('class', 'canvas-anchor-guides');
  guides.setAttribute('pointer-events', 'none');
  guides.replaceChildren();
  const stops: PositionPoint[] = [];
  corners.forEach((corner, i) => {
    const next = corners[(i + 1) % 4];
    const stop = nearestBoundary({ x: (corner.x + next.x) / 2, y: (corner.y + next.y) / 2 }, outline);
    if (stops.some(other => distance(stop, other) * zoomValue.value < 8)) return;
    stops.push(stop);
    guides.append(anchorCircle(stop, 4, 'canvas-anchor-stop'));
  });
  drag.stops = stops;
  guides.append(anchorCircle(center, 6, 'canvas-anchor-center'));
  drag.handle.before(guides);
}
// The stage owns pointer capture. Prefer the frontmost node on a tie; allow a
// small screen-space miss outside its stroke, but never commit on empty canvas.
function anchorTarget(nodes: AnchorNode[], point: PositionPoint): AnchorNode | undefined {
  let nearest: AnchorNode | undefined;
  let limit = 9 / zoomValue.value;
  for (const node of nodes) {
    const { left, top, right, bottom } = node.box;
    const gap = Math.hypot(Math.max(left - point.x, point.x - right, 0), Math.max(top - point.y, point.y - bottom, 0));
    if (gap <= limit) { nearest = node; limit = gap; }
  }
  return nearest;
}
function drawAnchorPreview(drag: AnchorDrag, edge: LiveEdge, pin: PositionPoint, vertical: boolean): void {
  drag.handle.setAttribute('cx', String(pin.x));
  drag.handle.setAttribute('cy', String(pin.y));
  const source = drag.end === 'sourceAnchor';
  const start = source ? pin : edge.start, end = source ? edge.end : pin;
  const points = [start, ...selectedWaypoints.value, end];
  edge.preview.setAttribute('d', selectedWaypoints.value.length || activeType.value === 'usecase'
    ? `M${points.map(p => `${p.x} ${p.y}`).join(' L')}`
    : orthogonal(start, end, source ? vertical : edge.startVertical, source ? edge.endVertical : vertical));
}
function previewAnchor(drag: AnchorDrag, point: PositionPoint, free: boolean): void {
  const source = drag.end === 'sourceAnchor';
  const edge = drag.live ??= liveEdge(drag.group, source, !source);
  if (!edge) return;
  const target = anchorTarget(drag.nodes, point);
  if (!target) {
    drag.edit = undefined;
    drag.target = undefined;
    drag.guides?.remove();
    drag.handle.classList.remove('is-snapped', 'is-auto');
    drawAnchorPreview(drag, edge, point, source ? edge.startVertical : edge.endVertical);
    return;
  }
  if (target !== drag.target) showAnchorGuides(drag, target);
  const { left, top, right, bottom } = target.box;
  const auto = !free && distance(point, drag.center!) <= Math.min(12 / zoomValue.value, (right - left) / 4, (bottom - top) / 4);
  const boundary = nearestBoundary(point, drag.outline!);
  const stop = drag.stops!.reduce((best, p) => distance(boundary, p) < distance(boundary, best) ? p : best);
  const snapped = !free && distance(boundary, stop) <= 8 / zoomValue.value;
  const pin = auto ? drag.center! : snapped ? stop : boundary;
  const unit = (n: number) => Math.min(1, Math.max(0, Math.round(n * 10000) / 10000));
  drag.edit = { key: selectedEdge.value, end: drag.end, nodeId: target.id,
    point: auto ? undefined : { x: unit((pin.x - left) / (right - left)), y: unit((pin.y - top) / (bottom - top)) } };
  drag.handle.classList.toggle('is-snapped', snapped || auto);
  drag.handle.classList.toggle('is-auto', auto);
  const vertical = Math.min(Math.abs(pin.y - top), Math.abs(pin.y - bottom)) < Math.min(Math.abs(pin.x - left), Math.abs(pin.x - right));
  drawAnchorPreview(drag, edge, pin, vertical);
}
function beginPositionDrag(event: PointerEvent): boolean {
  if (!editingEnabled.value || pending.value || !(event.target instanceof Element)) return false;
  const endpoint = event.target.closest<SVGCircleElement>('[data-edge-anchor]');
  const anchor = endpoint && prepareAnchor(endpoint);
  const handle = event.target.closest<SVGCircleElement>('[data-waypoint-index]');
  const element = event.target.closest<SVGGraphicsElement>('[data-adjustment-key]');
  const origin = layoutPoint(event.clientX, event.clientY);
  if ((!handle && !element && !anchor) || !origin) return false;
  stage.value?.focus({ preventScroll: true });
  stage.value?.setPointerCapture(event.pointerId);
  if (anchor) {
    selectedPoint.value = -1;
    positionDrag = { pointerId: event.pointerId, origin, clientX: event.clientX, clientY: event.clientY, moved: false, key: selectedEdge.value, anchor, dx: 0, dy: 0 };
    showAnchorGuides(anchor, anchor.original);
  } else if (handle) {
    const index = Number(handle.getAttribute('data-waypoint-index'));
    selectedPoint.value = index;
    positionDrag = { pointerId: event.pointerId, origin, clientX: event.clientX, clientY: event.clientY, moved: false, key: selectedEdge.value, pointIndex: index, points: selectedWaypoints.value.map(point => ({ ...point })), dx: 0, dy: 0 };
    refreshPositionHandles();
  } else if (element) {
    const key = element.getAttribute('data-adjustment-key')!;
    const inverse = layoutRoot()?.getScreenCTM()?.inverse();
    positionDrag = { pointerId: event.pointerId, origin, clientX: event.clientX, clientY: event.clientY, moved: false, key, element, originalTransform: element.getAttribute('transform'), dx: 0, dy: 0, center: inverse && elementCenter(element, inverse) };
  }
  dragging.value = true;
  event.preventDefault();
  return true;
}
let dragFrame = 0;
let dragEvent: { clientX: number; clientY: number; altKey: boolean } | undefined;
function flushPositionDrag(): void {
  dragFrame = 0;
  const drag = positionDrag, latest = dragEvent;
  if (!drag || !latest) return;
  const point = layoutPoint(latest.clientX, latest.clientY);
  if (!point) return;
  if (Math.hypot(latest.clientX - drag.clientX, latest.clientY - drag.clientY) > 4) drag.moved = true;
  if (!drag.moved) return;
  if (drag.anchor) {
    previewAnchor(drag.anchor, point, latest.altKey);
    return;
  }
  let dx = point.x - drag.origin.x, dy = point.y - drag.origin.y;
  if (drag.element && !drag.preview) drag.preview = createPreview(drag.element, drag.key, drag.clientX, drag.clientY);
  const preview = drag.preview;
  let guideX: number | undefined, guideY: number | undefined;
  if (preview?.box && !latest.altKey) {
    const { box, candidates, threshold } = preview;
    const xs = (b: Box) => [b.left, (b.left + b.right) / 2, b.right], ys = (b: Box) => [b.top, (b.top + b.bottom) / 2, b.bottom];
    const sx = snapAxis(dx, xs(box), candidates.flatMap(xs), threshold), sy = snapAxis(dy, ys(box), candidates.flatMap(ys), threshold);
    dx = sx.delta; dy = sy.delta; guideX = sx.at; guideY = sy.at;
  }
  drag.dx = Math.round(dx * 100) / 100;
  drag.dy = Math.round(dy * 100) / 100;
  if (preview) drawGuides(preview, guideX, guideY);
  if (preview?.drop) updateDropPreview(preview.drop, drag.dx, drag.dy);
  applyPreview(drag, drag.dx, drag.dy);
  if (drag.pointIndex !== undefined && drag.points) {
    const original = drag.points[drag.pointIndex]!;
    const circle = layoutRoot()?.querySelector(`[data-waypoint-index="${drag.pointIndex}"]`);
    circle?.setAttribute('cx', String(original.x + drag.dx));
    circle?.setAttribute('cy', String(original.y + drag.dy));
  }
  updateGrow(drag);
}
function movePositionDrag(event: PointerEvent): boolean {
  if (!positionDrag || event.pointerId !== positionDrag.pointerId) return false;
  dragEvent = { clientX: event.clientX, clientY: event.clientY, altKey: event.altKey };
  if (!dragFrame) dragFrame = requestAnimationFrame(flushPositionDrag);
  return true;
}
function finishPositionDrag(event?: PointerEvent): boolean {
  if (!positionDrag || (event && event.pointerId !== positionDrag.pointerId)) return false;
  if (dragFrame) { cancelAnimationFrame(dragFrame); dragFrame = 0; }
  if (event?.type === 'pointerup') { dragEvent = { clientX: event.clientX, clientY: event.clientY, altKey: event.altKey }; flushPositionDrag(); }
  dragEvent = undefined;
  const drag = positionDrag;
  const commit = event?.type === 'pointerup' && drag.moved;
  const clicked = event?.type === 'pointerup' && !drag.moved;
  positionDrag = undefined;
  dragging.value = false;
  if (drag.anchor?.live) restoreEdge(drag.anchor.live);
  drag.preview?.drop?.outline?.remove();
  // A committed move keeps its preview (and live canvas growth) until the new layout replaces the SVG, avoiding a snap-back.
  if (commit && drag.element) drag.preview?.guides?.remove();
  else restorePreview(drag);
  if (!commit) resetFrame(true);
  if (stage.value?.hasPointerCapture(drag.pointerId)) stage.value.releasePointerCapture(drag.pointerId);
  if (clicked && drag.pointIndex === undefined && drag.element && selectMode.value) {
    const key = drag.element.getAttribute('data-editor-key') ?? drag.element.closest('[data-editor-key]')?.getAttribute('data-editor-key');
    if (key) { emit('selectElement', key); emit('selectionChange', []); }
  }
  if (commit) {
    if (drag.anchor) {
      const edit = drag.anchor.edit;
      if (edit) {
        const current = selectedAdjustment.value?.[drag.anchor.end];
        if (edit.nodeId !== drag.anchor.original.id || current?.x !== edit.point?.x || current?.y !== edit.point?.y)
          emit('adjustAnchor', edit);
      }
    } else if (drag.pointIndex !== undefined && drag.points) {
      const points = drag.points;
      points[drag.pointIndex] = { x: points[drag.pointIndex]!.x + drag.dx, y: points[drag.pointIndex]!.y + drag.dy };
      pendingAnchor = anchorFor(points[drag.pointIndex]!);
      emit('adjustWaypoints', { key: drag.key, waypoints: points });
    } else {
      const round = (value: number) => Math.round(value * 100) / 100;
      // The release preview determines membership. Collision clearance can adjust the pin,
      // but must not silently choose a different destination or undo this drop.
      const target = drag.dx || drag.dy ? drag.preview?.drop?.target : undefined;
      const dropTarget = target ? { kind: target.kind, id: target.id } : target;
      clearPinnedOverlap(drag);
      const center = drag.preview?.centers.get(drag.key) ?? drag.center;
      if (center) {
        const cx = round(center.x + drag.dx), cy = round(center.y + drag.dy);
        const members = [...(drag.preview?.centers ?? [])].filter(([key]) => key !== drag.key)
          .map(([key, point]) => ({ key, cx: round(point.x + drag.dx), cy: round(point.y + drag.dy) }));
        pendingAnchor = anchorFor({ x: cx, y: cy });
        emit('adjustElement', { key: drag.key, cx, cy, dx: drag.dx, dy: drag.dy, exact: !!drag.element && hasExactCenter(drag.element),
          ...(members.length ? { members } : {}), ...(dropTarget !== undefined ? { dropTarget } : {}) });
      } else { restorePreview(drag); resetFrame(true); }
    }
  }
  refreshPositionHandles();
  return true;
}
/**
 * Pinned nodes are placed exactly, so a drop onto one would leave two pinned boxes overlapping
 * (and routing between them failing). Push the dropped node further along the drag direction
 * until it clears every other pinned node by 16 units. For a container drop, try the
 * nearest free position still in the highlighted target before allowing it to grow.
 */
function clearPinnedOverlap(drag: NonNullable<typeof positionDrag>): void {
  const preview = drag.preview, box = preview?.box;
  const length = Math.hypot(drag.dx, drag.dy);
  if (!preview || !box || !drag.key.startsWith('nodes/') || length < 0.5) return;
  const inverse = layoutRoot()?.getScreenCTM()?.inverse();
  if (!inverse) return;
  const moving = new Set(preview.moved.map(item => item.element));
  const obstacles: Box[] = [];
  artboard.value?.querySelectorAll<SVGGraphicsElement>('[data-adjustment-key^="nodes/"][data-pinned="true"]').forEach(element => {
    if (moving.has(element)) return;
    const value = layoutBox(element, inverse);
    if (value) obstacles.push(value);
  });
  const gap = 16;
  const collides = (other: Box, dx: number, dy: number) => box.left + dx < other.right + gap && box.right + dx > other.left - gap
    && box.top + dy < other.bottom + gap && box.bottom + dy > other.top - gap;
  const hits = (dx: number, dy: number) => obstacles.some(other => collides(other, dx, dy));
  if (!obstacles.length || !hits(drag.dx, drag.dy)) return;
  const place = (dx: number, dy: number) => {
    drag.dx = Math.round(dx * 100) / 100;
    drag.dy = Math.round(dy * 100) / 100;
    applyPreview(drag, drag.dx, drag.dy);
    updateGrow(drag);
  };
  const drop = preview.drop;
  if (drop?.target) {
    const clearances = [
      { x: 1, y: 0, step: (other: Box, dx: number) => other.right + gap - box.left - dx },
      { x: -1, y: 0, step: (other: Box, dx: number) => box.right + dx - other.left + gap },
      { x: 0, y: 1, step: (other: Box, _dx: number, dy: number) => other.bottom + gap - box.top - dy },
      { x: 0, y: -1, step: (other: Box, _dx: number, dy: number) => box.bottom + dy - other.top + gap },
    ];
    let best: { dx: number; dy: number; distance: number } | undefined;
    for (const dir of clearances) {
      let dx = drag.dx, dy = drag.dy, distance = 0;
      // Each step clears one obstacle permanently along this axis.
      for (let i = 0; i <= obstacles.length; i++) {
        const blocker = obstacles.find(other => collides(other, dx, dy));
        if (!blocker) {
          if ((!best || distance < best.distance) && pickContainerDrop(drop.body, drop.regions, dx, dy) === drop.target)
            best = { dx, dy, distance };
          break;
        }
        const step = dir.step(blocker, dx, dy) + 0.02; // small margin for the pin's coordinate rounding
        distance += step;
        dx += dir.x * step; dy += dir.y * step;
      }
    }
    if (best) { place(best.dx, best.dy); return; }
  }
  const ux = drag.dx / length, uy = drag.dy / length;
  for (let step = 4; step <= 4000; step += 4) {
    const dx = drag.dx + ux * step, dy = drag.dy + uy * step;
    if (hits(dx, dy)) continue;
    place(dx, dy);
    return;
  }
}
/** Drop the uncommitted drag preview / live growth and show the last successful render again. */
function restoreRendered(): void {
  finishPositionDrag();
  pendingAnchor = undefined;
  resetFrame(true);
  const inner = artboard.value?.querySelector<HTMLElement>('.canvas-svg');
  // v-html does not re-patch an unchanged string, so re-insert the last good SVG directly.
  if (inner && diagram.value) inner.innerHTML = diagram.value.svg;
  refreshPositionHandles();
  refreshSelectionOverlay();
}
function anchorFor(point: PositionPoint): typeof pendingAnchor {
  const screen = layoutToScreen(point);
  return screen && { layout: { ...point }, screen };
}
function addWaypoint(event: MouseEvent): void {
  if (!editingEnabled.value || pending.value || !(event.target instanceof Element) || event.target.closest('[data-waypoint-index]')) return;
  const edge = event.target.closest<SVGGraphicsElement>('[data-waypoint-key]');
  if (!edge) return;
  const key = edge.getAttribute('data-waypoint-key')!;
  const point = layoutPoint(event.clientX, event.clientY);
  if (!point) return;
  const points = (applied.value?.layout?.adjustments?.edges?.[key]?.waypoints ?? []).map(value => ({ ...value }));
  const paths = edgePaths(edge);
  let insertAt = points.length;
  if (paths.length) {
    const tail = paths[paths.length - 1];
    const first = paths[0].getPointAtLength(0), last = tail.getPointAtLength(tail.getTotalLength());
    const chain = [first, ...points, last];
    let closest = Infinity;
    for (let index = 0; index < chain.length - 1; index++) {
      const start = chain[index]!, end = chain[index + 1]!;
      const vx = end.x - start.x, vy = end.y - start.y;
      const t = Math.max(0, Math.min(1, ((point.x - start.x) * vx + (point.y - start.y) * vy) / (vx * vx + vy * vy || 1)));
      const distance = Math.hypot(point.x - start.x - t * vx, point.y - start.y - t * vy);
      if (distance < closest) { closest = distance; insertAt = index; }
    }
  }
  points.splice(insertAt, 0, { x: Math.round(point.x * 100) / 100, y: Math.round(point.y * 100) / 100 });
  selectedEdge.value = key;
  selectedPoint.value = insertAt;
  emit('adjustWaypoints', { key, waypoints: points });
  event.preventDefault();
}
function removeWaypoint(): void {
  if (!selectedEdge.value || selectedPoint.value < 0 || pending.value) return;
  const points = selectedWaypoints.value.filter((_, index) => index !== selectedPoint.value).map(point => ({ ...point }));
  selectedPoint.value = -1;
  emit('adjustWaypoints', { key: selectedEdge.value, waypoints: points });
}
function clearWaypoints(): void {
  if (!selectedEdge.value || !selectedWaypoints.value.length || pending.value) return;
  selectedPoint.value = -1;
  emit('adjustWaypoints', { key: selectedEdge.value, waypoints: [] });
}
function positionKeydown(event: KeyboardEvent): void {
  const target = event.target;
  if (target instanceof HTMLElement && target.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]')) return;
  if (event.key === 'Escape') {
    finishPositionDrag(); endPan(); clearConnectSource(); clearWaypointEdge(); event.preventDefault();
    if (isMilestone.value) emit('selectElement', '');
    return;
  }
  if (event.key !== 'Delete' && event.key !== 'Backspace') return;
  if (positionDrag?.anchor) { event.preventDefault(); return; }
  if (editingEnabled.value && selectedPoint.value >= 0 && selectedEdge.value) {
    removeWaypoint(); event.preventDefault();
    return;
  }
  if (!selectMode.value || pending.value) return;
  const keys = currentSelectionKeys();
  if (keys.length) { emit('requestDelete', keys); event.preventDefault(); }
}
function stageLocal(clientX: number, clientY: number): { x: number; y: number } {
  const rect = stage.value!.getBoundingClientRect();
  return { x: clientX - rect.left + stage.value!.scrollLeft, y: clientY - rect.top + stage.value!.scrollTop };
}
function drawMarquee(marquee: Marquee): void {
  const a = stageLocal(marquee.startX, marquee.startY), b = stageLocal(marquee.x, marquee.y);
  marqueeBox.value = { left: Math.min(a.x, b.x), top: Math.min(a.y, b.y), width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y) };
}
function armMarquee(marquee: Marquee): void {
  marquee.active = true;
  if (marquee.rightButton) suppressContextMenu = true;
  drawMarquee(marquee);
}
function finishMarquee(marquee: Marquee): void {
  if (!marquee.active) { marqueeBox.value = undefined; return; }
  marqueeBox.value = undefined;
  const left = Math.min(marquee.startX, marquee.x), right = Math.max(marquee.startX, marquee.x);
  const top = Math.min(marquee.startY, marquee.y), bottom = Math.max(marquee.startY, marquee.y);
  const keys: string[] = [];
  artboard.value?.querySelectorAll('[data-editor-key]').forEach(element => {
    const rect = element.getBoundingClientRect();
    if (rect.left < right && rect.right > left && rect.top < bottom && rect.bottom > top) {
      const key = element.getAttribute('data-editor-key');
      if (key) keys.push(key);
    }
  });
  emit('selectionChange', keys);
}
function pickConnectNode(element: Element): void {
  const node = element.closest('.uml-node[data-node-id]');
  if (!node) return;
  const id = node.getAttribute('data-node-id')!;
  if (!connectSource.value) {
    connectSource.value = id;
    node.setAttribute('data-connect-source', '');
  } else if (connectSource.value === id) {
    clearConnectSource();
  } else {
    emit('connectNodes', { from: connectSource.value, to: id });
    clearConnectSource();
  }
}
function overScrollbar(viewport: HTMLElement, event: PointerEvent): boolean {
  const rect = viewport.getBoundingClientRect();
  return event.clientX - rect.left >= viewport.clientWidth || event.clientY - rect.top >= viewport.clientHeight;
}
function startPan(event: PointerEvent): void {
  const viewport = stage.value;
  if (chordPan) return;
  suppressContextMenu = false;
  suppressClick = false;
  if (!viewport || !diagram.value || !event.isPrimary || (event.button !== 0 && event.button !== 2)) return;
  if (event.target instanceof Element && event.target.closest('button, a, input, textarea, select, summary, [contenteditable="true"]')) return;
  // Leave the native scrollbars draggable rather than capturing their pointer.
  if (overScrollbar(viewport, event)) return;
  if (isChord(event)) { beginChordPan(event); return; }
  if (pan || positionDrag || resizeDrag) return;
  const blank = !(event.target instanceof Element && event.target.closest('[data-editor-key], [data-adjustment-key], [data-waypoint-key], [data-position-handles], [data-resize-handles], .canvas-edge-hit'));
  const rightButton = event.button === 2;
  if (rightButton) {
    if (isMilestone.value || !blank || !selectMode.value || pending.value) return;
    // Do not capture or cancel a simple right click: the parent owns its menu.
    pan = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, left: viewport.scrollLeft, top: viewport.scrollTop, target: event.target instanceof Element ? event.target : undefined, moved: false,
      marquee: { active: false, rightButton: true, startX: event.clientX, startY: event.clientY, x: event.clientX, y: event.clientY } };
    return;
  }
  if (beginResizeDrag(event) || beginPositionDrag(event)) return;
  if (editingEnabled.value && event.target instanceof Element) {
    const edge = event.target.closest('[data-waypoint-key]');
    if (edge) {
      selectWaypointEdge(edge.getAttribute('data-waypoint-key')!);
      const key = edge.getAttribute('data-editor-key');
      if (key) { emit('selectElement', key); emit('selectionChange', []); }
      stage.value?.focus({ preventScroll: true });
      // Keep clicks on the edge: pointer capture retargets dblclick to the viewport.
      event.preventDefault();
      return;
    }
    else clearWaypointEdge();
  }
  viewport.setPointerCapture(event.pointerId);
  pan = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, left: viewport.scrollLeft, top: viewport.scrollTop, target: event.target instanceof Element ? event.target : undefined, moved: false };
  // Shift+left drag remains available alongside right-button marquee selection.
  if (!isMilestone.value && blank && selectMode.value && !pending.value && event.shiftKey) {
    pan.marquee = { active: false, rightButton: false, startX: event.clientX, startY: event.clientY, x: event.clientX, y: event.clientY };
  }
  dragging.value = true;
  event.preventDefault();
}
function movePan(event: PointerEvent): void {
  if (chordPan) {
    if (event.pointerId !== chordPan.pointerId || !stage.value) return;
    // Releasing either button ends the pan (pointerup only follows the last release).
    if (!isChord(event)) { endChordPan(event); return; }
    stage.value.scrollLeft = chordPan.left - (event.clientX - chordPan.x);
    stage.value.scrollTop = chordPan.top - (event.clientY - chordPan.y);
    event.preventDefault();
    return;
  }
  if (isChord(event) && stage.value && diagram.value && event.isPrimary
    && (positionDrag || resizeDrag || pan || !overScrollbar(stage.value, event))) { beginChordPan(event); return; }
  if (moveResizeDrag(event) || movePositionDrag(event)) return;
  if (!pan || pan.pointerId !== event.pointerId || !stage.value) return;
  const marquee = pan.marquee;
  if (marquee) {
    marquee.x = event.clientX; marquee.y = event.clientY;
    if (!marquee.active && Math.hypot(event.clientX - pan.x, event.clientY - pan.y) > 5) {
      armMarquee(marquee);
      stage.value.setPointerCapture(event.pointerId);
    }
    if (marquee.active) {
      pan.moved = true;
      drawMarquee(marquee);
      event.preventDefault();
    }
    return;
  }
  if (Math.hypot(event.clientX - pan.x, event.clientY - pan.y) > 5) pan.moved = true;
  stage.value.scrollLeft = pan.left - (event.clientX - pan.x);
  stage.value.scrollTop = pan.top - (event.clientY - pan.y);
}
function endPan(event?: PointerEvent): void {
  if (chordPan) {
    if (!event || event.pointerId === chordPan.pointerId) endChordPan(event);
    return;
  }
  if (finishResizeDrag(event) || finishPositionDrag(event)) return;
  if (!pan || (event && pan.pointerId !== event.pointerId)) return;
  const pointerId = pan.pointerId;
  const target = pan.target;
  const moved = pan.moved;
  const marquee = pan.marquee;
  pan = undefined;
  dragging.value = false;
  if (stage.value?.hasPointerCapture(pointerId)) stage.value.releasePointerCapture(pointerId);
  if (marquee) {
    marquee.x = event?.clientX ?? marquee.x;
    marquee.y = event?.clientY ?? marquee.y;
    if (event?.type === 'pointerup') finishMarquee(marquee);
    else { marqueeBox.value = undefined; suppressContextMenu = false; }
    if (marquee.active || marquee.rightButton) return;
  }
  if (event?.type !== 'pointerup' || moved || pending.value) return;
  if (connectMode.value) {
    if (target) pickConnectNode(target);
    return;
  }
  if (!selectMode.value || !target) return;
  const element = target.closest('[data-editor-key]');
  const key = element?.getAttribute('data-editor-key');
  if (isMilestone.value) stage.value?.focus({ preventScroll: true });
  emit('selectElement', key ?? '');
  emit('selectionChange', []);
}
function measureStage(): void {
  const viewport = stage.value;
  if (!viewport) return;
  const style = getComputedStyle(viewport);
  availableWidth.value = Math.max(1, viewport.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight));
  availableHeight.value = Math.max(1, viewport.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom));
}
// Deep: library consumers may mutate a reactive spec in place. Studio passes a constant initial
// spec and drives renders through setSpec(), so this fires once there.
watch(() => props.spec, value => {
  void setSpec(value).catch(() => {});
}, { immediate: true, deep: true });
watch(() => [props.positionEditing, props.interactionMode, isMilestone.value], () => {
  finishPositionDrag(); endPan(); clearWaypointEdge(); clearConnectSource();
});
watch(() => [props.selectedKeys, props.marqueeKeys], () => {
  const key = props.selectedKeys?.length === 1 && !props.marqueeKeys?.length ? props.selectedKeys[0] : '';
  if (editingEnabled.value && key?.startsWith('edges/') && key !== selectedEdgeKey.value) {
    const group = layoutRoot()?.querySelector<SVGGraphicsElement>(`[data-waypoint-key][data-editor-key="${CSS.escape(key)}"]`);
    if (group) selectWaypointEdge(group.dataset.waypointKey!);
  } else if (selectedEdge.value && key !== selectedEdgeKey.value) clearWaypointEdge();
  refreshSelectionOverlay();
}, { deep: true });
// Handles keep one on-screen size at every zoom level.
watch(zoomValue, () => nextTick(() => {
  refreshResizeHandles();
  if (selectedEdge.value && !positionDrag) refreshPositionHandles();
}));
onMounted(() => {
  if (!stage.value) return;
  measureStage();
  observer = new ResizeObserver(measureStage);
  observer.observe(stage.value);
  stage.value.addEventListener('wheel', wheelZoom, { passive: false });
  // An un-dragged right press is intentionally not captured; still clean up outside the stage.
  window.addEventListener('pointerup', endPan);
  window.addEventListener('pointercancel', endPan);
});
onBeforeUnmount(() => {
  request++; zoomRequest++;
  endPan();
  observer?.disconnect();
  stage.value?.removeEventListener('wheel', wheelZoom);
  window.removeEventListener('pointerup', endPan);
  window.removeEventListener('pointercancel', endPan);
});
/** Rendered geometry of every adjustable element (layout-root coordinates) plus the visible viewport. */
function layoutSnapshot(): LayoutSnapshot | undefined {
  const root = layoutRoot(), board = artboard.value, viewport = stage.value;
  const inverse = root?.getScreenCTM()?.inverse();
  if (!root || !board || !inverse) return;
  const items: LayoutItem[] = [];
  let bounds: Box | undefined;
  board.querySelectorAll<SVGGraphicsElement>('[data-adjustment-key]').forEach(element => {
    if (element.closest('[data-position-handles], [data-selection-overlay]')) return;
    const key = element.getAttribute('data-adjustment-key')!;
    const box = geometryBox(element, inverse);
    const center = box && elementCenter(element, inverse);
    if (!box || !center) return;
    const container = element.classList.contains('uml-container');
    const node = element.matches('.uml-node') ? element : element.querySelector('.uml-node');
    const source = container ? element : node;
    const originX = Number(element.getAttribute('data-layout-x') ?? NaN), originY = Number(element.getAttribute('data-layout-y') ?? NaN);
    items.push({ key, box, center, exact: hasExactCenter(element), pinned: element.getAttribute('data-pinned') === 'true', container,
      groupId: source?.getAttribute('data-group-id') ?? undefined, laneId: source?.getAttribute('data-lane-id') ?? undefined,
      ...(Number.isFinite(originX) && Number.isFinite(originY) ? { origin: { x: originX, y: originY } } : {}) });
    bounds = unionBox(bounds, box);
  });
  board.querySelectorAll<SVGGraphicsElement>('[data-waypoint-key]').forEach(edge => {
    const box = geometryBox(edge, inverse);
    if (box) bounds = unionBox(bounds, box);
  });
  let view: Box | undefined;
  if (viewport) {
    const rect = viewport.getBoundingClientRect();
    const a = new DOMPoint(rect.left, rect.top).matrixTransform(inverse);
    const b = new DOMPoint(rect.left + viewport.clientWidth, rect.top + viewport.clientHeight).matrixTransform(inverse);
    view = { left: Math.min(a.x, b.x), top: Math.min(a.y, b.y), right: Math.max(a.x, b.x), bottom: Math.max(a.y, b.y) };
  }
  return { items, bounds, viewport: view };
}
defineExpose({ ready, getSpec, setSpec, getSvg, exportImage, saveHtml, layoutSnapshot, restoreRendered });
</script>

<template>
  <section class="diagram-canvas" aria-label="图表预览" :aria-busy="pending">
    <div class="canvas-toolbar">
      <div class="canvas-status"><span class="status-dot" :class="{ busy: pending, failed: failure }"></span>{{ pending ? '正在排版' : failure ? '保留上次成功结果' : '实时预览' }}<span v-if="diagram" class="canvas-dimensions">{{ Math.round(diagram.width) }} × {{ Math.round(diagram.height) }}</span></div>
      <div class="zoom-tools" aria-label="缩放控制">
        <button type="button" aria-label="缩小" :disabled="!diagram || zoomValue <= 0.05" @click="changeZoom(-0.1)">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14" /></svg>
        </button>
        <span class="zoom-value">{{ Math.round(zoomValue * 100) }}%</span>
        <button type="button" aria-label="放大" :disabled="!diagram || zoomValue >= 4" @click="changeZoom(0.1)">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
        </button>
        <span class="toolbar-divider"></span>
        <button type="button" class="fit-button" :class="{ active: zoom === 1 }" :disabled="!diagram" @click="setZoom(1)">原始大小</button>
        <button type="button" class="fit-button" :class="{ active: zoom === 'fit' }" :disabled="!diagram" @click="fitCanvas">适应画布</button>
      </div>
    </div>
    <div v-if="selectedEdge || connectSource" class="canvas-position-tools" role="status">
      <span v-if="connectSource">点击目标节点完成连线，Esc 取消。</span>
      <span v-else class="canvas-edge-hint" :title="edgeHint">{{ edgeHint }}</span>
      <div v-if="selectedEdge && !connectSource" class="canvas-waypoint-actions" :title="edgeHint">
        <button type="button" :disabled="pending || !(selectedAdjustment?.sourceAnchor || selectedAdjustment?.targetAnchor)" @click="emit('adjustAnchor', { key: selectedEdge, end: 'both' })">恢复自动端点</button>
        <span>{{ selectedWaypoints.length }} 个途经点</span>
        <button type="button" :disabled="selectedPoint < 0 || pending" @click="removeWaypoint">删除选中点</button>
        <button type="button" :disabled="!selectedWaypoints.length || pending" @click="clearWaypoints">清空此连线途经点</button>
      </div>
    </div>
    <div ref="stage" class="canvas-stage" :class="{ 'is-dragging': dragging, 'is-panning': panning, 'can-select-elements': selectMode, 'is-position-editing': editingEnabled, 'is-connect-mode': connectMode }" tabindex="0" :aria-label="isMilestone ? interactionHint : connectMode ? '连线模式，依次点击两个节点创建连线，同时按住左右键拖动可平移视窗' : '选择画布，单击选中元素，拖动调整位置，空白处右键拖动或 Shift+左键拖动框选，同时按住左右键拖动可平移视窗，双击连线添加途经点，滚轮缩放'" @pointerdown="startPan" @pointermove="movePan" @pointerup="endPan" @pointercancel="endPan" @lostpointercapture="lostCapture" @dblclick="addWaypoint" @contextmenu="canvasContextMenu" @click.capture="canvasClick" @keydown="positionKeydown">
      <div v-if="diagram" ref="artboard" class="canvas-artboard" :class="{ 'is-transparent': transparent }" :style="{ width: `${(diagram.width + grow.left + grow.right) * zoomValue}px`, height: `${(diagram.height + grow.top + grow.bottom) * zoomValue}px`, translate: shift.x || shift.y ? `${shift.x}px ${shift.y}px` : '' }">
        <div class="canvas-svg" :style="{ width: `${diagram.width + grow.left + grow.right}px`, height: `${diagram.height + grow.top + grow.bottom}px`, transform: `scale(${zoomValue})` }" v-html="diagram.svg"></div>
      </div>
      <div v-else class="canvas-empty"><svg class="loading-ring" viewBox="0 0 24 24" fill="none" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 3a9 9 0 1 1-9 9" /></svg><strong>{{ failure ? '暂时无法绘制图表' : '正在整理你的想法…' }}</strong><p>{{ failure || '布局引擎正在安排每一个节点与连接。' }}</p></div>
      <div v-if="marqueeBox" class="canvas-marquee" :style="{ left: `${marqueeBox.left}px`, top: `${marqueeBox.top}px`, width: `${marqueeBox.width}px`, height: `${marqueeBox.height}px` }"></div>
    </div>
    <div v-if="failure && diagram" class="canvas-error" role="status">未替换当前图表：{{ failure }}</div>
    <div class="canvas-footer"><span>{{ interactionHint }}</span><span>{{ zoom === 'fit' ? '自适应' : '手动缩放' }}</span></div>
  </section>
</template>

<style>
/* 自包含令牌：与 docs/frontend-redesign-r5.md §2.1 的 :root 同名同值，
   使 .studio-shell 覆盖与本组件独立使用（库构建）时取值一致。 */
.diagram-canvas {
  /* 中性：暖纸底 + 冷墨文字 */
  --bg: #f3f2ee;            /* 应用背景，暖纸灰 */
  --paper: #ffffff;         /* 卡片/面板 */
  --paper-2: #f6f5f1;       /* 凹陷面：画布底、井区、分段控件底 */
  --ink: #20242c;           /* 主文字，近黑 */
  --muted: #5b6370;         /* 次要文字 */
  --faint: #969da9;         /* 三级文字/占位 */
  --line: #e4e2db;          /* 平面元素描边（暖调） */
  --line-strong: #c5cad2;   /* 悬停描边 */

  /* 品牌：松绿（渐变仅 logo 方块 / 顶栏发丝线 / 聚焦光环） */
  --brand-from: #0a5a48;
  --brand-to:   #13a07c;
  --gradient-brand: linear-gradient(135deg, var(--brand-from) 0%, var(--brand-to) 100%);
  --gradient-brand-hover: linear-gradient(135deg, #084c3e 0%, #0f8a6b 100%);
  --primary: #1f2430;       /* 主按钮近黑实色 */
  --primary-hover: #38404e;
  --accent: #0d6e55;        /* 链接/选中/聚焦实色，白底对比度 ≥4.5:1 */
  --accent-deep: #0a5843;
  --accent-soft: #e9f4f0;   /* 选中态淡底 */
  --accent-line: #bcdfd2;   /* 淡描边 */
  --ring: rgb(13 110 85 / .25);

  /* 状态 */
  --danger: #bf4234;  --danger-soft: #fdf0ed;  --danger-line: #ecc9c4;
  --warning: #8f5f0e; --warning-soft: #faf2de;
  --success: #2e7d58; --success-soft: #e9f4ee;

  /* 柔和弥散阴影（暖墨色调；浮层只用阴影不描边） */
  --shadow-sm: 0 1px 2px rgb(33 36 44 / .05), 0 1px 4px -1px rgb(33 36 44 / .05);
  --shadow-md: 0 2px 8px -2px rgb(33 36 44 / .08), 0 12px 28px -12px rgb(33 36 44 / .12);
  --shadow-lg: 0 4px 14px -4px rgb(33 36 44 / .10), 0 28px 56px -18px rgb(33 36 44 / .20);

  /* 圆角 */
  --r-xs: 6px; --r-sm: 9px; --r-md: 12px; --r-lg: 16px; --r-pill: 999px;

  /* 动效 */
  --ease: cubic-bezier(.22, .8, .32, 1);
  --t-fast: .14s; --t: .2s;

  box-sizing: border-box;
  color: var(--ink);
  font:
    14px "PingFang SC",
    "Hiragino Sans GB",
    "Microsoft YaHei",
    system-ui,
    -apple-system,
    "Segoe UI",
    Roboto,
    sans-serif;
}
.diagram-canvas *,
.diagram-canvas *::before,
.diagram-canvas *::after {
  box-sizing: border-box;
}
.diagram-canvas ::selection {
  background: var(--accent-soft);
}
.diagram-canvas button {
  font-family: inherit;
  color: inherit;
  cursor: pointer;
  touch-action: manipulation;
}
.diagram-canvas button:disabled {
  opacity: 0.4;
  cursor: not-allowed;
  box-shadow: none;
}
.diagram-canvas button:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
  box-shadow: 0 0 0 4px var(--ring);
}
.diagram-canvas {
  position: relative;
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 580px;
  height: clamp(580px, calc(100vh - 235px), 900px);
  background: var(--paper);
  border-radius: var(--r-lg);
  box-shadow: var(--shadow-md);
  overflow: hidden;
}
.canvas-toolbar {
  min-height: 48px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 16px;
  border-bottom: 1px solid var(--line);
  background: var(--paper);
  flex: none;
  flex-wrap: wrap;
}
.canvas-status {
  font-size: 12px;
  font-weight: 500;
  color: var(--muted);
  display: flex;
  gap: 8px;
  align-items: center;
  white-space: nowrap;
  min-width: 0;
}
.status-dot {
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--success);
  flex: none;
}
.status-dot.busy {
  background: var(--accent);
  animation: uml-canvas-pulse 1.6s var(--ease) infinite;
}
.status-dot.failed {
  background: var(--danger);
}
.canvas-dimensions {
  font-family: ui-monospace, "SF Mono", Consolas, monospace;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: var(--muted);
  padding-left: 4px;
}
.zoom-tools {
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 3px;
  background: var(--paper-2);
  border-radius: var(--r-pill);
  white-space: nowrap;
  flex: none;
}
.zoom-tools button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: var(--r-pill);
  background: transparent;
  color: var(--muted);
  transition:
    background-color var(--t-fast) var(--ease),
    color var(--t-fast) var(--ease),
    box-shadow var(--t-fast) var(--ease);
}
.zoom-tools button svg {
  width: 15px;
  height: 15px;
  flex: none;
}
.zoom-tools button:hover:not(:disabled) {
  background: var(--paper);
  color: var(--ink);
}
.zoom-tools button:active:not(:disabled) {
  background: var(--paper-2);
}
.zoom-value {
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: var(--muted);
  min-width: 42px;
  text-align: center;
  padding: 0 2px;
}
.toolbar-divider {
  display: block;
  width: 1px;
  height: 14px;
  background: var(--line);
  margin: 0 3px;
  flex: none;
}
.zoom-tools .fit-button {
  width: auto;
  padding: 0 10px;
  font-size: 12px;
  font-weight: 500;
}
.zoom-tools .fit-button.active,
.zoom-tools .fit-button.active:hover:not(:disabled) {
  background: var(--paper);
  color: var(--accent);
  box-shadow: var(--shadow-sm);
}
.canvas-stage {
  position: relative;
  flex: 1;
  min-height: 0;
  margin: 12px;
  overflow: auto;
  background-color: var(--paper-2);
  background-image: radial-gradient(circle, rgb(33 36 44 / .13) 1px, transparent 1px);
  background-size: 24px 24px;
  background-position: center;
  border-radius: var(--r-lg);
  box-shadow: var(--shadow-sm);
  padding: 36px 32px;
  display: flex;
  align-items: flex-start;
  justify-content: flex-start;
  scrollbar-width: thin;
  scrollbar-color: var(--line-strong) transparent;
  touch-action: none;
  cursor: default;
  user-select: none;
  overscroll-behavior: contain;
}
.canvas-artboard {
  flex: none;
  position: relative;
  margin: auto;
  background-color: var(--paper);
  border-radius: var(--r-md);
  overflow: hidden;
  box-shadow: var(--shadow-sm);
  transition: box-shadow var(--t) var(--ease);
}
.canvas-artboard:hover {
  box-shadow: var(--shadow-md);
}
.canvas-svg {
  position: absolute;
  top: 0;
  left: 0;
  transform-origin: top left;
}
.canvas-svg > svg {
  display: block;
}
.canvas-stage.is-dragging {
  cursor: move;
}
.canvas-stage.is-dragging.is-panning {
  cursor: grabbing;
}
/* Float over the footer, preserving its intrinsic height and the stage's fit/scroll geometry. */
.canvas-position-tools ~ .canvas-footer { visibility: hidden; }
.canvas-position-tools {
  position: absolute;
  inset: auto 0 0;
  z-index: 5;
  container: edge-tools / inline-size;
  box-sizing: border-box;
  height: 38px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 0 10px;
  overflow-x: auto;
  scrollbar-width: thin;
  white-space: nowrap;
  color: var(--accent-deep);
  background: var(--accent-soft);
  font-size: 12px;
  line-height: 1.6;
}
.canvas-edge-hint { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.canvas-waypoint-actions { display: flex; flex: none; align-items: center; gap: 8px; }
.canvas-waypoint-actions button {
  padding: 3px 9px;
  background: var(--paper);
  color: var(--accent-deep);
  border: 1px solid var(--accent-line);
  border-radius: var(--r-xs);
  font-size: 12px;
}
.canvas-waypoint-actions button:hover:not(:disabled) { background: var(--accent-soft); }
@container edge-tools (max-width: 560px) {
  .canvas-edge-hint { display: none; }
  .canvas-waypoint-actions { margin-inline: auto; gap: 4px; }
  .canvas-waypoint-actions button { padding-inline: 5px; }
}
@container edge-tools (max-width: 360px) {
  .canvas-waypoint-actions > span { display: none; }
}
.canvas-stage.is-position-editing [data-adjustment-key] { cursor: pointer; }
.canvas-stage.is-position-editing [data-waypoint-key] { cursor: pointer; }
.canvas-stage.is-position-editing [data-selected-waypoint-edge] > path:not(.canvas-edge-hit) { stroke: var(--accent); }
.canvas-stage.is-position-editing [data-adjustment-key]:hover { outline: 1px dashed var(--accent); outline-offset: 3px; }
.canvas-edge-hit { pointer-events: stroke; }
.canvas-snap-guides line { stroke: #e5487d; stroke-width: 1; stroke-dasharray: 4 3; pointer-events: none; }
.canvas-container-drop {
  fill: var(--accent);
  fill-opacity: .12;
  stroke: var(--accent-deep);
  stroke-width: 3;
  vector-effect: non-scaling-stroke;
  pointer-events: none;
}
.canvas-live-edge { pointer-events: none; }
.canvas-anchor, .canvas-anchor-stop, .canvas-anchor-center {
  fill: var(--paper);
  stroke: var(--accent);
  stroke-width: 1.5;
}
.canvas-anchor {
  fill: var(--accent);
  stroke: var(--paper);
  stroke-width: 2;
  cursor: grab;
  pointer-events: all;
}
.canvas-anchor:hover, .canvas-anchor.is-snapped { fill: var(--accent-deep); }
.canvas-anchor-center, .canvas-anchor.is-auto { fill: var(--paper); stroke: var(--accent-deep); stroke-dasharray: 3 2; }
.canvas-stage.is-dragging .canvas-anchor { cursor: grabbing; }
.canvas-waypoint { fill: #ffffff; stroke: var(--accent); stroke-width: 2; cursor: move; }
.canvas-waypoint.is-selected, .canvas-waypoint:focus-visible { fill: var(--accent); stroke: #ffffff; outline: none; }
.canvas-stage.is-position-editing .canvas-artboard { overflow: visible; }
.canvas-stage.can-select-elements:not(.is-dragging) [data-editor-key],
.canvas-stage.can-select-elements:not(.is-dragging) .uml-container {
  cursor: pointer;
}
.canvas-stage.can-select-elements:not(.is-dragging) [data-editor-key]:hover,
.canvas-stage.can-select-elements:not(.is-dragging) [data-editor-key]:focus-visible,
.canvas-stage.can-select-elements:not(.is-dragging) .uml-container:hover,
.canvas-stage.can-select-elements:not(.is-dragging) .uml-container:focus-visible {
  outline: 2px dashed var(--accent);
  outline-offset: 2px;
}
.canvas-stage:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
  box-shadow: var(--shadow-sm), 0 0 0 4px var(--ring);
}
.canvas-stage.is-position-editing [data-adjustment-key] { cursor: pointer; }
.canvas-stage.is-connect-mode { cursor: crosshair; }
.canvas-stage.is-connect-mode .uml-node { cursor: crosshair; }
.canvas-stage.is-connect-mode .uml-node[data-connect-source] { outline: 3px solid var(--accent); outline-offset: 3px; }
.canvas-marquee {
  position: absolute;
  z-index: 5;
  pointer-events: none;
  background: var(--accent-soft);
  border: 1px solid var(--accent);
  border-radius: 2px;
  opacity: 0.85;
}
.canvas-selection-rect {
  fill: none;
  stroke: var(--accent);
  stroke-width: 2;
  stroke-dasharray: 5 3;
  vector-effect: non-scaling-stroke;
}
.canvas-resize-handle {
  fill: #ffffff;
  stroke: var(--accent);
  stroke-width: 1.5;
  vector-effect: non-scaling-stroke;
}
.canvas-resize-handle.is-nw, .canvas-resize-handle.is-se { cursor: nwse-resize; }
.canvas-resize-handle.is-ne, .canvas-resize-handle.is-sw { cursor: nesw-resize; }
.canvas-resize-preview {
  fill: rgb(13 110 85 / 0.06);
  stroke: var(--accent);
  stroke-width: 1.5;
  stroke-dasharray: 5 3;
  vector-effect: non-scaling-stroke;
  pointer-events: none;
}
.canvas-marquee-pick {
  fill: rgb(13 110 85 / 0.08);
  stroke: var(--accent);
  stroke-width: 1.5;
  vector-effect: non-scaling-stroke;
}
.canvas-artboard.is-transparent {
  background-color: var(--paper);
  background-image: conic-gradient(
    var(--line) 25%,
    var(--paper) 0 50%,
    var(--line) 0 75%,
    var(--paper) 0
  );
  background-size: 18px 18px;
}
.canvas-empty {
  margin: auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  color: var(--muted);
  text-align: center;
  max-width: 340px;
  padding: 30px 36px;
  background: var(--paper);
  border-radius: var(--r-md);
  box-shadow: var(--shadow-sm);
}
.canvas-empty strong {
  font-size: 14px;
  font-weight: 600;
  letter-spacing: -0.01em;
  color: var(--ink);
}
.canvas-empty p {
  font-size: 13px;
  color: var(--muted);
  line-height: 1.6;
  margin: 0;
  overflow-wrap: anywhere;
}
.loading-ring {
  width: 26px;
  height: 26px;
  flex: none;
  animation: uml-canvas-spin 1s linear infinite;
}
.loading-ring circle {
  stroke: var(--line);
}
.loading-ring path {
  stroke: var(--accent);
}
.canvas-footer {
  min-height: 36px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 8px 16px;
  font-size: 12px;
  color: var(--muted);
  border-top: 1px solid var(--line);
  background: var(--paper);
  flex: none;
  gap: 10px;
}
.canvas-error {
  background: var(--warning-soft);
  border: 1px solid color-mix(in srgb, var(--warning) 22%, transparent);
  border-radius: var(--r-md);
  margin: 0 12px 12px;
  padding: 10px 14px;
  font-size: 12px;
  color: var(--warning);
  line-height: 1.6;
  overflow-wrap: anywhere;
}
@keyframes uml-canvas-pulse {
  0%,
  100% {
    opacity: 1;
    box-shadow: 0 0 0 0 var(--accent-soft);
  }
  50% {
    opacity: 0.55;
    box-shadow: 0 0 0 5px var(--accent-soft);
  }
}
@keyframes uml-canvas-spin {
  to {
    transform: rotate(360deg);
  }
}
@media (min-width: 1600px) {
  .diagram-canvas {
    min-height: 660px;
  }
  .canvas-stage {
    min-height: 0;
  }
}
@media (max-width: 1250px) {
  .canvas-toolbar {
    padding: 8px 12px;
    gap: 6px;
  }
  .canvas-dimensions {
    display: none;
  }
  .canvas-stage {
    margin: 10px;
    padding: 28px 24px;
  }
  .canvas-error {
    margin: 0 10px 10px;
  }
  .canvas-footer {
    font-size: 11px;
    padding: 8px 12px;
  }
}
@media (max-width: 1050px) {
  .diagram-canvas {
    min-height: 510px;
    height: 560px;
  }
  .canvas-stage {
    min-height: 0;
  }
  .canvas-dimensions {
    display: inline;
  }
}
@media (max-width: 760px) {
  .diagram-canvas {
    min-height: 470px;
    height: 500px;
  }
  .canvas-stage {
    min-height: 0;
    margin: 8px;
    padding: 24px;
  }
  .canvas-error {
    margin: 0 8px 8px;
  }
  .canvas-toolbar {
    min-height: 44px;
    padding: 6px 12px;
  }
  .canvas-footer {
    min-height: 32px;
    padding: 6px 14px;
    font-size: 11px;
  }
}
@media (max-width: 480px) {
  .canvas-dimensions {
    display: none;
  }
  .canvas-toolbar {
    padding: 6px 10px;
  }
  .canvas-stage {
    margin: 8px;
    padding: 20px 16px;
    min-height: 330px;
    border-radius: var(--r-md);
  }
  .canvas-error {
    margin: 0 8px 8px;
  }
  .diagram-canvas {
    min-height: 415px;
  }
  .canvas-footer {
    font-size: 11px;
  }
  .canvas-footer > span:last-child {
    display: none;
  }
  .zoom-tools .fit-button {
    font-size: 11px;
    padding: 0 8px;
  }
}
@media print {
  .canvas-toolbar,
  .canvas-footer,
  .canvas-position-tools,
  [data-position-handles],
  [data-resize-handles],
  .canvas-edge-hit {
    display: none !important;
  }
  .diagram-canvas {
    border: 0;
    box-shadow: none;
    min-height: 0;
    height: auto;
    overflow: visible;
  }
  .canvas-stage {
    background: none;
    margin: 0;
    padding: 0;
    border-radius: 0;
    box-shadow: none;
    overflow: visible;
    min-height: 0;
  }
  .canvas-artboard {
    box-shadow: none;
    margin: 0;
    border-radius: 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  .diagram-canvas *,
  .diagram-canvas *::before,
  .diagram-canvas *::after {
    animation: none !important;
    transition: none !important;
  }
}
</style>
