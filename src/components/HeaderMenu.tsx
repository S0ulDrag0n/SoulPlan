'use client';

import { useState, useEffect } from 'react';
import { Icon, type IconName } from './Icon';

interface HeaderMenuProps {
  jiraConfigured: boolean;
  isOwner: boolean;
  hasProject: boolean;
  onShare: () => void;
  onActivity: () => void;
  onJiraSync: () => void;
  onJiraConfig: () => void;
}

/**
 * The ⋯ overflow menu — project tooling only. Board work actions live on
 * the left of the header; account settings are explicit controls on the
 * right. Rarely-used project administration lives here.
 */
export default function HeaderMenu({
  jiraConfigured, isOwner, hasProject,
  onShare, onActivity, onJiraSync, onJiraConfig,
}: HeaderMenuProps) {
  const [open, setOpen] = useState(false);

  // ESC closes the menu while it's open
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const items: { key: string; icon: IconName; label: string; onClick: () => void; disabled?: boolean; disabledTitle?: string }[] = [];
  if (hasProject && isOwner) {
    items.push({ key: 'share', icon: 'share', label: 'Share project', onClick: onShare });
  }
  if (hasProject) {
    items.push({ key: 'activity', icon: 'bell', label: 'Activity log', onClick: onActivity });
    items.push({
      key: 'jira-sync', icon: 'sync', label: jiraConfigured ? 'Jira sync' : 'Jira sync (not configured)',
      onClick: onJiraSync, disabled: !jiraConfigured, disabledTitle: 'Configure Jira first',
    });
    if (isOwner) {
      items.push({ key: 'jira-config', icon: 'settings', label: 'Configure Jira', onClick: onJiraConfig });
    }
  }
  if (items.length === 0) return null;

  return (
    <div className="relative shrink-0">
      <button
        onClick={() => setOpen(!open)}
        className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 hover:text-gray-700 dark:hover:text-gray-200 transition-colors"
        title="More options"
      >
        <Icon name="ellipsisV" className="w-4 h-4" />
      </button>
      {open ? (
        <>
          {/* Click-outside + ESC both dismiss (transient overlay) */}
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} onKeyDown={() => setOpen(false)} />
          <div className="absolute right-0 top-10 z-50 w-60 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl shadow-xl py-1.5">
            {items.map((item) => (
              <button
                key={item.key}
                onClick={() => { if (!item.disabled) { setOpen(false); item.onClick(); } }}
                disabled={item.disabled}
                title={item.disabled ? item.disabledTitle : undefined}
                className="w-full px-3.5 py-2 flex items-center gap-2.5 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors text-left disabled:opacity-40 disabled:pointer-events-none"
              >
                <Icon name={item.icon} className="w-4 h-4 text-gray-400 dark:text-gray-500 shrink-0" />
                {item.label}
              </button>
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}
