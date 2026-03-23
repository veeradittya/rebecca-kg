'use client';

import { NODE_COLORS, NODE_TYPE_LABELS } from '@/lib/theme';

type CausalFilter = 'all' | 'upstream' | 'downstream';

type HoverDepth = 1 | 2 | 3;

interface SidebarProps {
  searchQuery: string;
  onSearchChange: (query: string) => void;
  activeTypes: Set<string>;
  onToggleType: (type: string) => void;
  nodeCount: number;
  edgeCount: number;
  isOpen: boolean;
  onToggle: () => void;
  causalFilter: CausalFilter;
  onCausalFilterChange: (filter: CausalFilter) => void;
  nodeSizeScale: number;
  onNodeSizeScaleChange: (scale: number) => void;
  gravity: number;
  onGravityChange: (gravity: number) => void;
  dispersion: number;
  onDispersionChange: (dispersion: number) => void;
  hoverDepth: HoverDepth;
  onHoverDepthChange: (depth: HoverDepth) => void;
}

const ALL_TYPES = Object.keys(NODE_COLORS);

export default function Sidebar({
  searchQuery,
  onSearchChange,
  activeTypes,
  onToggleType,
  nodeCount,
  edgeCount,
  isOpen,
  onToggle,
  causalFilter,
  onCausalFilterChange,
  nodeSizeScale,
  onNodeSizeScaleChange,
  gravity,
  onGravityChange,
  dispersion,
  onDispersionChange,
  hoverDepth,
  onHoverDepthChange,
}: SidebarProps) {
  return (
    <>
      {/* Mobile toggle */}
      <button
        onClick={onToggle}
        className="lg:hidden fixed top-16 left-2 z-30 bg-panel border border-border rounded-lg p-2 text-text-muted hover:text-text transition-colors"
        aria-label="Toggle sidebar"
      >
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
          <path d="M2 4h12M2 8h12M2 12h12" />
        </svg>
      </button>

      <aside
        className={`
          ${isOpen ? 'translate-x-0' : '-translate-x-full'}
          lg:translate-x-0 fixed lg:relative z-20
          w-72 h-full bg-panel border-r border-border
          flex flex-col transition-transform duration-200
        `}
      >
        {/* Search */}
        <div className="p-4 border-b border-border">
          <div className="relative">
            <svg
              className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted"
              width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"
            >
              <circle cx="7" cy="7" r="5" />
              <path d="M11 11l3.5 3.5" />
            </svg>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search entities..."
              className="w-full bg-bg border border-border rounded-lg pl-9 pr-3 py-2 text-sm text-text placeholder:text-text-muted/50 focus:outline-none focus:border-accent transition-colors"
            />
          </div>
        </div>

        {/* Entity Type Filters */}
        <div className="p-4 border-b border-border">
          <div className="text-xs font-medium text-text-muted uppercase tracking-wider mb-3">
            Entity Types
          </div>
          <div className="flex flex-wrap gap-1.5">
            {ALL_TYPES.map((type) => {
              const isActive = activeTypes.has(type);
              return (
                <button
                  key={type}
                  onClick={() => onToggleType(type)}
                  className={`
                    flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium
                    transition-all duration-150 border
                    ${isActive
                      ? 'border-border bg-bg text-text'
                      : 'border-transparent bg-transparent text-text-muted/40'
                    }
                  `}
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{
                      backgroundColor: isActive ? '#a0a0a0' : '#262626',
                    }}
                  />
                  {NODE_TYPE_LABELS[type] || type}
                </button>
              );
            })}
          </div>
        </div>

        {/* Causal Flow Filter */}
        <div className="p-4 border-b border-border">
          <div className="text-xs font-medium text-text-muted uppercase tracking-wider mb-3">
            Upstream / Downstream
          </div>
          <div className="flex gap-1.5">
            {(['all', 'upstream', 'downstream'] as const).map((filter) => {
              const isActive = causalFilter === filter;
              const label = filter === 'all' ? 'All' : filter === 'upstream' ? 'Upstream' : 'Downstream';
              return (
                <button
                  key={filter}
                  onClick={() => onCausalFilterChange(filter)}
                  className={`
                    px-2.5 py-1 rounded-lg text-xs font-medium
                    transition-all duration-150 border
                    ${isActive
                      ? 'border-border bg-bg text-text'
                      : 'border-transparent bg-transparent text-text-muted/40 hover:text-text-muted'
                    }
                  `}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Node Size Slider */}
        <div className="p-4 border-b border-border">
          <div className="text-xs font-medium text-text-muted uppercase tracking-wider mb-3 flex items-center justify-between">
            <span>Node Size</span>
            <span className="font-mono text-text text-[10px]">{nodeSizeScale.toFixed(1)}x</span>
          </div>
          <input
            type="range"
            min="0.5"
            max="3.0"
            step="0.1"
            value={nodeSizeScale}
            onChange={(e) => onNodeSizeScaleChange(parseFloat(e.target.value))}
            className="node-size-slider w-full"
          />
          <div className="flex justify-between mt-1.5">
            <span className="text-[9px] text-text-muted/50">0.5x</span>
            <span className="text-[9px] text-text-muted/50">3.0x</span>
          </div>
        </div>

        {/* Gravity Slider */}
        <div className="p-4 border-b border-border">
          <div className="text-xs font-medium text-text-muted uppercase tracking-wider mb-3 flex items-center justify-between">
            <span>Gravity</span>
            <span className="font-mono text-text text-[10px]">{gravity.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min="0"
            max="1"
            step="0.05"
            value={gravity}
            onChange={(e) => onGravityChange(parseFloat(e.target.value))}
            className="node-size-slider w-full"
          />
          <div className="flex justify-between mt-1.5">
            <span className="text-[9px] text-text-muted/50">0 (free)</span>
            <span className="text-[9px] text-text-muted/50">1 (snap)</span>
          </div>
        </div>

        {/* Dispersion Slider */}
        <div className="p-4 border-b border-border">
          <div className="text-xs font-medium text-text-muted uppercase tracking-wider mb-3 flex items-center justify-between">
            <span>Dispersion</span>
            <span className="font-mono text-text text-[10px]">{dispersion.toFixed(1)}x</span>
          </div>
          <input
            type="range"
            min="0.3"
            max="4.0"
            step="0.1"
            value={dispersion}
            onChange={(e) => onDispersionChange(parseFloat(e.target.value))}
            className="node-size-slider w-full"
          />
          <div className="flex justify-between mt-1.5">
            <span className="text-[9px] text-text-muted/50">0.3x (compact)</span>
            <span className="text-[9px] text-text-muted/50">4.0x (spread)</span>
          </div>
        </div>

        {/* Hover Depth */}
        <div className="p-4 border-b border-border">
          <div className="text-xs font-medium text-text-muted uppercase tracking-wider mb-3">
            Hover Depth
          </div>
          <div className="flex gap-1.5">
            {([1, 2, 3] as const).map((depth) => {
              const isActive = hoverDepth === depth;
              const label = depth === 1 ? '1st' : depth === 2 ? '2nd' : '3rd';
              return (
                <button
                  key={depth}
                  onClick={() => onHoverDepthChange(depth)}
                  className={`
                    px-2.5 py-1 rounded-lg text-xs font-medium
                    transition-all duration-150 border
                    ${isActive
                      ? 'border-border bg-bg text-text'
                      : 'border-transparent bg-transparent text-text-muted/40 hover:text-text-muted'
                    }
                  `}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Legend */}
        <div className="p-4 border-b border-border">
          <div className="text-xs font-medium text-text-muted uppercase tracking-wider mb-3">
            Legend
          </div>
          <div className="space-y-1.5">
            {ALL_TYPES.filter((t) => activeTypes.has(t)).map((type) => (
              <div key={type} className="flex items-center gap-2 text-xs">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: NODE_COLORS[type] }}
                />
                <span className="text-text-muted">{NODE_TYPE_LABELS[type] || type}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Stats */}
        <div className="p-4 mt-auto">
          <div className="text-xs font-medium text-text-muted uppercase tracking-wider mb-3">
            Statistics
          </div>
          <div className="space-y-2">
            <div className="flex justify-between items-center">
              <span className="text-xs text-text-muted">Nodes</span>
              <span className="font-mono text-xs text-text">{nodeCount.toLocaleString()}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-xs text-text-muted">Edges</span>
              <span className="font-mono text-xs text-text">{edgeCount.toLocaleString()}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-xs text-text-muted">Types Active</span>
              <span className="font-mono text-xs text-text">{activeTypes.size}/{ALL_TYPES.length}</span>
            </div>
          </div>
        </div>
      </aside>

      {/* Mobile overlay */}
      {isOpen && (
        <div
          className="lg:hidden fixed inset-0 bg-black/50 z-10"
          onClick={onToggle}
        />
      )}
    </>
  );
}
