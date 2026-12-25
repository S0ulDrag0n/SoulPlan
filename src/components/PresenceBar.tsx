'use client';

import type { PresenceMember } from '@/hooks/useRealtime';

interface PresenceBarProps {
  presence: PresenceMember[];
  selfMemberId: string | null;
}

const AVATAR_COLORS = [
  'bg-red-500',
  'bg-orange-500',
  'bg-green-500',
  'bg-cyan-500',
  'bg-violet-500',
  'bg-pink-500',
  'bg-yellow-500',
  'bg-teal-500',
];

function colorClassForMember(memberId: string): string {
  let hash = 0;
  for (let i = 0; i < memberId.length; i++) {
    hash = ((hash << 5) - hash) + memberId.charCodeAt(i);
    hash |= 0;
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 0 || !parts[0]) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export default function PresenceBar({ presence, selfMemberId }: PresenceBarProps) {
  if (presence.length === 0) return null;

  // You are already represented by the account menu — presence shows the
  // OTHER collaborators online only, so identity info isn't doubled up.
  const others = presence.filter((m) => m.memberId !== selfMemberId);

  // Solo session: no presence clutter at all.
  if (others.length === 0) return null;

  // Show max 5 avatars, then "+N" indicator
  const visible = others.slice(0, 5);
  const overflow = others.length - visible.length;

  return (
    <div className="flex items-center gap-1.5">
      <div className="flex -space-x-2">
        {visible.map((member) => {
          const colorClass = colorClassForMember(member.memberId);
          return (
            <div
              key={member.memberId}
              className={`w-7 h-7 rounded-full ${colorClass} ring-2 ring-white dark:ring-gray-800 flex items-center justify-center text-[10px] font-bold text-white`}
              title={member.memberName}
            >
              {initials(member.memberName)}
            </div>
          );
        })}
      </div>
      {overflow > 0 && (
        <span className="text-xs text-gray-400 dark:text-gray-500 ml-1">
          +{overflow}
        </span>
      )}
      {/* Online indicator dot */}
      <div className="flex items-center gap-1 ml-1">
        <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
        <span className="text-xs text-gray-400 dark:text-gray-500 whitespace-nowrap">
          {presence.length} online
        </span>
      </div>
    </div>
  );
}