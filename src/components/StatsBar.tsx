'use client';

import { useState, useRef, useEffect } from 'react';
import type { AnimationMode } from '@/components/GraphCanvas';

interface Event {
  id: string;
  title: string;
  volume_24hr: number | null;
  source: string | null;
  category: string | null;
  active: boolean | null;
}

interface StatsBarProps {
  nodeCount: number;
  edgeCount: number;
  events: Event[];
  panagoraEvents: Event[];
  selectedEventId: string | null;
  onSelectEvent: (eventId: string | null) => void;
  heatMapOn: boolean;
  onHeatMapToggle: () => void;
  animationMode: AnimationMode;
  onAnimationStart: (mode: NonNullable<AnimationMode>) => void;
  onAnimationSkip: () => void;
}

const ANIMATION_OPTIONS: { value: NonNullable<AnimationMode>; label: string }[] = [
  { value: 'flythrough', label: 'Flythrough' },
  { value: 'reveal', label: 'Reveal' },
  { value: 'rotation', label: 'Rotation' },
];

export default function StatsBar({
  nodeCount,
  edgeCount,
  events,
  panagoraEvents,
  selectedEventId,
  onSelectEvent,
  heatMapOn,
  onHeatMapToggle,
  animationMode,
  onAnimationStart,
  onAnimationSkip,
}: StatsBarProps) {
  const hasPanagora = panagoraEvents.length > 0;
  const selectedEvent = events.find((e) => e.id === selectedEventId);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Close dropdown on outside click
  useEffect(() => {
    if (!dropdownOpen) return;
    function handleClick(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [dropdownOpen]);

  return (
    <header className="h-14 bg-panel border-b border-border flex items-center px-4 gap-4 shrink-0">
      {/* Left: Logo */}
      <div className="flex items-center shrink-0">
        <img
          src="/anomaly-logo.svg"
          alt="Anomaly"
          className="h-10 w-auto opacity-90"
          draggable={false}
        />
      </div>

      {/* Center: Event selector */}
      <div className="flex-1 flex items-center justify-center">
        <select
          value={selectedEventId ?? ''}
          onChange={(e) => onSelectEvent(e.target.value || null)}
          className="bg-bg border border-border rounded-lg px-3 py-1.5 text-xs text-text max-w-md truncate focus:outline-none focus:border-accent transition-colors cursor-pointer"
        >
          <option value="">All Events</option>
          {hasPanagora && (
            <option value="panagora_portfolio">Panagora</option>
          )}
          {events.map((event) => (
            <option key={event.id} value={event.id}>
              {event.title}
            </option>
          ))}
        </select>
        {selectedEvent && (
          <div className="ml-3 flex items-center gap-2">
            {selectedEvent.source && (
              <span className="text-[10px] text-text-muted uppercase tracking-wider px-1.5 py-0.5 bg-bg rounded border border-border">
                {selectedEvent.source}
              </span>
            )}
            {selectedEvent.active !== null && (
              <span className={`w-1.5 h-1.5 rounded-full ${selectedEvent.active ? 'bg-white' : 'bg-neutral-600'}`} />
            )}
          </div>
        )}
      </div>

      {/* Right: Controls + Stats */}
      <div className="flex items-center gap-4 shrink-0">
        {/* Intro animation dropdown */}
        <div className="relative" ref={dropdownRef}>
          {animationMode ? (
            <button
              onClick={onAnimationSkip}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-all duration-150 border border-border bg-bg text-text"
            >
              <span className="w-1.5 h-1.5 rounded-full shrink-0 bg-white animate-pulse" />
              SKIP
            </button>
          ) : (
            <button
              onClick={() => setDropdownOpen(!dropdownOpen)}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-all duration-150 border border-transparent bg-transparent text-text-muted/40 hover:text-text-muted"
            >
              INTRO
              <svg className="w-3 h-3" viewBox="0 0 12 12" fill="none">
                <path d="M3 5L6 8L9 5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          )}
          {dropdownOpen && !animationMode && (
            <div className="absolute top-full right-0 mt-1 bg-panel border border-border rounded-lg shadow-lg py-1 z-50 min-w-[120px]">
              {ANIMATION_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  onClick={() => {
                    setDropdownOpen(false);
                    onAnimationStart(opt.value);
                  }}
                  className="w-full text-left px-3 py-1.5 text-xs text-text-muted hover:text-text hover:bg-bg transition-colors"
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="w-px h-4 bg-border" />

        <button
          onClick={onHeatMapToggle}
          className={`
            flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium
            transition-all duration-150 border
            ${heatMapOn
              ? 'border-border bg-bg text-text'
              : 'border-transparent bg-transparent text-text-muted/40 hover:text-text-muted'
            }
          `}
        >
          <span
            className="w-1.5 h-1.5 rounded-full shrink-0"
            style={{ backgroundColor: heatMapOn ? '#ff3333' : '#404040' }}
          />
          HEAT
        </button>
        <div className="w-px h-4 bg-border" />
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] text-text-muted uppercase tracking-wider">Nodes</span>
          <span className="font-mono text-xs text-text">{nodeCount.toLocaleString()}</span>
        </div>
        <div className="w-px h-4 bg-border" />
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] text-text-muted uppercase tracking-wider">Edges</span>
          <span className="font-mono text-xs text-text">{edgeCount.toLocaleString()}</span>
        </div>
        <div className="w-px h-4 bg-border" />
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] text-text-muted uppercase tracking-wider">Events</span>
          <span className="font-mono text-xs text-text">{events.length}</span>
        </div>
      </div>
    </header>
  );
}
