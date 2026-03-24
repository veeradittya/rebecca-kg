export const COLORS = {
  bg: '#000000',
  panel: '#0a0a0a',
  border: '#1a1a1a',
  text: '#d4d4d4',
  textMuted: '#737373',
  accent: '#ffffff',
  accentGlow: 'rgba(255, 255, 255, 0.15)',
};

export const NODE_COLORS: Record<string, string> = {
  person: '#e0e0e0',
  organization: '#b0b0b0',
  location: '#d0d0d0',
  military: '#a0a0a0',
  event: '#ffffff',
  concept: '#808080',
  policy: '#c0c0c0',
  market: '#909090',
  team: '#b8b8b8',
  company: '#c8c8c8',
  fund: '#d8d8d8',
  sector: '#989898',
  market_event: '#b8b8b8',
};

export const CAUSAL_COLORS: Record<string, string> = {
  causal: '#808080',
  correlative: '#606060',
  hierarchical: '#909090',
  temporal: '#707070',
  adversarial: '#a0a0a0',
  collaborative: '#505050',
};

export const NODE_TYPE_LABELS: Record<string, string> = {
  person: 'Person',
  organization: 'Organization',
  location: 'Location',
  military: 'Military',
  event: 'Event',
  concept: 'Concept',
  policy: 'Policy',
  market: 'Market',
  team: 'Team',
  company: 'Company',
  fund: 'Fund',
  sector: 'Sector',
  market_event: 'Market Event',
};

export function depthOpacity(depth: number, maxDepth: number): number {
  const normalized = Math.abs(depth) / Math.max(maxDepth, 1);
  return Math.max(0.35, 1 - normalized * 0.65);
}

export function applyOpacity(hex: string, opacity: number): string {
  const alpha = Math.round(opacity * 255).toString(16).padStart(2, '0');
  return hex + alpha;
}
