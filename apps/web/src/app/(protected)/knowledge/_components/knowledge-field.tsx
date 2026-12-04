'use client';

import { useId, type ReactNode } from 'react';

export function KnowledgeField({ label, error, children }: {
  label: string;
  error?: string;
  children: (attributes: {
    id: string;
    className: string;
    'aria-invalid': boolean;
    'aria-describedby'?: string;
  }) => ReactNode;
}) {
  const id = useId();
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-2 block text-sm font-semibold">{label}</label>
      {children({ id, className: 'form-input', 'aria-invalid': !!error, 'aria-describedby': error ? `${id}-error` : undefined })}
      {error && <p id={`${id}-error`} className="mt-1 text-sm text-red-700" role="alert">{error}</p>}
    </div>
  );
}
