'use client';

import { createContext, useContext, useState, useRef, useCallback, useEffect, type ReactNode } from 'react';
import type { Dependency } from '@/lib/types';

// ─── Context ──────────────────────────────────────────────

interface ConnectionMode {
  sourceTaskId: string;
  /** The connector button element (🔗) — temp line starts from here */
  sourceHandleEl: HTMLElement;
}

/** Why the currently-hovered card can't be linked to. */
export type InvalidHoverReason = 'self' | 'duplicate' | null;

interface DependencyConnectorState {
  connectionMode: ConnectionMode | null;
  hoveredTaskId: string | null;
  invalidHover: InvalidHoverReason;
}

interface DependencyConnectorContextValue extends DependencyConnectorState {
  startConnection: (taskId: string, handleEl: HTMLElement) => void;
  cancelConnection: () => void;
  setHoveredTaskId: (id: string | null) => void;
  containerRef: React.RefObject<HTMLElement | null>;
  /** Resolve a task id to its human-readable title (for tooltips). */
  taskTitle: (taskId: string) => string;
}

const DependencyConnectorContext = createContext<DependencyConnectorContextValue | null>(null);

export function useDependencyConnector() {
  const ctx = useContext(DependencyConnectorContext);
  if (!ctx) throw new Error('useDependencyConnector must be used within DependencyConnectorProvider');
  return ctx;
}

// ─── Provider ─────────────────────────────────────────────

interface ProviderProps {
  children: ReactNode;
  dependencies: Dependency[];
  onCreateDependency: (fromTaskId: string, toTaskId: string) => Promise<void>;
  containerRef: React.RefObject<HTMLElement | null>;
  /**
   * Task id → title map, used to resolve human-readable names for the
   * dependency badge tooltips. Built by the page from boardState.
   */
  taskTitles?: Map<string, string>;
}

export function DependencyConnectorProvider({
  children,
  dependencies: dependenciesProp,
  onCreateDependency,
  containerRef,
  taskTitles,
}: ProviderProps) {
  const [connectionMode, setConnectionMode] = useState<ConnectionMode | null>(null);
  const [hoveredTaskId, setHoveredTaskId] = useState<string | null>(null);
  const [invalidHover, setInvalidHover] = useState<InvalidHoverReason>(null);
  const [cursorPos, setCursorPos] = useState<{ x: number; y: number } | null>(null);

  // ── Refs to avoid stale closures in event listeners ──
  const connectionModeRef = useRef<ConnectionMode | null>(null);
  const dependenciesRef = useRef(dependenciesProp);
  const onCreateDependencyRef = useRef(onCreateDependency);

  connectionModeRef.current = connectionMode;
  dependenciesRef.current = dependenciesProp;
  onCreateDependencyRef.current = onCreateDependency;

  const startConnection = useCallback((taskId: string, handleEl: HTMLElement) => {
    setConnectionMode({ sourceTaskId: taskId, sourceHandleEl: handleEl });
    setHoveredTaskId(null);
    setInvalidHover(null);
    setCursorPos(null);
  }, []);

  const cancelConnection = useCallback(() => {
    setConnectionMode(null);
    setHoveredTaskId(null);
    setInvalidHover(null);
    setCursorPos(null);
  }, []);

  // ── Register window-level listeners ONCE ──
  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const cm = connectionModeRef.current;
      if (!cm) return;

      setCursorPos({ x: e.clientX, y: e.clientY });

      const elUnder = document.elementFromPoint(e.clientX, e.clientY);
      if (elUnder) {
        const taskCard = (elUnder as HTMLElement).closest('[data-task-id]');
        const taskId = taskCard ? (taskCard as HTMLElement).getAttribute('data-task-id') : null;

        if (taskId && taskId === cm.sourceTaskId) {
          setHoveredTaskId(taskId);
          setInvalidHover('self');
          return;
        }
        if (
          taskId &&
          dependenciesRef.current.some(
            (d) => (d.fromTaskId === cm.sourceTaskId && d.toTaskId === taskId) ||
                   (d.toTaskId === cm.sourceTaskId && d.fromTaskId === taskId)
          )
        ) {
          // Already linked in either direction — red feedback instead of
          // pretending it's not a card
          setHoveredTaskId(taskId);
          setInvalidHover('duplicate');
          return;
        }

        setHoveredTaskId(taskId);
        setInvalidHover(null);
      } else {
        setHoveredTaskId(null);
        setInvalidHover(null);
      }
    };

    const handlePointerUp = (e: PointerEvent) => {
      const cm = connectionModeRef.current;
      if (!cm) return;

      const elUnder = document.elementFromPoint(e.clientX, e.clientY);
      const taskCard = elUnder ? (elUnder as HTMLElement).closest('[data-task-id]') : null;
      const targetTaskId = taskCard
        ? (taskCard as HTMLElement).getAttribute('data-task-id')
        : null;

      if (
        targetTaskId &&
        targetTaskId !== cm.sourceTaskId &&
        !dependenciesRef.current.some(
          (d) => (d.fromTaskId === cm.sourceTaskId && d.toTaskId === targetTaskId) ||
                 (d.toTaskId === cm.sourceTaskId && d.fromTaskId === targetTaskId)
        )
      ) {
        setConnectionMode(null);
        setHoveredTaskId(null);
        setInvalidHover(null);
        setCursorPos(null);

        onCreateDependencyRef.current(cm.sourceTaskId, targetTaskId).catch(() => {});
        return;
      }

      setConnectionMode(null);
      setHoveredTaskId(null);
      setInvalidHover(null);
      setCursorPos(null);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && connectionModeRef.current) {
        setConnectionMode(null);
        setHoveredTaskId(null);
        setInvalidHover(null);
        setCursorPos(null);
      }
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  // Crosshair cursor while linking — the board's grab cursor otherwise fights the gesture
  useEffect(() => {
    if (!connectionMode) return;
    document.body.style.cursor = 'crosshair';
    return () => { document.body.style.cursor = ''; };
  }, [connectionMode]);

  // Compute temp line endpoints:
  // Start: center of the 🔗 connector button
  // End: hovered target card or raw cursor. Edge + curve side follow the
  // drag direction relative to the source CARD's center (the handle hangs
  // off the card's bottom-right, so the handle alone would misjudge):
  //   • same column or slightly right → left waterfall lane
  //   • clearly right → target's left edge, direct S
  //   • clearly left → target's right edge, direct S
  const tempLine: {
    x1: number; y1: number; x2: number; y2: number;
    c1x: number; c2x: number; toTarget: boolean;
  } | null = connectionMode
    ? (() => {
        const handleRect = connectionMode.sourceHandleEl.getBoundingClientRect();
        const x1 = handleRect.left + handleRect.width / 2;
        const y1 = handleRect.top + handleRect.height / 2;
        const sourceCard = connectionMode.sourceHandleEl.closest('[data-task-id]') as HTMLElement | null;
        const sourceCx = sourceCard
          ? sourceCard.getBoundingClientRect().left + sourceCard.getBoundingClientRect().width / 2
          : x1;

        if (hoveredTaskId && containerRef.current) {
          const targetEl = containerRef.current.querySelector(
            `[data-task-id="${hoveredTaskId}"]`
          );
          if (targetEl) {
            const targetRect = targetEl.getBoundingClientRect();
            const dx = targetRect.left + targetRect.width / 2 - sourceCx;
            if (dx < -60) {
              // Target clearly to the left: enter its right edge
              const x2 = targetRect.right;
              const y2 = targetRect.top + targetRect.height / 2;
              return { x1, y1, x2, y2, c1x: x1 - 60, c2x: x2 + 60, toTarget: true };
            }
            // Same column (waterfall lane) or to the right: enter the left edge
            const x2 = targetRect.left;
            const y2 = targetRect.top + targetRect.height / 2;
            if (Math.abs(dx) <= 60) {
              const lane = Math.min(x1, x2) - 40;
              return { x1, y1, x2, y2, c1x: lane, c2x: lane, toTarget: true };
            }
            return { x1, y1, x2, y2, c1x: x1 + 60, c2x: x2 - 60, toTarget: true };
          }
        }
        if (cursorPos) {
          const comesFromRight = cursorPos.x <= x1 - 60;
          const lane = comesFromRight ? Math.max(x1, cursorPos.x) + 40 : Math.min(x1, cursorPos.x) - 40;
          return { x1, y1, x2: cursorPos.x, y2: cursorPos.y, c1x: lane, c2x: lane, toTarget: false };
        }
        return null;
      })()
    : null;

  // Temp line color: red over an invalid target, green locked onto a valid one, blue otherwise
  const lineColor = invalidHover ? '#ef4444' : hoveredTaskId ? '#10b981' : '#3b82f6';

  const titleLookup = taskTitles;
  const taskTitle = useCallback(
    (taskId: string) => titleLookup?.get(taskId) ?? '',
    [titleLookup]
  );

  return (
    <DependencyConnectorContext.Provider
      value={{
        connectionMode,
        hoveredTaskId,
        invalidHover,
        startConnection,
        cancelConnection,
        setHoveredTaskId,
        containerRef,
        taskTitle,
      }}
    >
      {children}

      {/* Keyframes for the flowing temp line — injected once while connecting */}
      {connectionMode ? (
        <style>{`@keyframes conn-dash-flow { to { stroke-dashoffset: -24; } }`}</style>
      ) : null}

      {/* Temporary connection line overlay */}
      {connectionMode ? (
        tempLine ? (
          <svg
            className="fixed inset-0 pointer-events-none"
            style={{ zIndex: 9999, width: '100vw', height: '100vh' }}
          >
            <defs>
              <marker id="conn-arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                <path d="M 0 0 L 8 4 L 0 8 z" fill={lineColor} opacity="0.9" />
              </marker>
            </defs>
            <path
              d={`M ${tempLine.x1} ${tempLine.y1} C ${tempLine.c1x} ${tempLine.y1}, ${tempLine.c2x} ${tempLine.y2}, ${tempLine.x2} ${tempLine.y2}`}
              fill="none"
              stroke={lineColor}
              strokeWidth="2.5"
              strokeDasharray="8 4"
              strokeLinecap="round"
              opacity="0.9"
              markerEnd="url(#conn-arrow)"
              style={{
                animation: 'conn-dash-flow 0.6s linear infinite',
                filter: `drop-shadow(0 0 4px ${lineColor}66)`,
              }}
            />
            {/* Source dot on connector button, with a soft pulse ring */}
            <circle cx={tempLine.x1} cy={tempLine.y1} r="5" fill="#3b82f6" />
            <circle cx={tempLine.x1} cy={tempLine.y1} r="9" fill="none" stroke="#3b82f6" strokeWidth="1.5" opacity="0.5" style={{ animation: 'conn-dash-flow 1.2s linear infinite' }} />
            {/* Target indicator on hovered card left edge: green = linkable, red = not */}
            {hoveredTaskId ? (
              <circle
                cx={tempLine.x2}
                cy={tempLine.y2}
                r={invalidHover ? 6 : 5}
                fill={invalidHover ? '#ef4444' : '#10b981'}
                opacity="0.95"
              />
            ) : null}
          </svg>
        ) : null
      ) : null}

      {/* Connection mode banner */}
      {connectionMode ? (
        <div
          className={`fixed top-4 left-1/2 -translate-x-1/2 z-[9999] text-white text-sm px-4 py-2 rounded-full shadow-lg flex items-center gap-2 pointer-events-none transition-colors ${
            invalidHover ? 'bg-red-600' : 'bg-blue-600'
          }`}
        >
          <span className={`inline-block w-2 h-2 rounded-full animate-pulse ${invalidHover ? 'bg-red-300' : 'bg-green-400'}`} />
          <span>
            {invalidHover === 'self'
              ? "A task can't depend on itself — pick another task"
              : invalidHover === 'duplicate'
              ? 'Already linked — pick another task'
              : 'Drag to a task to create dependency • Press Esc to cancel'}
          </span>
        </div>
      ) : null}
    </DependencyConnectorContext.Provider>
  );
}
