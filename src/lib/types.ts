export interface KGNode {
  id: number;
  label: string;
  type: 'person' | 'organization' | 'event' | 'location' | 'concept' | 'policy' | 'military' | 'market' | 'team' | 'company' | 'fund' | 'sector' | 'market_event';
  description: string | null;
  metadata: Record<string, unknown>;
  mention_count: number;
  event_ids: string[];
  causal_depth: number | null;
  causal_role: 'central' | 'upstream' | 'downstream' | 'lateral' | null;
  last_seen_at: string | null;
}

export interface CausalPosition {
  x: number;
  y: number;
  depth: number;
  role: 'central' | 'upstream' | 'downstream' | 'lateral';
}

export interface KGEdge {
  id: number;
  source_id: number;
  target_id: number;
  relationship: string;
  causal_type: 'causal' | 'correlative' | 'hierarchical' | 'temporal' | 'adversarial' | 'collaborative' | null;
  weight: number;
  evidence: string | null;
  article_ids: number[];
  event_ids: string[];
}

export interface GraphData {
  nodes: KGNode[];
  edges: KGEdge[];
}

export interface NodeDetailData {
  node: KGNode;
  edges: KGEdge[];
  connectedNodes: KGNode[];
}
