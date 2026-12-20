'use client';

import { useState } from 'react';

export function AccountAvatar({ displayName, version, className = '' }: {
  displayName: string; version?: string; className?: string;
}) {
  const [failedVersion, setFailedVersion] = useState<string>();
  const initial = (displayName.trim().split(/\s+/).at(-1)?.[0] || 'J').toUpperCase();
  return (
    <span className={`user-avatar relative overflow-hidden ${className}`} aria-hidden="true">
      {initial}
      {version && version !== failedVersion && (
        <img src={`/api/account/avatar?v=${encodeURIComponent(version)}`} alt=""
          className="absolute inset-0 size-full object-cover" onError={() => setFailedVersion(version)} />
      )}
    </span>
  );
}
