import type { KGNode, KGEdge, CausalPosition } from './types';

const LAYER_SPACING = 800;

/** Causal edge types that define directional flow */
const DIRECTIONAL_TYPES = new Set(['causal', 'temporal', 'hierarchical']);

export function computeCausalLayout(
  nodes: KGNode[],
  edges: KGEdge[],
  centralNodeId: number | null,
  nodeSizes?: Map<number, number>,
  dispersion: number = 1.0,
  repulsion: number = 1.0,
): Map<number, CausalPosition> {
  const positions = new Map<number, CausalPosition>();
  if (nodes.length === 0) return positions;

  const nodeMap = new Map<number, KGNode>();
  for (const n of nodes) nodeMap.set(n.id, n);

  // 1. Find central node
  let centerId = centralNodeId;
  if (centerId === null || !nodeMap.has(centerId)) {
    let best: KGNode | null = null;
    for (const n of nodes) {
      if (n.type === 'event') {
        if (!best || n.mention_count > best.mention_count) best = n;
      }
    }
    if (!best) {
      for (const n of nodes) {
        if (!best || n.mention_count > best.mention_count) best = n;
      }
    }
    centerId = best ? best.id : nodes[0].id;
  }

  // 2. Build adjacency lists
  const forward = new Map<number, { nodeId: number; edge: KGEdge }[]>();
  const backward = new Map<number, { nodeId: number; edge: KGEdge }[]>();
  const allNeighbors = new Map<number, Set<number>>();

  for (const e of edges) {
    if (!nodeMap.has(e.source_id) || !nodeMap.has(e.target_id)) continue;

    // Track all neighbors for force simulation
    if (!allNeighbors.has(e.source_id)) allNeighbors.set(e.source_id, new Set());
    if (!allNeighbors.has(e.target_id)) allNeighbors.set(e.target_id, new Set());
    allNeighbors.get(e.source_id)!.add(e.target_id);
    allNeighbors.get(e.target_id)!.add(e.source_id);

    const ct = e.causal_type;
    if (ct && DIRECTIONAL_TYPES.has(ct)) {
      if (!forward.has(e.source_id)) forward.set(e.source_id, []);
      forward.get(e.source_id)!.push({ nodeId: e.target_id, edge: e });
      if (!backward.has(e.target_id)) backward.set(e.target_id, []);
      backward.get(e.target_id)!.push({ nodeId: e.source_id, edge: e });
    }
  }

  // 3. Assign depths — prefer DB causal_depth, fall back to BFS
  const depthMap = new Map<number, number>();
  const roleMap = new Map<number, CausalPosition['role']>();

  // First pass: use DB causal_depth where available
  let hasDbDepths = false;
  for (const n of nodes) {
    if (n.causal_depth !== null && n.causal_depth !== undefined) {
      depthMap.set(n.id, n.causal_depth);
      roleMap.set(n.id, n.causal_depth === 0 ? 'central' : n.causal_depth < 0 ? 'upstream' : 'downstream');
      hasDbDepths = true;
    }
  }

  // If most nodes have DB depths, use those; otherwise fall back to BFS
  if (hasDbDepths && depthMap.size > nodes.length * 0.5) {
    // Fill in any nodes missing causal_depth via neighbor proximity
    for (const n of nodes) {
      if (!depthMap.has(n.id)) {
        // Find nearest neighbor with a depth
        let bestDepth = 1;
        for (const nb of allNeighbors.get(n.id) ?? []) {
          if (depthMap.has(nb)) { bestDepth = depthMap.get(nb)! + 1; break; }
        }
        depthMap.set(n.id, bestDepth);
        roleMap.set(n.id, bestDepth < 0 ? 'upstream' : 'downstream');
      }
    }
  } else {
    // BFS fallback
  depthMap.set(centerId, 0);
  roleMap.set(centerId, 'central');
  const visited = new Set<number>([centerId]);

  // Upstream BFS (backward)
  const upQueue: { nodeId: number; depth: number }[] = [];
  for (const { nodeId } of backward.get(centerId) ?? []) {
    if (!visited.has(nodeId) && nodeMap.has(nodeId)) {
      upQueue.push({ nodeId, depth: -1 });
      visited.add(nodeId);
      depthMap.set(nodeId, -1);
      roleMap.set(nodeId, 'upstream');
    }
  }
  while (upQueue.length > 0) {
    const { nodeId, depth } = upQueue.shift()!;
    for (const { nodeId: nextId } of backward.get(nodeId) ?? []) {
      if (!visited.has(nextId) && nodeMap.has(nextId)) {
        visited.add(nextId);
        depthMap.set(nextId, depth - 1);
        roleMap.set(nextId, 'upstream');
        upQueue.push({ nodeId: nextId, depth: depth - 1 });
      }
    }
  }

  // Downstream BFS (forward)
  const downQueue: { nodeId: number; depth: number }[] = [];
  for (const { nodeId } of forward.get(centerId) ?? []) {
    if (!visited.has(nodeId) && nodeMap.has(nodeId)) {
      downQueue.push({ nodeId, depth: 1 });
      visited.add(nodeId);
      depthMap.set(nodeId, 1);
      roleMap.set(nodeId, 'downstream');
    }
  }
  while (downQueue.length > 0) {
    const { nodeId, depth } = downQueue.shift()!;
    for (const { nodeId: nextId } of forward.get(nodeId) ?? []) {
      if (!visited.has(nextId) && nodeMap.has(nextId)) {
        visited.add(nextId);
        depthMap.set(nextId, depth + 1);
        roleMap.set(nextId, 'downstream');
        downQueue.push({ nodeId: nextId, depth: depth + 1 });
      }
    }
  }

  // Bidirectional BFS for remaining connected nodes
  const bidirQueue: number[] = [...visited];
  let bi = 0;
  while (bi < bidirQueue.length) {
    const nodeId = bidirQueue[bi++];
    const nodeDepth = depthMap.get(nodeId)!;
    for (const neighborId of allNeighbors.get(nodeId) ?? []) {
      if (!visited.has(neighborId) && nodeMap.has(neighborId)) {
        visited.add(neighborId);
        // Place on the side with fewer nodes, slightly further out
        const upCount = [...depthMap.values()].filter(d => d < 0).length;
        const downCount = [...depthMap.values()].filter(d => d > 0).length;
        const newDepth = upCount <= downCount ? nodeDepth - 1 : nodeDepth + 1;
        depthMap.set(neighborId, newDepth);
        roleMap.set(neighborId, newDepth < 0 ? 'upstream' : newDepth > 0 ? 'downstream' : 'lateral');
        bidirQueue.push(neighborId);
      }
    }
  }

  // Unreachable nodes
  const maxAbsDepth = Math.max(1, ...[...depthMap.values()].map(Math.abs));
  for (const n of nodes) {
    if (!visited.has(n.id)) {
      depthMap.set(n.id, -(maxAbsDepth + 1));
      roleMap.set(n.id, 'upstream');
    }
  }
  } // end BFS fallback else block

  // 4. Force-directed layout with x-axis pinning
  // Group nodes by depth for smart initial positioning
  const depthGroups = new Map<number, KGNode[]>();
  for (const n of nodes) {
    const d = depthMap.get(n.id) ?? 0;
    if (!depthGroups.has(d)) depthGroups.set(d, []);
    depthGroups.get(d)!.push(n);
  }

  // Initialize positions: for large depth groups, use grid layout
  const pos = new Map<number, { x: number; y: number }>();
  for (const [depth, group] of depthGroups) {
    const baseX = depth * LAYER_SPACING * dispersion;
    const count = group.length;

    if (count > 30) {
      // Grid layout for large groups: spread across multiple x-columns
      const cols = Math.ceil(Math.sqrt(count / 3)); // wider than tall
      const rows = Math.ceil(count / cols);
      const xSpread = LAYER_SPACING * 0.6 * dispersion; // spread across 60% of a layer
      const ySpacing = 40; // vertical spacing between rows

      // Sort by mention_count so important nodes are centered
      group.sort((a, b) => (b.mention_count || 1) - (a.mention_count || 1));

      for (let i = 0; i < group.length; i++) {
        const col = i % cols;
        const row = Math.floor(i / cols);
        const x = baseX + (col - cols / 2) * (xSpread / cols);
        const y = (row - rows / 2) * ySpacing;
        pos.set(group[i].id, { x, y });
      }
    } else {
      // Small groups: spread vertically with hash-based seeding
      for (let i = 0; i < group.length; i++) {
        const n = group[i];
        let hash = 0;
        for (let j = 0; j < n.label.length; j++) hash = (hash * 31 + n.label.charCodeAt(j)) | 0;
        const seedY = ((hash % 1000) / 1000 - 0.5) * Math.max(count, 10) * 60;
        pos.set(n.id, { x: baseX, y: seedY });
      }
    }
  }

  // Target x positions — STRICTLY pinned to depth column
  const targetX = new Map<number, number>();
  for (const n of nodes) {
    const depth = depthMap.get(n.id) ?? 0;
    targetX.set(n.id, depth * LAYER_SPACING * dispersion);
  }

  // Run force simulation (100 iterations)
  const ITERATIONS = 150;
  const REPULSION = 12000 * repulsion;
  const ATTRACTION = 0.003;
  const X_PULL = 0.4; // Strong x-pinning — strict depth columns
  const DAMPING = 0.85;

  for (let iter = 0; iter < ITERATIONS; iter++) {
    const forces = new Map<number, { fx: number; fy: number }>();
    for (const n of nodes) forces.set(n.id, { fx: 0, fy: 0 });

    // Repulsion between all nodes (Barnes-Hut-like: skip distant pairs)
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = pos.get(nodes[i].id)!;
        const b = pos.get(nodes[j].id)!;
        const dx = a.x - b.x;
        const dy = a.y - b.y;
        const dist2 = dx * dx + dy * dy + 1;
        if (dist2 > 4000000) continue; // Skip very distant pairs
        const force = REPULSION / dist2;
        const dist = Math.sqrt(dist2);
        const fx = (dx / dist) * force;
        const fy = (dy / dist) * force;
        forces.get(nodes[i].id)!.fx += fx;
        forces.get(nodes[i].id)!.fy += fy;
        forces.get(nodes[j].id)!.fx -= fx;
        forces.get(nodes[j].id)!.fy -= fy;
      }
    }

    // Attraction along edges
    for (const e of edges) {
      const a = pos.get(e.source_id);
      const b = pos.get(e.target_id);
      if (!a || !b) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.sqrt(dx * dx + dy * dy) + 1;
      const force = dist * ATTRACTION;
      const fx = (dx / dist) * force;
      const fy = (dy / dist) * force;
      forces.get(e.source_id)!.fx += fx;
      forces.get(e.source_id)!.fy += fy;
      forces.get(e.target_id)!.fx -= fx;
      forces.get(e.target_id)!.fy -= fy;
    }

    // X-axis gravity: pull nodes toward their depth column
    for (const n of nodes) {
      const p = pos.get(n.id)!;
      const tx = targetX.get(n.id)!;
      forces.get(n.id)!.fx += (tx - p.x) * X_PULL;
    }

    // Apply forces
    const decay = 1 - iter / ITERATIONS;
    for (const n of nodes) {
      const p = pos.get(n.id)!;
      const f = forces.get(n.id)!;
      p.x += f.fx * DAMPING * decay;
      p.y += f.fy * DAMPING * decay;
    }
  }

  // Snap x back to depth columns (clean horizontal alignment)
  for (const n of nodes) {
    const p = pos.get(n.id)!;
    const tx = targetX.get(n.id)!;
    // Blend: 25% snapped, 75% force-directed for wider organic spread
    p.x = tx * 0.25 + p.x * 0.75;
  }

  // 5. Size-aware collision detection & overlap resolution
  // Use actual node sizes (from nodeSizes map) plus padding to determine minimum distance
  const OVERLAP_PADDING = 12;
  const OVERLAP_ITERATIONS = 40;
  const FALLBACK_SIZE = 10;

  const getNodeSize = (id: number): number => {
    return nodeSizes?.get(id) ?? FALLBACK_SIZE;
  };

  for (let iter = 0; iter < OVERLAP_ITERATIONS; iter++) {
    let hadOverlap = false;
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = pos.get(nodes[i].id)!;
        const b = pos.get(nodes[j].id)!;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const minDist = getNodeSize(nodes[i].id) + getNodeSize(nodes[j].id) + OVERLAP_PADDING;
        if (dist < minDist && dist > 0) {
          hadOverlap = true;
          // Stronger push: move 60% of the overlap per iteration instead of 50%
          const overlap = (minDist - dist) * 0.6;
          const nx = dx / dist;
          const ny = dy / dist;
          a.x -= nx * overlap * 0.5;
          a.y -= ny * overlap * 0.5;
          b.x += nx * overlap * 0.5;
          b.y += ny * overlap * 0.5;
        } else if (dist === 0) {
          // Nodes at exact same position: nudge apart
          hadOverlap = true;
          const nudge = (getNodeSize(nodes[i].id) + getNodeSize(nodes[j].id)) / 2 + OVERLAP_PADDING;
          a.x -= nudge;
          b.x += nudge;
        }
      }
    }
    if (!hadOverlap) break; // Converged early
  }

  // 6. Normalize to fill screen space
  // Find bounding box of all positions
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const n of nodes) {
    const p = pos.get(n.id)!;
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }

  // Scale to a standard viewport (e.g., 2000x1500 centered at 0,0)
  const rangeX = maxX - minX || 1;
  const rangeY = maxY - minY || 1;
  // Scale X and Y independently to fill a wide landscape viewport
  const targetWidth = 4000;
  const targetHeight = 2400;
  const scaleX = targetWidth / rangeX;
  const scaleY = targetHeight / rangeY;
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;

  for (const n of nodes) {
    const p = pos.get(n.id)!;
    p.x = (p.x - cx) * scaleX;
    p.y = (p.y - cy) * scaleY;
  }

  // Build final positions
  for (const n of nodes) {
    const depth = depthMap.get(n.id) ?? 0;
    const role = roleMap.get(n.id) ?? 'lateral';
    const p = pos.get(n.id)!;
    positions.set(n.id, {
      x: p.x,
      y: p.y,
      depth,
      role,
    });
  }

  return positions;
}
