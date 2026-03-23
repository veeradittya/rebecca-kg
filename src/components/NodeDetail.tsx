'use client';

import { useEffect, useState } from 'react';
import { NODE_COLORS, NODE_TYPE_LABELS, CAUSAL_COLORS } from '@/lib/theme';
import type { NodeDetailData, KGEdge, KGNode } from '@/lib/types';

interface NodeDetailProps {
  nodeId: number | null;
  onClose: () => void;
}

export default function NodeDetail({ nodeId, onClose }: NodeDetailProps) {
  const [data, setData] = useState<NodeDetailData | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (nodeId === null) {
      setData(null);
      return;
    }

    setLoading(true);
    fetch(`/api/node/${nodeId}`)
      .then((res) => res.json())
      .then((json) => {
        setData(json);
        setLoading(false);
      })
      .catch(() => {
        setLoading(false);
      });
  }, [nodeId]);

  if (nodeId === null) return null;

  // Group edges by relationship
  const groupedEdges: Record<string, { edge: KGEdge; connectedNode: KGNode | null }[]> = {};

  if (data) {
    const nodeMap = new Map<number, KGNode>();
    for (const n of data.connectedNodes) {
      nodeMap.set(n.id, n);
    }

    for (const edge of data.edges) {
      const rel = edge.relationship || 'unknown';
      if (!groupedEdges[rel]) groupedEdges[rel] = [];
      const otherNodeId = edge.source_id === nodeId ? edge.target_id : edge.source_id;
      groupedEdges[rel].push({
        edge,
        connectedNode: nodeMap.get(otherNodeId) || null,
      });
    }
  }

  return (
    <div className="fixed lg:relative right-0 top-0 z-20 w-80 h-full bg-panel border-l border-border overflow-y-auto">
      {/* Header */}
      <div className="p-4 border-b border-border flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          {loading ? (
            <div className="h-5 w-32 bg-border rounded animate-pulse" />
          ) : (
            <>
              <h2 className="text-sm font-semibold text-text truncate">
                {data?.node.label}
              </h2>
              {data?.node.type && (
                <span
                  className="inline-block mt-1.5 px-2 py-0.5 rounded text-[10px] font-medium uppercase tracking-wider"
                  style={{
                    backgroundColor: `${NODE_COLORS[data.node.type]}20`,
                    color: NODE_COLORS[data.node.type],
                    border: `1px solid ${NODE_COLORS[data.node.type]}40`,
                  }}
                >
                  {NODE_TYPE_LABELS[data.node.type] || data.node.type}
                </span>
              )}
            </>
          )}
        </div>
        <button
          onClick={onClose}
          className="text-text-muted hover:text-text transition-colors shrink-0 p-1"
          aria-label="Close"
        >
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M4 4l8 8M12 4l-8 8" />
          </svg>
        </button>
      </div>

      {loading ? (
        <div className="p-4 space-y-3">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="h-3 bg-border rounded animate-pulse" style={{ width: `${70 + i * 8}%` }} />
          ))}
        </div>
      ) : data ? (
        <>
          {/* Description */}
          {data.node.description && (
            <div className="p-4 border-b border-border">
              <div className="text-xs font-medium text-text-muted uppercase tracking-wider mb-2">
                Description
              </div>
              <p className="text-xs text-text-muted leading-relaxed">
                {data.node.description}
              </p>
            </div>
          )}

          {/* Metrics */}
          <div className="p-4 border-b border-border">
            <div className="text-xs font-medium text-text-muted uppercase tracking-wider mb-3">
              Metrics
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="bg-bg rounded-lg p-2.5">
                <div className="text-[10px] text-text-muted uppercase tracking-wider">Mentions</div>
                <div className="font-mono text-sm text-text mt-0.5">{data.node.mention_count}</div>
              </div>
              <div className="bg-bg rounded-lg p-2.5">
                <div className="text-[10px] text-text-muted uppercase tracking-wider">Connections</div>
                <div className="font-mono text-sm text-text mt-0.5">{data.edges.length}</div>
              </div>
              <div className="bg-bg rounded-lg p-2.5">
                <div className="text-[10px] text-text-muted uppercase tracking-wider">Events</div>
                <div className="font-mono text-sm text-text mt-0.5">{data.node.event_ids?.length || 0}</div>
              </div>
              <div className="bg-bg rounded-lg p-2.5">
                <div className="text-[10px] text-text-muted uppercase tracking-wider">Entities</div>
                <div className="font-mono text-sm text-text mt-0.5">{data.connectedNodes.length}</div>
              </div>
            </div>
          </div>

          {/* Connected Entities */}
          <div className="p-4 border-b border-border">
            <div className="text-xs font-medium text-text-muted uppercase tracking-wider mb-3">
              Relationships
            </div>
            <div className="space-y-3">
              {Object.entries(groupedEdges).map(([rel, items]) => (
                <div key={rel}>
                  <div className="text-[10px] text-text-muted uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                    <span className="text-accent">&mdash;</span>
                    {rel}
                    <span className="font-mono text-text-muted/50">({items.length})</span>
                  </div>
                  <div className="space-y-1 ml-3">
                    {items.map(({ edge, connectedNode }) => (
                      <div key={edge.id} className="flex items-center gap-2 text-xs">
                        {connectedNode && (
                          <>
                            <span
                              className="w-1.5 h-1.5 rounded-full shrink-0"
                              style={{ backgroundColor: NODE_COLORS[connectedNode.type] || '#606060' }}
                            />
                            <span className="text-text truncate">{connectedNode.label}</span>
                            {edge.causal_type && (
                              <span
                                className="shrink-0 text-[9px] px-1 py-0.5 rounded uppercase tracking-wider"
                                style={{
                                  color: CAUSAL_COLORS[edge.causal_type] || '#606060',
                                  backgroundColor: `${CAUSAL_COLORS[edge.causal_type] || '#606060'}15`,
                                }}
                              >
                                {edge.causal_type}
                              </span>
                            )}
                            {edge.weight > 1 && (
                              <span className="font-mono text-[10px] text-text-muted/50 shrink-0">
                                w:{edge.weight}
                              </span>
                            )}
                          </>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Evidence */}
          {data.edges.some((e) => e.evidence) && (
            <div className="p-4">
              <div className="text-xs font-medium text-text-muted uppercase tracking-wider mb-3">
                Evidence
              </div>
              <div className="space-y-2">
                {data.edges
                  .filter((e) => e.evidence)
                  .slice(0, 5)
                  .map((edge) => (
                    <div key={edge.id} className="bg-bg rounded-lg p-2.5">
                      <p className="text-[11px] text-text-muted leading-relaxed italic">
                        &ldquo;{edge.evidence}&rdquo;
                      </p>
                      <div className="text-[9px] text-text-muted/50 mt-1 uppercase tracking-wider">
                        {edge.relationship}
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}
