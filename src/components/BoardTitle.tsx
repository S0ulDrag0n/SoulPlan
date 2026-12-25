'use client';

import { useState, useRef, useEffect } from 'react';
import type { BoardState } from '@/lib/types';
import { Icon } from './Icon';

interface BoardTitleProps {
  boardState: BoardState;
  isOwner: boolean;
  onRename: (name: string) => Promise<void>;
}

export default function BoardTitle({ boardState, isOwner, onRename }: BoardTitleProps) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(boardState.board.name);
  const inputRef = useRef<HTMLInputElement>(null);

  // Sync local name when board state changes externally (e.g., realtime reload)
  useEffect(() => {
    if (!editing) setName(boardState.board.name);
  }, [boardState.board.name, editing]);

  useEffect(() => {
    if (editing) inputRef.current?.select();
  }, [editing]);

  // Compute stats from board state
  const releases = boardState.releases;
  const sprints = releases.reduce((sum, r) => sum + r.sprints.length, 0);
  const tasks = releases.reduce(
    (sum, r) => sum + r.sprints.reduce((s, sp) => s + sp.tasks.length, 0),
    0
  );
  const totalPoints = releases.reduce(
    (sum, r) => sum + r.sprints.reduce(
      (s, sp) => s + sp.tasks.reduce((t, task) => t + (task.estimate || 0), 0),
      0
    ),
    0
  );

  const stats = [
    releases.length !== 0 && `${releases.length} release${releases.length !== 1 ? 's' : ''}`,
    sprints !== 0 && `${sprints} sprint${sprints !== 1 ? 's' : ''}`,
    tasks !== 0 && `${tasks} task${tasks !== 1 ? 's' : ''}`,
    totalPoints !== 0 && `${totalPoints} pts`,
  ].filter(Boolean).join(' · ');

  async function handleSave() {
    const trimmed = name.trim();
    if (!trimmed || trimmed === boardState.board.name) {
      setName(boardState.board.name);
      setEditing(false);
      return;
    }
    try {
      await onRename(trimmed);
      setName(trimmed);
    } catch {
      setName(boardState.board.name);
    }
    setEditing(false);
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleSave();
    } else if (e.key === 'Escape') {
      setName(boardState.board.name);
      setEditing(false);
    }
  }

  if (editing) {
    return (
      <div className="flex flex-col gap-0">
        <input
          ref={inputRef}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={handleSave}
          onKeyDown={handleKeyDown}
          className="text-base font-semibold text-gray-800 dark:text-gray-100 bg-transparent border-b-2 border-blue-400 outline-none max-w-xs"
        />
        {stats && <span className="hidden sm:inline text-[11px] text-gray-400 dark:text-gray-500">{stats}</span>}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-0">
      <div className="flex items-center gap-1.5">
        <h1 className="text-base font-semibold text-gray-800 dark:text-gray-100 leading-tight truncate max-w-[34vw] sm:max-w-[200px] lg:max-w-xs">
          {boardState.board.name}
        </h1>
        {isOwner && (
          <button
            onClick={() => setEditing(true)}
            className="text-gray-400 hover:text-blue-500 dark:text-gray-500 dark:hover:text-blue-400 transition-colors shrink-0"
            title="Rename board"
          >
            <Icon name="edit" className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
      {stats && <span className="hidden sm:inline text-[11px] text-gray-400 dark:text-gray-500 leading-tight">{stats}</span>}
    </div>
  );
}