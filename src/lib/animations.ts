import type Sigma from 'sigma';
import type Graph from 'graphology';

// ─── Types ───────────────────────────────────────────────────────────────────

export type AnimationController = {
  cancel: () => void;
  onDone: (cb: () => void) => void;
};

// ─── Easing Functions ────────────────────────────────────────────────────────

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function easeOutQuart(t: number): number {
  return 1 - Math.pow(1 - t, 4);
}

function easeInOutQuint(t: number): number {
  return t < 0.5 ? 16 * t * t * t * t * t : 1 - Math.pow(-2 * t + 2, 5) / 2;
}

function easeOutExpo(t: number): number {
  return t === 1 ? 1 : 1 - Math.pow(2, -10 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

// ─── Color Interpolation ─────────────────────────────────────────────────────

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  // Handle 3-char hex
  const full = h.length === 3
    ? h[0] + h[0] + h[1] + h[1] + h[2] + h[2]
    : h;
  return [
    parseInt(full.slice(0, 2), 16) || 0,
    parseInt(full.slice(2, 4), 16) || 0,
    parseInt(full.slice(4, 6), 16) || 0,
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return '#' + [clamp(r), clamp(g), clamp(b)]
    .map(c => c.toString(16).padStart(2, '0'))
    .join('');
}

function hexLerp(a: string, b: string, t: number): string {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  return rgbToHex(
    ar + (br - ar) * t,
    ag + (bg - ag) * t,
    ab + (bb - ab) * t,
  );
}

// ─── Graph Utilities ─────────────────────────────────────────────────────────

function getGraphBounds(graph: Graph) {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  graph.forEachNode((_key, attrs) => {
    const x = attrs.x as number;
    const y = attrs.y as number;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  });
  // Guard against empty graph
  if (minX === Infinity) {
    return { cx: 0, cy: 0, minX: 0, maxX: 0, minY: 0, maxY: 0, width: 0, height: 0 };
  }
  return {
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
    minX, maxX, minY, maxY,
    width: maxX - minX,
    height: maxY - minY,
  };
}

function findStarNode(graph: Graph): string {
  let best = '';
  let bestScore = -1;
  graph.forEachNode((key, attrs) => {
    const deg = graph.degree(key);
    const size = (attrs.originalSize as number) || 1;
    const score = deg * size;
    if (score > bestScore) {
      bestScore = score;
      best = key;
    }
  });
  return best;
}

/** BFS from a start node, returns rings (arrays of node keys at each distance) */
function bfsRings(graph: Graph, startKey: string): string[][] {
  const visited = new Set<string>();
  const rings: string[][] = [];
  let frontier = [startKey];
  visited.add(startKey);

  while (frontier.length > 0) {
    rings.push([...frontier]);
    const nextFrontier: string[] = [];
    for (const key of frontier) {
      graph.forEachNeighbor(key, (neighbor) => {
        if (!visited.has(neighbor)) {
          visited.add(neighbor);
          nextFrontier.push(neighbor);
        }
      });
    }
    frontier = nextFrontier;
  }

  // Add any disconnected nodes as a final ring
  const remaining: string[] = [];
  graph.forEachNode((key) => {
    if (!visited.has(key)) remaining.push(key);
  });
  if (remaining.length > 0) rings.push(remaining);

  return rings;
}

// ─── Visual Store/Restore ────────────────────────────────────────────────────

interface StoredVisuals {
  nodes: Map<string, { color: string; size: number }>;
  edges: Map<string, { color: string; size: number }>;
}

function storeVisuals(graph: Graph): StoredVisuals {
  const nodes = new Map<string, { color: string; size: number }>();
  const edges = new Map<string, { color: string; size: number }>();

  graph.forEachNode((key, attrs) => {
    nodes.set(key, {
      color: (attrs.originalColor as string) || (attrs.color as string) || '#d4d4d4',
      size: (attrs.originalSize as number) || (attrs.size as number) || 2,
    });
  });

  graph.forEachEdge((key, attrs) => {
    edges.set(key, {
      color: (attrs.originalColor as string) || (attrs.color as string) || '#2a2a2a',
      size: (attrs.size as number) || 0.5,
    });
  });

  return { nodes, edges };
}

function restoreVisuals(graph: Graph, stored: StoredVisuals, sigma: Sigma) {
  for (const [key, v] of stored.nodes) {
    try {
      graph.setNodeAttribute(key, 'color', v.color);
      graph.setNodeAttribute(key, 'size', v.size);
    } catch { /* node may have been removed */ }
  }
  for (const [key, v] of stored.edges) {
    try {
      graph.setEdgeAttribute(key, 'color', v.color);
      graph.setEdgeAttribute(key, 'size', v.size);
    } catch { /* edge may have been removed */ }
  }
  sigma.refresh();
}

// ─── Controller Factory ──────────────────────────────────────────────────────

type InternalController = AnimationController & { _done: () => void };

function createController(cancelFn: () => void): InternalController {
  let doneCb: (() => void) | null = null;
  let fired = false;
  return {
    cancel: cancelFn,
    onDone: (cb) => { doneCb = cb; },
    _done: () => {
      if (fired) return;
      fired = true;
      if (doneCb) doneCb();
    },
  };
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// FLYTHROUGH — "Emergence"
// A cinematic journey from void to full graph.
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export function runFlythrough(
  sigma: Sigma,
  graph: Graph,
  duration: number = 15000,
  onProgress?: (progress: number) => void,
): AnimationController {
  const stored = storeVisuals(graph);
  const bounds = getGraphBounds(graph);
  const camera = sigma.getCamera();

  // Handle empty graph
  if (graph.order === 0) {
    const ctrl = createController(() => {});
    setTimeout(() => { onProgress?.(1); ctrl._done(); }, 0);
    return ctrl;
  }

  const starKey = findStarNode(graph);
  const starX = graph.getNodeAttribute(starKey, 'x') as number;
  const starY = graph.getNodeAttribute(starKey, 'y') as number;
  const rings = bfsRings(graph, starKey);

  // Phase timing (fractions of total duration)
  const P1_END = 3 / 15;    // Void: 0-3s
  const P2_END = 6 / 15;    // First Light: 3-6s
  const P3_END = 10 / 15;   // Cascade: 6-10s
  const P4_END = 13 / 15;   // Focus: 10-13s
  // P5: 13-15s              // Reveal

  // Track which nodes/edges have been "lit"
  const litNodes = new Set<string>();
  // Per-node fade start time (fraction), so each node fades independently
  const nodeFadeStart = new Map<string, number>();
  const NODE_FADE_DUR = 500 / duration; // 500ms expressed as fraction

  // Cascade scheduling: assign each BFS ring a start time within Phase 3
  const cascadeStart = P2_END;
  const cascadeEnd = P3_END;
  const cascadeDur = cascadeEnd - cascadeStart;
  const ringDelay = rings.length > 1 ? cascadeDur / rings.length : cascadeDur;

  // Schedule ring reveal times
  const ringStartFractions: number[] = [];
  for (let i = 0; i < rings.length; i++) {
    ringStartFractions.push(cascadeStart + i * ringDelay);
  }

  // Set initial state: everything dark
  graph.forEachNode((key) => {
    graph.setNodeAttribute(key, 'color', '#000000');
  });
  graph.forEachEdge((key) => {
    graph.setEdgeAttribute(key, 'color', '#000000');
  });
  camera.setState({ x: bounds.cx, y: bounds.cy, ratio: 4.0, angle: 0 });
  sigma.refresh();

  let cancelled = false;
  const startTime = performance.now();

  const ctrl = createController(() => {
    cancelled = true;
    restoreVisuals(graph, stored, sigma);
    camera.setState({ x: bounds.cx, y: bounds.cy, ratio: 1.0, angle: 0 });
    sigma.refresh();
    ctrl._done();
  });

  function tick() {
    if (cancelled) return;

    const elapsed = performance.now() - startTime;
    const p = Math.min(elapsed / duration, 1.0);
    onProgress?.(p);

    if (p >= 1.0) {
      // Final cleanup: restore everything
      restoreVisuals(graph, stored, sigma);
      camera.setState({ x: bounds.cx, y: bounds.cy, ratio: 1.0, angle: 0 });
      sigma.refresh();
      ctrl._done();
      return;
    }

    // ── Phase 1: Void (0 - 3s) ──
    // Slow zoom from 4.0 to 2.0, everything black
    if (p < P1_END) {
      const t = easeOutQuart(p / P1_END);
      camera.setState({
        x: bounds.cx,
        y: bounds.cy,
        ratio: lerp(4.0, 2.0, t),
        angle: 0,
      });
    }

    // ── Phase 2: First Light (3-6s) ──
    // Star node fades to its color, neighbors to 30% brightness
    else if (p < P2_END) {
      const t = easeInOutCubic((p - P1_END) / (P2_END - P1_END));

      // Light up star node
      if (!litNodes.has(starKey)) {
        litNodes.add(starKey);
        nodeFadeStart.set(starKey, P1_END);
      }

      // Light up immediate neighbors at 30% when halfway through phase 2
      if (t > 0.3 && rings.length > 1) {
        for (const neighbor of rings[1]) {
          if (!litNodes.has(neighbor)) {
            litNodes.add(neighbor);
            nodeFadeStart.set(neighbor, P1_END + (P2_END - P1_END) * 0.3);
          }
        }
      }

      // Camera drifts toward star and zooms in
      camera.setState({
        x: lerp(bounds.cx, starX, t * 0.6),
        y: lerp(bounds.cy, starY, t * 0.6),
        ratio: lerp(2.0, 1.2, t),
        angle: 0,
      });
    }

    // ── Phase 3: Cascade (6-10s) ──
    // BFS wave of light spreading outward
    else if (p < P3_END) {
      const cascadeT = (p - cascadeStart) / cascadeDur;

      // Activate rings based on time
      for (let i = 0; i < rings.length; i++) {
        if (p >= ringStartFractions[i]) {
          for (const key of rings[i]) {
            if (!litNodes.has(key)) {
              litNodes.add(key);
              nodeFadeStart.set(key, ringStartFractions[i]);
            }
          }
        }
      }

      // Camera: pan toward center while zooming in
      const t = easeInOutCubic(cascadeT);
      const wavefrontX = lerp(starX, bounds.cx, t * 0.5);
      const wavefrontY = lerp(starY, bounds.cy, t * 0.5);
      camera.setState({
        x: lerp(starX * 0.6 + bounds.cx * 0.4, wavefrontX, t),
        y: lerp(starY * 0.6 + bounds.cy * 0.4, wavefrontY, t),
        ratio: lerp(1.2, 0.8, easeOutQuart(cascadeT)),
        angle: 0,
      });
    }

    // ── Phase 4: Focus (10-13s) ──
    // Zoom tight on star node, all lit
    else if (p < P4_END) {
      // Ensure all nodes are lit
      graph.forEachNode((key) => {
        if (!litNodes.has(key)) {
          litNodes.add(key);
          nodeFadeStart.set(key, P3_END);
        }
      });

      const t = easeInOutQuint((p - P3_END) / (P4_END - P3_END));
      camera.setState({
        x: lerp(bounds.cx * 0.5 + starX * 0.5, starX, t),
        y: lerp(bounds.cy * 0.5 + starY * 0.5, starY, t),
        ratio: lerp(0.8, 0.3, t),
        angle: 0,
      });
    }

    // ── Phase 5: Reveal (13-15s) ──
    // Ease back to full view
    else {
      const t = easeInOutCubic((p - P4_END) / (1.0 - P4_END));
      camera.setState({
        x: lerp(starX, bounds.cx, t),
        y: lerp(starY, bounds.cy, t),
        ratio: lerp(0.3, 1.0, t),
        angle: 0,
      });
    }

    // ── Update node colors every frame ──
    graph.forEachNode((key) => {
      const orig = stored.nodes.get(key);
      if (!orig) return;

      if (!litNodes.has(key)) {
        graph.setNodeAttribute(key, 'color', '#000000');
        return;
      }

      const fadeStart = nodeFadeStart.get(key)!;
      const fadeProgress = Math.min((p - fadeStart) / NODE_FADE_DUR, 1.0);
      const easedFade = easeOutExpo(Math.max(0, fadeProgress));

      // During phase 2, ring-1 neighbors only go to 30% brightness
      if (p < P2_END && rings.length > 1 && rings[1].includes(key)) {
        const dimmedColor = hexLerp('#000000', orig.color, 0.3);
        graph.setNodeAttribute(key, 'color', hexLerp('#000000', dimmedColor, easedFade));
      } else {
        graph.setNodeAttribute(key, 'color', hexLerp('#000000', orig.color, easedFade));
      }
    });

    // ── Update edge colors every frame ──
    graph.forEachEdge((edgeKey, _attrs, source, target) => {
      if (litNodes.has(source) && litNodes.has(target)) {
        const sFade = nodeFadeStart.get(source);
        const tFade = nodeFadeStart.get(target);
        if (sFade !== undefined && tFade !== undefined) {
          const edgeFadeStart = Math.max(sFade, tFade) + NODE_FADE_DUR * 0.5;
          const edgeFadeProgress = Math.min((p - edgeFadeStart) / NODE_FADE_DUR, 1.0);
          const origEdge = stored.edges.get(edgeKey);
          const targetColor = origEdge ? origEdge.color : '#2a2a2a';
          if (edgeFadeProgress > 0) {
            graph.setEdgeAttribute(edgeKey, 'color', hexLerp('#000000', targetColor, easeOutExpo(edgeFadeProgress)));
          } else {
            graph.setEdgeAttribute(edgeKey, 'color', '#000000');
          }
        }
      } else {
        graph.setEdgeAttribute(edgeKey, 'color', '#000000');
      }
    });

    sigma.refresh();
    requestAnimationFrame(tick);
  }

  requestAnimationFrame(tick);
  return ctrl;
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// REVEAL — "Genesis"
// Nodes materialize one by one from nothing, most important first.
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export function runReveal(
  sigma: Sigma,
  graph: Graph,
  duration: number = 15000,
  onProgress?: (progress: number) => void,
): AnimationController {
  const stored = storeVisuals(graph);
  const bounds = getGraphBounds(graph);
  const camera = sigma.getCamera();

  // Handle empty graph
  if (graph.order === 0) {
    const ctrl = createController(() => {});
    setTimeout(() => { onProgress?.(1); ctrl._done(); }, 0);
    return ctrl;
  }

  // Sort nodes: highest (degree * originalSize) first
  const sortedNodes: string[] = [];
  graph.forEachNode((key) => sortedNodes.push(key));
  sortedNodes.sort((a, b) => {
    const scoreA = graph.degree(a) * ((graph.getNodeAttribute(a, 'originalSize') as number) || 1);
    const scoreB = graph.degree(b) * ((graph.getNodeAttribute(b, 'originalSize') as number) || 1);
    return scoreB - scoreA;
  });

  const totalNodes = sortedNodes.length;
  const REVEAL_PHASE_END = 12 / 15; // 0-12s: individual reveals
  // Each node gets staggered: one starts every (REVEAL_PHASE_END * duration) / totalNodes ms
  const staggerFraction = REVEAL_PHASE_END / Math.max(totalNodes, 1);
  const NODE_GROW_DUR = 400 / duration; // 400ms in fraction units

  // Per-node reveal start fraction
  const nodeRevealStart = new Map<string, number>();
  for (let i = 0; i < totalNodes; i++) {
    nodeRevealStart.set(sortedNodes[i], i * staggerFraction);
  }

  // Set initial state: all nodes invisible
  graph.forEachNode((key) => {
    graph.setNodeAttribute(key, 'size', 0.001); // near-zero, not exactly 0
    graph.setNodeAttribute(key, 'color', '#000000');
  });
  graph.forEachEdge((key) => {
    graph.setEdgeAttribute(key, 'color', '#000000');
    graph.setEdgeAttribute(key, 'size', 0.001);
  });

  // Camera: zoomed out, centered
  camera.setState({ x: bounds.cx, y: bounds.cy, ratio: 2.0, angle: 0 });
  sigma.refresh();

  let cancelled = false;
  const startTime = performance.now();

  const ctrl = createController(() => {
    cancelled = true;
    restoreVisuals(graph, stored, sigma);
    camera.setState({ x: bounds.cx, y: bounds.cy, ratio: 1.0, angle: 0 });
    sigma.refresh();
    ctrl._done();
  });

  function tick() {
    if (cancelled) return;

    const elapsed = performance.now() - startTime;
    const p = Math.min(elapsed / duration, 1.0);
    onProgress?.(p);

    if (p >= 1.0) {
      restoreVisuals(graph, stored, sigma);
      camera.setState({ x: bounds.cx, y: bounds.cy, ratio: 1.0, angle: 0 });
      sigma.refresh();
      ctrl._done();
      return;
    }

    // ── Node animation ──
    const visibleNodes = new Set<string>();

    for (const key of sortedNodes) {
      const revealStart = nodeRevealStart.get(key)!;
      const orig = stored.nodes.get(key)!;

      if (p < revealStart) {
        // Not yet revealed
        graph.setNodeAttribute(key, 'size', 0.001);
        graph.setNodeAttribute(key, 'color', '#000000');
        continue;
      }

      visibleNodes.add(key);
      const localT = Math.min((p - revealStart) / NODE_GROW_DUR, 1.0);
      const eased = easeOutQuart(localT);

      // Size: grows from near-zero to original
      graph.setNodeAttribute(key, 'size', lerp(0.001, orig.size, eased));
      // Color: fades from black to original
      graph.setNodeAttribute(key, 'color', hexLerp('#000000', orig.color, eased));
    }

    // ── Edge animation: fade in when both endpoints visible ──
    graph.forEachEdge((edgeKey, _attrs, source, target) => {
      if (visibleNodes.has(source) && visibleNodes.has(target)) {
        const sStart = nodeRevealStart.get(source)!;
        const tStart = nodeRevealStart.get(target)!;
        const edgeStart = Math.max(sStart, tStart) + NODE_GROW_DUR * 0.3;
        const origEdge = stored.edges.get(edgeKey);
        if (origEdge && p >= edgeStart) {
          const edgeT = Math.min((p - edgeStart) / (NODE_GROW_DUR * 1.5), 1.0);
          const eased = easeOutQuart(edgeT);
          graph.setEdgeAttribute(edgeKey, 'color', hexLerp('#000000', origEdge.color, eased));
          graph.setEdgeAttribute(edgeKey, 'size', lerp(0.001, origEdge.size, eased));
        }
      }
    });

    // ── Camera: gentle drift + zoom ──
    if (p < REVEAL_PHASE_END) {
      const camT = easeInOutCubic(p / REVEAL_PHASE_END);
      // Gentle figure-8 drift for visual interest
      const driftX = Math.sin(p * Math.PI * 4) * bounds.width * 0.02;
      const driftY = Math.cos(p * Math.PI * 2.5) * bounds.height * 0.015;
      camera.setState({
        x: bounds.cx + driftX,
        y: bounds.cy + driftY,
        ratio: lerp(2.5, 0.9, camT),
        angle: 0,
      });
    } else {
      // Phase 2: settle to center with slight zoom out (12-15s)
      const settleT = easeInOutQuint((p - REVEAL_PHASE_END) / (1.0 - REVEAL_PHASE_END));
      camera.setState({
        x: lerp(bounds.cx, bounds.cx, settleT),
        y: lerp(bounds.cy, bounds.cy, settleT),
        ratio: lerp(0.9, 1.0, settleT),
        angle: 0,
      });
    }

    sigma.refresh();
    requestAnimationFrame(tick);
  }

  requestAnimationFrame(tick);
  return ctrl;
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// ROTATION — "Observatory"
// A slow orbital scan spotlighting each event cluster in turn.
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export function runRotation(
  sigma: Sigma,
  graph: Graph,
  eventClusters: Map<string, Set<string>>,
  duration: number = 15000,
  onProgress?: (progress: number) => void,
): AnimationController {
  const stored = storeVisuals(graph);
  const bounds = getGraphBounds(graph);
  const camera = sigma.getCamera();

  // Handle empty graph
  if (graph.order === 0) {
    const ctrl = createController(() => {});
    setTimeout(() => { onProgress?.(1); ctrl._done(); }, 0);
    return ctrl;
  }

  // Orbit parameters
  const orbitRadius = Math.max(bounds.width, bounds.height) * 0.2 || 50;
  const ORBIT_END = 12 / 15; // Orbit phase: 0-12s
  const CROSSFADE_DUR = 500 / duration; // 500ms crossfade between clusters

  // Build cluster list, filter empties
  const clusters = Array.from(eventClusters.entries())
    .filter(([, nodes]) => nodes.size > 0);
  const numClusters = clusters.length;

  // Time each cluster gets during the orbit phase
  const clusterSlotDuration = numClusters > 0 ? ORBIT_END / numClusters : ORBIT_END;

  // Per-node current color state for smooth crossfade
  const nodeTargetColor = new Map<string, string>();

  // Camera start position for return phase
  let orbitEndState = { x: bounds.cx, y: bounds.cy, ratio: 0.8 };

  let cancelled = false;
  const startTime = performance.now();

  const ctrl = createController(() => {
    cancelled = true;
    restoreVisuals(graph, stored, sigma);
    camera.setState({ x: bounds.cx, y: bounds.cy, ratio: 1.0, angle: 0 });
    sigma.refresh();
    ctrl._done();
  });

  function tick() {
    if (cancelled) return;

    const elapsed = performance.now() - startTime;
    const p = Math.min(elapsed / duration, 1.0);
    onProgress?.(p);

    if (p >= 1.0) {
      restoreVisuals(graph, stored, sigma);
      camera.setState({ x: bounds.cx, y: bounds.cy, ratio: 1.0, angle: 0 });
      sigma.refresh();
      ctrl._done();
      return;
    }

    // ── Phase 1: Orbit + Cluster Spotlights (0-12s) ──
    if (p < ORBIT_END) {
      const orbitT = p / ORBIT_END;
      // Eased orbit — accelerates from rest, decelerates to rest
      const easedOrbitT = easeInOutCubic(orbitT);
      const angle = easedOrbitT * Math.PI * 2;

      // Smooth orbit with breathing radius (slightly oscillating)
      const breathe = 1.0 + Math.sin(orbitT * Math.PI * 6) * 0.1;
      const orbX = bounds.cx + orbitRadius * breathe * Math.cos(angle);
      const orbY = bounds.cy + orbitRadius * breathe * Math.sin(angle);

      camera.setState({ x: orbX, y: orbY, ratio: 0.8, angle: 0 });
      orbitEndState = { x: orbX, y: orbY, ratio: 0.8 };

      // Determine active cluster and crossfade
      if (numClusters > 0) {
        const rawClusterIndex = orbitT * numClusters;
        const activeIndex = Math.min(Math.floor(rawClusterIndex), numClusters - 1);
        const activeCluster = clusters[activeIndex][1];

        // Compute crossfade: how far into the current cluster slot are we?
        const slotProgress = rawClusterIndex - activeIndex;
        // Fade in at start of slot, fade between clusters
        const fadeIn = Math.min(slotProgress / (CROSSFADE_DUR / clusterSlotDuration), 1.0);
        const easeIn = easeOutQuart(fadeIn);

        // Determine which nodes should be spotlit
        const spotlitNodes = new Set<string>();
        for (const key of activeCluster) spotlitNodes.add(key);

        // Smooth crossfade: lerp toward target color each frame (exponential approach)
        const fadeSpeed = 0.08; // Higher = faster transitions
        graph.forEachNode((key) => {
          const orig = stored.nodes.get(key);
          if (!orig) return;

          const current = (graph.getNodeAttribute(key, 'color') as string) || '#0a0a0a';

          if (spotlitNodes.has(key)) {
            // Spotlight: bright white
            const target = hexLerp(orig.color, '#ffffff', 0.8);
            const blended = hexLerp(current, target, fadeSpeed);
            graph.setNodeAttribute(key, 'color', blended);
          } else {
            // Dimmed: near black
            const blended = hexLerp(current, '#0a0a0a', fadeSpeed);
            graph.setNodeAttribute(key, 'color', blended);
          }
        });

        // Edge coloring
        graph.forEachEdge((edgeKey, _attrs, source, target) => {
          if (spotlitNodes.has(source) && spotlitNodes.has(target)) {
            graph.setEdgeAttribute(edgeKey, 'color', hexLerp('#050505', '#404040', easeIn));
          } else {
            graph.setEdgeAttribute(edgeKey, 'color', '#050505');
          }
        });
      }
    }

    // ── Phase 2: Return to center + restore (12-15s) ──
    else {
      const returnT = easeInOutCubic((p - ORBIT_END) / (1.0 - ORBIT_END));

      camera.setState({
        x: lerp(orbitEndState.x, bounds.cx, returnT),
        y: lerp(orbitEndState.y, bounds.cy, returnT),
        ratio: lerp(orbitEndState.ratio, 1.0, returnT),
        angle: 0,
      });

      // Smoothly restore all node colors with accelerating convergence
      const restoreSpeed = 0.05 + returnT * 0.15; // accelerates as we approach end
      graph.forEachNode((key) => {
        const orig = stored.nodes.get(key);
        if (!orig) return;
        const current = (graph.getNodeAttribute(key, 'color') as string) || '#0a0a0a';
        graph.setNodeAttribute(key, 'color', hexLerp(current, orig.color, restoreSpeed));
      });

      // Restore edge colors
      graph.forEachEdge((edgeKey) => {
        const orig = stored.edges.get(edgeKey);
        if (!orig) return;
        const current = (graph.getEdgeAttribute(edgeKey, 'color') as string) || '#050505';
        graph.setEdgeAttribute(edgeKey, 'color', hexLerp(current, orig.color, restoreSpeed));
      });
    }

    sigma.refresh();
    requestAnimationFrame(tick);
  }

  requestAnimationFrame(tick);
  return ctrl;
}
