import { useState } from 'react';
import { BadgeCheck } from 'lucide-react';

interface AvatarProps {
  src?: string;
  name: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  online?: boolean;
  verified?: boolean;
  ring?: boolean;
  onClick?: () => void;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  xs: 'w-7 h-7 text-[11px]',
  sm: 'w-9 h-9 text-xs',
  md: 'w-11 h-11 text-sm',
  lg: 'w-14 h-14 text-base',
  xl: 'w-24 h-24 text-2xl',
};

export function Avatar({ src, name, size = 'md', online, verified, ring, onClick }: AvatarProps) {
  const [failed, setFailed] = useState(false);
  const initials = (name || 'W')
    .split(/\s+/)
    .map(p => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const content = (
    <div className="relative inline-flex shrink-0">
      <div
        className={`${SIZE_CLASSES[size]} rounded-full overflow-hidden flex items-center justify-center font-semibold bg-gradient-to-br from-rose-500/20 via-amber-500/15 to-indigo-500/20 text-zinc-800 dark:text-zinc-100 border border-zinc-200 dark:border-zinc-800 ${
          ring ? 'ring-2 ring-rose-500 ring-offset-2 ring-offset-[#FAF9F7] dark:ring-offset-[#09090B]' : ''
        }`}
      >
        {src && !failed ? (
          <img
            src={src}
            alt={name}
            referrerPolicy="no-referrer"
            onError={() => setFailed(true)}
            className="w-full h-full object-cover"
          />
        ) : (
          <span>{initials}</span>
        )}
      </div>
      {online && (
        <span
          title="Online now"
          className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-zinc-950"
        />
      )}
      {verified && size !== 'xs' && (
        <BadgeCheck className="absolute -bottom-0.5 -right-0.5 w-4 h-4 text-indigo-600 dark:text-indigo-400 fill-white dark:fill-zinc-950" />
      )}
    </div>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="inline-flex items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 cursor-pointer"
      >
        {content}
      </button>
    );
  }
  return content;
}
