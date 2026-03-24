'use client';

import { useEffect, useRef, useCallback } from 'react';
import Graph from 'graphology';
import { SigmaContainer, useLoadGraph, useRegisterEvents, useSigma } from '@react-sigma/core';
import '@react-sigma/core/lib/style.css';
import type { KGNode, KGEdge } from '@/lib/types';
import { NODE_COLORS, depthOpacity, applyOpacity } from '@/lib/theme';
import { computeCausalLayout } from '@/lib/causal-layout';
import { runFlythrough, runReveal, runRotation } from '@/lib/animations';
import type { AnimationController } from '@/lib/animations';

interface EventInfo {
  id: string;
  title: string;
}

export type AnimationMode = 'flythrough' | 'reveal' | 'rotation' | null;

type HoverDepth = 1 | 2 | 3;

interface GraphCanvasProps {
  nodes: KGNode[];
  edges: KGEdge[];
  onSelectNode: (nodeId: number | null) => void;
  selectedNodeId: number | null;
  activeTypes: Set<string>;
  searchQuery: string;
  selectedEventId: string | null;
  events: EventInfo[];
  causalFilter: 'all' | 'upstream' | 'downstream';
  nodeSizeScale: number;
  gravity: number;
  dispersion: number;
  hoverDepth: HoverDepth;
  heatMapOn: boolean;
  animationMode: AnimationMode;
  onAnimationDone: () => void;
  onAnimationProgress: (progress: number) => void;
  animationProgress: number;
}

/**
 * Find the graph node whose label best matches the selected event title.
 * Falls back to highest mention_count event node.
 */
function findCentralNodeId(
  nodes: KGNode[],
  selectedEventId: string | null,
  events: EventInfo[],
): number | null {
  if (selectedEventId && events.length > 0) {
    const event = events.find((e) => e.id === selectedEventId);
    if (event) {
      const title = event.title.toLowerCase();
      // Try exact-ish match first
      for (const n of nodes) {
        if (n.label.toLowerCase() === title) return n.id;
      }
      // Try contains match
      for (const n of nodes) {
        if (n.label.toLowerCase().includes(title) || title.includes(n.label.toLowerCase())) {
          return n.id;
        }
      }
      // Try word overlap
      const titleWords = title.split(/\s+/).filter((w) => w.length > 3);
      let bestNode: KGNode | null = null;
      let bestOverlap = 0;
      for (const n of nodes) {
        const nodeWords = n.label.toLowerCase().split(/\s+/);
        const overlap = titleWords.filter((w) => nodeWords.some((nw) => nw.includes(w))).length;
        if (overlap > bestOverlap) {
          bestOverlap = overlap;
          bestNode = n;
        }
      }
      if (bestNode && bestOverlap > 0) return bestNode.id;
    }
  }
  return null; // let computeCausalLayout pick the best event node
}

/** Check if a date string is within the last 48 hours */
function isRecentlyActive(lastSeenAt: string | null): boolean {
  if (!lastSeenAt) return false;
  const seen = new Date(lastSeenAt).getTime();
  if (isNaN(seen)) return false;
  const now = Date.now();
  const fortyEightHours = 48 * 60 * 60 * 1000;
  return now - seen <= fortyEightHours;
}

/** BFS to find neighbors at a given depth */
function getNeighborsAtDepth(graph: Graph, nodeKey: string, depth: number): Set<string> {
  const visited = new Set([nodeKey]);
  let frontier = [nodeKey];
  for (let d = 0; d < depth; d++) {
    const nextFrontier: string[] = [];
    for (const key of frontier) {
      for (const neighbor of graph.neighbors(key)) {
        if (!visited.has(neighbor)) {
          visited.add(neighbor);
          nextFrontier.push(neighbor);
        }
      }
    }
    frontier = nextFrontier;
  }
  return visited;
}

function GraphLoader({
  nodes,
  edges,
  onSelectNode,
  selectedNodeId,
  activeTypes,
  searchQuery,
  selectedEventId,
  events,
  causalFilter,
  nodeSizeScale,
  gravity,
  dispersion,
  hoverDepth,
  heatMapOn,
  animationMode,
  onAnimationDone,
  onAnimationProgress,
}: GraphCanvasProps) {
  const loadGraph = useLoadGraph();
  const registerEvents = useRegisterEvents();
  const sigma = useSigma();
  const hoveredNodeRef = useRef<string | null>(null);
  const draggedNodeRef = useRef<string | null>(null);
  const isDraggingRef = useRef(false);
  const originalPositionsRef = useRef<Map<string, { x: number; y: number }>>(new Map());
  const springAnimRef = useRef<number | null>(null);
  const gravityRef = useRef(gravity);
  const animControllerRef = useRef<AnimationController | null>(null);
  const nodesRef = useRef<KGNode[]>(nodes);
  nodesRef.current = nodes;

  // Keep gravityRef in sync
  useEffect(() => {
    gravityRef.current = gravity;
  }, [gravity]);

  // Build and load graph when data changes
  useEffect(() => {
    const graph = new Graph();

    // Determine central node
    const centralNodeId = findCentralNodeId(nodes, selectedEventId, events);

    // Pre-compute node sizes so we can pass them to the layout for overlap resolution
    const nodeSizeMap = new Map<number, number>();
    for (const node of nodes) {
      const isCentralGuess = node.id === centralNodeId;
      let sz: number;
      if (isCentralGuess) {
        sz = 25;
      } else if (node.type === 'company') {
        sz = Math.max(6, 14 - Math.abs(node.causal_depth ?? 0) * 2);
      } else {
        const depthSize = Math.max(5, 20 - Math.abs(node.causal_depth ?? 0) * 3);
        const mentionSize = Math.log2((node.mention_count || 1) + 1) * 2;
        sz = Math.max(5, (depthSize + mentionSize) / 2);
      }
      // Apply 48hr glow size boost (not for company nodes — they stay uniform)
      if (isRecentlyActive(node.last_seen_at) && node.type !== 'company') {
        sz = sz * 1.3;
      }
      sz = sz * nodeSizeScale;
      nodeSizeMap.set(node.id, sz);
    }

    // Compute causal layout on all nodes/edges first (with node sizes for overlap)
    const causalPositions = computeCausalLayout(nodes, edges, centralNodeId, nodeSizeMap, dispersion, 1.0);

    // Find max depth for opacity calculation
    let maxDepth = 1;
    for (const pos of causalPositions.values()) {
      const absD = Math.abs(pos.depth);
      if (absD > maxDepth) maxDepth = absD;
    }

    // Build a set of valid node IDs for filtering
    const nodeIdSet = new Set<number>();

    for (const node of nodes) {
      if (!activeTypes.has(node.type)) continue;
      if (searchQuery && !node.label.toLowerCase().includes(searchQuery.toLowerCase())) continue;

      // Apply causal filter
      const pos = causalPositions.get(node.id);
      if (pos && causalFilter !== 'all') {
        if (causalFilter === 'upstream' && pos.depth > 0) continue;
        if (causalFilter === 'downstream' && pos.depth < 0) continue;
      }

      nodeIdSet.add(node.id);

      const position = pos ?? { x: 0, y: 0, depth: 0, role: 'lateral' as const };
      const isCentral = position.role === 'central';
      const active48hr = isRecentlyActive(node.last_seen_at);

      // Size: central=25, companies=uniform by depth, others blend depth+mentions
      let size: number;
      if (isCentral) {
        size = 25;
      } else if (node.type === 'company') {
        // Company nodes: uniform size by depth layer only (color conveys weight)
        size = Math.max(6, 14 - Math.abs(position.depth) * 2);
      } else {
        const depthSize = Math.max(5, 20 - Math.abs(position.depth) * 3);
        const mentionSize = Math.log2((node.mention_count || 1) + 1) * 2;
        size = Math.max(5, (depthSize + mentionSize) / 2);
      }

      // 48hr activity glow: larger size (but NOT for company nodes — they stay uniform)
      if (active48hr && node.type !== 'company') {
        size = size * 1.3;
      }

      // Apply node size scale
      size = size * nodeSizeScale;

      // Color: depends on heatMapOn mode and portfolio weightage
      let color: string;

      // For company nodes with portfolio value, compute brightness by weightage
      // Highest value = white (#ffffff), lowest = dark grey (#3a3a3a)
      const metaVal = (node.metadata as Record<string, unknown> | null)?.value_millions;
      const isPortfolioCompany = node.type === 'company' && typeof metaVal === 'number';
      let portfolioBrightness: number | null = null;
      if (isPortfolioCompany) {
        const val = metaVal as number;
        // Use log scale: NVIDIA at $2118M = brightest, $3M holdings = dimmest
        // log(2118) ≈ 7.66, log(3) ≈ 1.10 → range ~6.5
        const logVal = Math.log(Math.max(val, 1));
        const logMax = Math.log(2200); // ~NVIDIA
        const logMin = Math.log(2);    // smallest holdings
        portfolioBrightness = Math.max(0, Math.min(1, (logVal - logMin) / (logMax - logMin)));
      }

      if (heatMapOn) {
        if (active48hr) {
          color = '#ff3333';
        } else {
          const baseColor = NODE_COLORS[node.type] || '#606060';
          const opacity = depthOpacity(position.depth, maxDepth);
          color = applyOpacity(baseColor, opacity);
        }
      } else if (isCentral) {
        color = '#ffffff';
      } else if (portfolioBrightness !== null) {
        // Portfolio weightage gradient: white (#ffffff) → dark grey (#2a2a2a)
        const bright = Math.round(42 + portfolioBrightness * 213); // 42 (0x2a) to 255 (0xff)
        color = '#' + bright.toString(16).padStart(2, '0').repeat(3);
      } else if (active48hr) {
        color = '#ffffff';
      } else {
        const baseColor = NODE_COLORS[node.type] || '#606060';
        const opacity = depthOpacity(position.depth, maxDepth);
        color = applyOpacity(baseColor, opacity);
      }

      graph.addNode(String(node.id), {
        label: node.label,
        size,
        color,
        x: position.x,
        y: position.y,
        type: 'circle',
        originalColor: color,
        originalSize: size,
        isHotNode: heatMapOn && active48hr,
      });
    }

    for (const edge of edges) {
      if (!nodeIdSet.has(edge.source_id) || !nodeIdSet.has(edge.target_id)) continue;
      const sourceKey = String(edge.source_id);
      const targetKey = String(edge.target_id);
      if (graph.hasNode(sourceKey) && graph.hasNode(targetKey)) {
        const edgeKey = `${edge.id}`;
        if (!graph.hasEdge(edgeKey)) {
          graph.addEdge(sourceKey, targetKey, {
            key: edgeKey,
            size: Math.max(0.5, Math.log2((edge.weight || 1) + 1)),
            color: '#2a2a2a',
            label: edge.relationship,
            originalColor: '#2a2a2a',
          });
        }
      }
    }

    // Heat map: tint 1st-order neighbors of hot nodes
    if (heatMapOn) {
      const hotNodes = new Set<string>();
      graph.forEachNode((nodeKey, attrs) => {
        if (attrs.isHotNode) hotNodes.add(nodeKey);
      });
      for (const hotKey of hotNodes) {
        for (const neighbor of graph.neighbors(hotKey)) {
          const attrs = graph.getNodeAttributes(neighbor);
          if (!attrs.isHotNode) {
            graph.setNodeAttribute(neighbor, 'color', '#661111');
            graph.setNodeAttribute(neighbor, 'originalColor', '#661111');
          }
        }
      }
    }

    loadGraph(graph);

    // Store original layout positions for gravity spring-back
    const origPos = new Map<string, { x: number; y: number }>();
    graph.forEachNode((nodeKey, attrs) => {
      origPos.set(nodeKey, { x: attrs.x as number, y: attrs.y as number });
    });
    originalPositionsRef.current = origPos;
  }, [nodes, edges, loadGraph, activeTypes, searchQuery, selectedEventId, events, causalFilter, nodeSizeScale, dispersion, heatMapOn]);

  // Register sigma event handlers (click, hover)
  useEffect(() => {
    registerEvents({
      clickNode: (event) => {
        // Only fire click if we weren't dragging
        if (!isDraggingRef.current) {
          const nodeId = parseInt(event.node, 10);
          onSelectNode(nodeId);
        }
        isDraggingRef.current = false;
      },
      clickStage: () => {
        if (!isDraggingRef.current) {
          onSelectNode(null);
        }
        isDraggingRef.current = false;
      },
      downNode: (event) => {
        draggedNodeRef.current = event.node;
        isDraggingRef.current = false;
        // Disable camera movement while dragging a node
        const camera = sigma.getCamera();
        camera.disable();
      },
      enterNode: (event) => {
        if (draggedNodeRef.current) return; // Don't update hover while dragging
        hoveredNodeRef.current = event.node;
        const graph = sigma.getGraph();
        const neighbors = getNeighborsAtDepth(graph, event.node, hoverDepth);

        graph.forEachNode((nodeKey, attrs) => {
          if (neighbors.has(nodeKey)) {
            graph.setNodeAttribute(nodeKey, 'color', attrs.originalColor as string);
            graph.setNodeAttribute(nodeKey, 'zIndex', 1);
            graph.setNodeAttribute(nodeKey, 'forceLabel', true);
          } else {
            graph.setNodeAttribute(nodeKey, 'color', '#1a1a1a');
            graph.setNodeAttribute(nodeKey, 'zIndex', 0);
            graph.setNodeAttribute(nodeKey, 'forceLabel', false);
          }
        });

        graph.forEachEdge((edgeKey, attrs, source, target) => {
          if (neighbors.has(source) && neighbors.has(target)) {
            graph.setEdgeAttribute(edgeKey, 'color', '#404040');
            graph.setEdgeAttribute(edgeKey, 'size', Math.max(1, (attrs.size as number) || 1));
          } else {
            graph.setEdgeAttribute(edgeKey, 'color', '#0a0a0a');
            graph.setEdgeAttribute(edgeKey, 'size', 0.2);
          }
        });

        sigma.refresh();
      },
      leaveNode: () => {
        if (draggedNodeRef.current) return; // Don't clear hover while dragging
        hoveredNodeRef.current = null;
        const graph = sigma.getGraph();

        graph.forEachNode((nodeKey, attrs) => {
          graph.setNodeAttribute(nodeKey, 'color', attrs.originalColor as string);
          graph.setNodeAttribute(nodeKey, 'zIndex', 0);
          graph.setNodeAttribute(nodeKey, 'forceLabel', false);
        });

        graph.forEachEdge((edgeKey, attrs) => {
          graph.setEdgeAttribute(edgeKey, 'color', attrs.originalColor as string || '#1a1a1a');
        });

        sigma.refresh();
      },
    });
  }, [registerEvents, sigma, onSelectNode, hoverDepth]);

  // Setup drag handlers on the sigma container (mousemove + mouseup)
  useEffect(() => {
    const container = sigma.getContainer();
    if (!container) return;

    const handleMouseMove = (e: MouseEvent) => {
      if (!draggedNodeRef.current) return;

      // Mark that we're actively dragging (moved the mouse)
      isDraggingRef.current = true;

      const graph = sigma.getGraph();
      const pos = sigma.viewportToGraph({ x: e.offsetX, y: e.offsetY });
      graph.setNodeAttribute(draggedNodeRef.current, 'x', pos.x);
      graph.setNodeAttribute(draggedNodeRef.current, 'y', pos.y);

      // Prevent default to avoid text selection while dragging
      e.preventDefault();
      e.stopPropagation();
    };

    const handleMouseUp = () => {
      if (draggedNodeRef.current) {
        const releasedNode = draggedNodeRef.current;
        draggedNodeRef.current = null;
        const camera = sigma.getCamera();
        camera.enable();

        // Spring-back animation: pull node back toward original position
        const origPos = originalPositionsRef.current.get(releasedNode);
        if (origPos && gravityRef.current > 0) {
          // Cancel any existing spring animation
          if (springAnimRef.current !== null) {
            cancelAnimationFrame(springAnimRef.current);
          }

          const animate = () => {
            const graph = sigma.getGraph();
            if (!graph.hasNode(releasedNode)) return;

            const curX = graph.getNodeAttribute(releasedNode, 'x') as number;
            const curY = graph.getNodeAttribute(releasedNode, 'y') as number;
            const dx = origPos.x - curX;
            const dy = origPos.y - curY;
            const dist = Math.sqrt(dx * dx + dy * dy);

            if (dist < 1) {
              // Close enough, snap to exact position
              graph.setNodeAttribute(releasedNode, 'x', origPos.x);
              graph.setNodeAttribute(releasedNode, 'y', origPos.y);
              springAnimRef.current = null;
              return;
            }

            const pull = gravityRef.current * 0.1;
            graph.setNodeAttribute(releasedNode, 'x', curX + dx * pull);
            graph.setNodeAttribute(releasedNode, 'y', curY + dy * pull);
            sigma.refresh();

            springAnimRef.current = requestAnimationFrame(animate);
          };

          springAnimRef.current = requestAnimationFrame(animate);
        }
      }
    };

    // Also handle mouse leaving the container while dragging
    const handleMouseLeave = () => {
      if (draggedNodeRef.current) {
        const releasedNode = draggedNodeRef.current;
        draggedNodeRef.current = null;
        const camera = sigma.getCamera();
        camera.enable();

        // Spring-back on mouse leave too
        const origPos = originalPositionsRef.current.get(releasedNode);
        if (origPos && gravityRef.current > 0) {
          if (springAnimRef.current !== null) {
            cancelAnimationFrame(springAnimRef.current);
          }

          const animate = () => {
            const graph = sigma.getGraph();
            if (!graph.hasNode(releasedNode)) return;

            const curX = graph.getNodeAttribute(releasedNode, 'x') as number;
            const curY = graph.getNodeAttribute(releasedNode, 'y') as number;
            const dx = origPos.x - curX;
            const dy = origPos.y - curY;
            const dist = Math.sqrt(dx * dx + dy * dy);

            if (dist < 1) {
              graph.setNodeAttribute(releasedNode, 'x', origPos.x);
              graph.setNodeAttribute(releasedNode, 'y', origPos.y);
              springAnimRef.current = null;
              return;
            }

            const pull = gravityRef.current * 0.1;
            graph.setNodeAttribute(releasedNode, 'x', curX + dx * pull);
            graph.setNodeAttribute(releasedNode, 'y', curY + dy * pull);
            sigma.refresh();

            springAnimRef.current = requestAnimationFrame(animate);
          };

          springAnimRef.current = requestAnimationFrame(animate);
        }
      }
    };

    container.addEventListener('mousemove', handleMouseMove);
    container.addEventListener('mouseup', handleMouseUp);
    container.addEventListener('mouseleave', handleMouseLeave);

    return () => {
      container.removeEventListener('mousemove', handleMouseMove);
      container.removeEventListener('mouseup', handleMouseUp);
      container.removeEventListener('mouseleave', handleMouseLeave);
      if (springAnimRef.current !== null) {
        cancelAnimationFrame(springAnimRef.current);
      }
    };
  }, [sigma]);

  // Highlight selected node
  useEffect(() => {
    if (selectedNodeId === null) return;
    const graph = sigma.getGraph();
    const nodeKey = String(selectedNodeId);
    if (!graph.hasNode(nodeKey)) return;

    const nodeAttrs = graph.getNodeAttributes(nodeKey);
    sigma.getCamera().animate(
      { x: nodeAttrs.x as number, y: nodeAttrs.y as number, ratio: 0.3 },
      { duration: 300 },
    );
  }, [selectedNodeId, sigma]);

  // Heat map pulse effect: smooth sinusoidal glow using requestAnimationFrame
  useEffect(() => {
    if (!heatMapOn) return;

    let animId: number;
    const startTime = performance.now();

    const pulse = () => {
      const graph = sigma.getGraph();
      const elapsed = performance.now() - startTime;
      // Smooth sine wave: 2.5 second period, oscillates 0→1→0
      const t = (Math.sin((elapsed / 2500) * Math.PI * 2 - Math.PI / 2) + 1) / 2;
      // Subtle size variation: 1.0x to 1.08x (small enough to never cross label threshold)
      const sizeMultiplier = 1.0 + t * 0.08;
      // Smooth color pulse: blend between #ff3333 and #ff6655
      const r = Math.round(255);
      const g = Math.round(51 + t * 51); // 51→102
      const b = Math.round(51 + t * 34); // 51→85
      const pulseColor = '#' + [r, g, b].map(c => c.toString(16).padStart(2, '0')).join('');

      graph.forEachNode((nodeKey, attrs) => {
        if (attrs.isHotNode) {
          const origSize = attrs.originalSize as number;
          graph.setNodeAttribute(nodeKey, 'size', origSize * sizeMultiplier);
          graph.setNodeAttribute(nodeKey, 'color', pulseColor);
        }
      });
      sigma.refresh();
      animId = requestAnimationFrame(pulse);
    };

    animId = requestAnimationFrame(pulse);

    return () => {
      cancelAnimationFrame(animId);
      // Restore original sizes and colors on cleanup
      const graph = sigma.getGraph();
      graph.forEachNode((nodeKey, attrs) => {
        if (attrs.isHotNode) {
          graph.setNodeAttribute(nodeKey, 'size', attrs.originalSize as number);
          graph.setNodeAttribute(nodeKey, 'color', attrs.originalColor as string);
        }
      });
      sigma.refresh();
    };
  }, [heatMapOn, sigma]);

  // Run intro animation when animationMode changes
  useEffect(() => {
    if (!animationMode) {
      // Cancel any running animation
      if (animControllerRef.current) {
        animControllerRef.current.cancel();
        animControllerRef.current = null;
      }
      return;
    }

    const graph = sigma.getGraph();
    if (graph.order === 0) return;

    // Cancel previous animation if any
    if (animControllerRef.current) {
      animControllerRef.current.cancel();
      animControllerRef.current = null;
    }

    // Disable camera interaction during animation
    const camera = sigma.getCamera();
    camera.disable();

    let controller: AnimationController;

    if (animationMode === 'flythrough') {
      controller = runFlythrough(sigma, graph, 15000, onAnimationProgress);
    } else if (animationMode === 'reveal') {
      controller = runReveal(sigma, graph, 15000, onAnimationProgress);
    } else {
      // rotation: build event clusters from nodes data
      const eventClusters = new Map<string, Set<string>>();
      for (const node of nodesRef.current) {
        if (node.event_ids) {
          for (const eid of node.event_ids) {
            if (!eventClusters.has(eid)) {
              eventClusters.set(eid, new Set());
            }
            eventClusters.get(eid)!.add(String(node.id));
          }
        }
      }
      controller = runRotation(sigma, graph, eventClusters, 15000, onAnimationProgress);
    }

    controller.onDone(() => {
      camera.enable();
      animControllerRef.current = null;
      onAnimationDone();
    });

    animControllerRef.current = controller;

    return () => {
      if (animControllerRef.current) {
        animControllerRef.current.cancel();
        animControllerRef.current = null;
      }
      camera.enable();
    };
  }, [animationMode, sigma, onAnimationDone, onAnimationProgress]);

  return null;
}

export default function GraphCanvas(props: GraphCanvasProps) {
  const { nodes, animationMode, animationProgress } = props;

  if (nodes.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center bg-bg">
        <div className="text-center">
          <div className="text-text-muted text-sm mb-2">No graph data available</div>
          <div className="text-text-muted/50 text-xs">Select an event or adjust filters</div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 relative bg-bg">
      <SigmaContainer
        style={{ width: '100%', height: '100%', background: 'transparent' }}
        settings={{
          labelRenderedSizeThreshold: 8,
          labelColor: { color: '#737373' },
          defaultEdgeColor: '#2a2a2a',
          renderEdgeLabels: false,
          defaultNodeType: 'circle',
          labelFont: 'Inter, system-ui, sans-serif',
          labelSize: 11,
          labelWeight: '500',
          stagePadding: 30,
          enableEdgeEvents: false,
          zIndex: true,
        }}
      >
        <GraphLoader {...props} />
      </SigmaContainer>
      {animationMode && (
        <div
          className="absolute top-0 left-0 right-0 h-0.5 bg-border"
          style={{ pointerEvents: 'none' }}
        >
          <div
            className="h-full bg-white/40 transition-[width] duration-100"
            style={{ width: `${animationProgress * 100}%` }}
          />
        </div>
      )}
    </div>
  );
}
