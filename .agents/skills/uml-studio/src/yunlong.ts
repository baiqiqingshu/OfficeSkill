import type { DiagramNode, DiagramSpec, Theme } from './types';

/** 云龙 skin: Huawei CodeArts Modeling look — left-to-right pastel gradients, grey borders, soft offset shadows. */
const fills: Record<string, [string, string, string]> = {
  orange: ['#ffe8d0', '#fff3e6', '#fffefe'],
  package: ['#ffcfa0', '#ffe7cf', '#ffffff'],
  purple: ['#e7d0ff', '#f2e6ff', '#fdfcff'],
  pink: ['#f9d1cf', '#fce7e6', '#fffdfd'],
  blue: ['#afc8ec', '#d6e3f5', '#f4f7fc'],
  store: ['#b9d4f7', '#dbe8fa', '#f7faff'],
  green: ['#bbe1a7', '#dbefd1', '#fdfffd'],
  decision: ['#97d077', '#b9e0a3', '#dff1d4'],
  yellow: ['#f6f3ae', '#fbfad2', '#fdfdee'],
  cyan: ['#b2e6e9', '#caeef0', '#f2fbfb'],
};

export const yunlong = {
  border: '#808080',
  ink: '#4d4d4d',
  endRing: '#b3b3b3',
  endFill: '#67ab9f',
  decisionStroke: '#7f9a70',
  laneHeader: '#ffe8d0',
  seq: {
    participant: 'url(#yl-seq-head)',
    headFrom: '#d9e6f8',
    headTo: '#fcfdfe',
    participantStroke: '#808080',
    lifeline: '#858585',
    activation: '#deebfc',
    activationStroke: '#202020',
    message: '#111111',
    returnStroke: '#444444',
    width: 141,
    height: 57,
  },
  fragment: { stroke: '#ac7d49', tagFill: '#ffddb8', tagStroke: '#ac7d49', tagText: '#333333', guard: '#333333', divider: '#ffb570', rectFill: '#fff4e6' },
  note: { fill: '#fbfad2', stroke: '#808080', text: '#333333' },
  dash: '4 3',
};

export function yunlongSequenceGradient(): string {
  return `<linearGradient id="yl-seq-head" x1="0%" y1="0%" x2="100%" y2="0%"><stop offset="0" stop-color="${yunlong.seq.headFrom}"/><stop offset="1" stop-color="${yunlong.seq.headTo}"/></linearGradient>`;
}

export function isYunlong(theme: Pick<Theme, 'skin'>): boolean {
  return theme.skin === 'yunlong';
}

export function yunlongFill(name: keyof typeof fills | 'node'): string {
  return `url(#yl-${name})`;
}

/** Element fill by UML kind; containers and deployment nodes are handled by the container renderer. */
export function yunlongNodeFill(kind: NonNullable<DiagramNode['kind']>, type: DiagramSpec['type']): string | undefined {
  switch (kind) {
    case 'start': case 'end': case 'fork': case 'join': case 'image': return undefined;
    case 'actor': return '#ffffff';
    case 'interface': return yunlongFill('purple');
    case 'component': return yunlongFill('pink');
    case 'package': return yunlongFill('package');
    case 'usecase': return yunlongFill('blue');
    case 'database': case 'queue': return yunlongFill('store');
    case 'server': return yunlongFill('node');
    case 'decision': return yunlongFill('decision');
    case 'note': return yunlongFill('yellow');
    case 'circle': return yunlongFill('cyan');
    default: return type === 'class' && kind !== 'class' ? yunlongFill('yellow') : yunlongFill('orange');
  }
}

export function yunlongDefs(): string {
  const gradients = Object.entries(fills).map(([name, [from, mid, to]]) =>
    `<linearGradient id="yl-${name}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${from}"/><stop offset="0.5" stop-color="${mid}"/><stop offset="1" stop-color="${to}"/></linearGradient>`).join('');
  return `<defs>${gradients}<linearGradient id="yl-node" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="0.5" stop-color="#dbe7f7"/><stop offset="1" stop-color="#aec8ec"/></linearGradient>`
    + `<filter id="yl-shadow" x="-10%" y="-10%" width="125%" height="135%" color-interpolation-filters="sRGB"><feDropShadow dx="2" dy="2" stdDeviation="0.25" flood-color="#000000" flood-opacity="0.18"/></filter></defs>`;
}

export function stereotypeText(theme: Pick<Theme, 'skin'>, value: string): string {
  return isYunlong(theme) ? `<<${value}>>` : `«${value}»`;
}

/** Huawei draws titles in regular weight; other themes keep their emphasis. */
export function emphasis(theme: Pick<Theme, 'skin'>, weight: number): number {
  return isYunlong(theme) ? 400 : weight;
}
