'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import type { AnimationMode } from '@/components/GraphCanvas';
import dynamic from 'next/dynamic';
import type { KGNode, KGEdge } from '@/lib/types';
import { NODE_COLORS } from '@/lib/theme';
import StatsBar from '@/components/StatsBar';
import Sidebar from '@/components/Sidebar';
import NodeDetail from '@/components/NodeDetail';

// Dynamic import for GraphCanvas since Sigma.js is client-only
const GraphCanvas = dynamic(() => import('@/components/GraphCanvas'), {
  ssr: false,
  loading: () => (
    <div className="flex-1 flex items-center justify-center bg-bg">
      <div className="text-text-muted text-sm">Loading graph engine...</div>
    </div>
  ),
});

interface Event {
  id: string;
  title: string;
  volume_24hr: number | null;
  source: string | null;
  category: string | null;
  active: boolean | null;
}

export default function Dashboard() {
  const [nodes, setNodes] = useState<KGNode[]>([]);
  const [edges, setEdges] = useState<KGEdge[]>([]);
  const [events, setEvents] = useState<Event[]>([]);
  const [panagoraEvents, setPanagoraEvents] = useState<Event[]>([]);
  const [selectedNodeId, setSelectedNodeId] = useState<number | null>(null);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTypes, setActiveTypes] = useState<Set<string>>(
    new Set(Object.keys(NODE_COLORS))
  );
  const [causalFilter, setCausalFilter] = useState<'all' | 'upstream' | 'downstream'>('all');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [nodeSizeScale, setNodeSizeScale] = useState(0.5);
  const [gravity, setGravity] = useState(0.05);
  const [dispersion, setDispersion] = useState(1.0);
  const [hoverDepth, setHoverDepth] = useState<1 | 2 | 3>(1);
  const [heatMapOn, setHeatMapOn] = useState(false);
  const [animationMode, setAnimationMode] = useState<AnimationMode>(null);
  const [animationProgress, setAnimationProgress] = useState(0);

  const handleAnimationDone = useCallback(() => {
    setAnimationMode(null);
    setAnimationProgress(0);
  }, []);

  const handleAnimationProgress = useCallback((progress: number) => {
    setAnimationProgress(progress);
  }, []);

  const handleAnimationSkip = useCallback(() => {
    setAnimationMode(null);
    setAnimationProgress(0);
  }, []);

  // Fetch events on mount
  useEffect(() => {
    fetch('/api/events')
      .then((res) => res.json())
      .then((data) => {
        if (data.events) setEvents(data.events);
        if (data.panagora) setPanagoraEvents(data.panagora);
      })
      .catch(console.error);
  }, []);

  // Fetch graph data when event selection changes
  useEffect(() => {
    setLoading(true);
    const url = selectedEventId
      ? `/api/graph?event_id=${encodeURIComponent(selectedEventId)}`
      : '/api/graph';

    fetch(url)
      .then((res) => res.json())
      .then((data) => {
        setNodes(data.nodes ?? []);
        setEdges(data.edges ?? []);
        setLoading(false);
      })
      .catch(() => {
        setLoading(false);
      });
  }, [selectedEventId]);

  const handleSelectNode = useCallback((nodeId: number | null) => {
    setSelectedNodeId(nodeId);
  }, []);

  const handleToggleType = useCallback((type: string) => {
    setActiveTypes((prev) => {
      const next = new Set(prev);
      if (next.has(type)) {
        next.delete(type);
      } else {
        next.add(type);
      }
      return next;
    });
  }, []);

  // Compute filtered counts
  const filteredNodes = useMemo(() => {
    return nodes.filter((n) => {
      if (!activeTypes.has(n.type)) return false;
      if (searchQuery && !n.label.toLowerCase().includes(searchQuery.toLowerCase())) return false;
      return true;
    });
  }, [nodes, activeTypes, searchQuery]);

  const filteredNodeIds = useMemo(() => new Set(filteredNodes.map((n) => n.id)), [filteredNodes]);

  const filteredEdges = useMemo(() => {
    return edges.filter((e) => filteredNodeIds.has(e.source_id) && filteredNodeIds.has(e.target_id));
  }, [edges, filteredNodeIds]);

  return (
    <div className="h-screen flex flex-col overflow-hidden">
      <StatsBar
        nodeCount={filteredNodes.length}
        edgeCount={filteredEdges.length}
        events={events}
        panagoraEvents={panagoraEvents}
        selectedEventId={selectedEventId}
        onSelectEvent={setSelectedEventId}
        heatMapOn={heatMapOn}
        onHeatMapToggle={() => setHeatMapOn(!heatMapOn)}
        animationMode={animationMode}
        onAnimationStart={setAnimationMode}
        onAnimationSkip={handleAnimationSkip}
      />

      <div className="flex-1 flex overflow-hidden relative">
        <Sidebar
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          activeTypes={activeTypes}
          onToggleType={handleToggleType}
          nodeCount={filteredNodes.length}
          edgeCount={filteredEdges.length}
          isOpen={sidebarOpen}
          onToggle={() => setSidebarOpen(!sidebarOpen)}
          causalFilter={causalFilter}
          onCausalFilterChange={setCausalFilter}
          nodeSizeScale={nodeSizeScale}
          onNodeSizeScaleChange={setNodeSizeScale}
          gravity={gravity}
          onGravityChange={setGravity}
          dispersion={dispersion}
          onDispersionChange={setDispersion}
          hoverDepth={hoverDepth}
          onHoverDepthChange={setHoverDepth}
        />

        {loading ? (
          <div className="flex-1 flex items-center justify-center bg-bg">
            <div className="flex flex-col items-center gap-3">
              <div className="w-6 h-6 border-2 border-accent border-t-transparent rounded-full animate-spin" />
              <div className="text-text-muted text-xs">Loading intelligence graph...</div>
            </div>
          </div>
        ) : (
          <GraphCanvas
            nodes={filteredNodes}
            edges={filteredEdges}
            onSelectNode={handleSelectNode}
            selectedNodeId={selectedNodeId}
            activeTypes={activeTypes}
            searchQuery={searchQuery}
            selectedEventId={selectedEventId}
            events={events}
            causalFilter={causalFilter}
            nodeSizeScale={nodeSizeScale}
            gravity={gravity}
            dispersion={dispersion}
            hoverDepth={hoverDepth}
            heatMapOn={heatMapOn}
            animationMode={animationMode}
            onAnimationDone={handleAnimationDone}
            onAnimationProgress={handleAnimationProgress}
            animationProgress={animationProgress}
          />
        )}

        <NodeDetail
          nodeId={selectedNodeId}
          onClose={() => setSelectedNodeId(null)}
        />
      </div>
    </div>
  );
}
