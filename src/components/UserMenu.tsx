'use client';

import { useState, useEffect } from 'react';
import type { Session } from '@/lib/types';
import { useAuth } from './AuthProvider';
import { Icon } from './Icon';

/**
 * Account menu — the avatar chip on the right side of the header. Opens a
 * small popover with the current session identity and log out. Account
 * controls belong here, not inside the project switcher.
 */
export default function UserMenu({ session }: { session: Session }) {
  const { logout } = useAuth();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <div className="relative shrink-0">
      <button
        onClick={() => setOpen(!open)}
        className="flex items-center gap-1.5 rounded-lg pl-1 pr-2 py-1 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
        title="Account"
      >
        <span className="w-6 h-6 rounded-full bg-blue-600 text-white text-[10px] font-bold inline-flex items-center justify-center">
          {session.displayName.trim().slice(0, 2).toUpperCase()}
        </span>
        <span className="text-xs text-gray-500 dark:text-gray-400 hidden xl:inline max-w-[10ch] truncate">{session.displayName}</span>
      </button>
      {open ? (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-10 z-50 w-52 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl shadow-xl py-1.5">
            <div className="px-3.5 py-2 border-b border-gray-100 dark:border-gray-700">
              <p className="text-sm font-medium text-gray-800 dark:text-gray-100 truncate">{session.displayName}</p>
              <p className="text-xs text-gray-400 dark:text-gray-500 capitalize">{session.memberType}</p>
            </div>
            <button
              onClick={async () => { setOpen(false); await logout(); }}
              className="w-full px-3.5 py-2 flex items-center gap-2.5 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700 hover:text-red-500 dark:hover:text-red-400 transition-colors text-left"
            >
              <Icon name="close" className="w-4 h-4 text-gray-400 dark:text-gray-500 shrink-0" />
              Log out
            </button>
          </div>
        </>
      ) : null}
    </div>
  );
}
