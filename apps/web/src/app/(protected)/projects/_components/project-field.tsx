'use client';

import { useId, type ReactNode } from 'react';

type FieldAttributes = {
  id: string;
  className: string;
  'aria-invalid': boolean;
  'aria-describedby'?: string;
};

export function ProjectField({ label, error, children }: {
  label: string;
  error?: string;
  children: (attributes: FieldAttributes) => ReactNode;
}) {
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <div>
      <label className="mb-2 block text-sm font-semibold" htmlFor={id}>{label}</label>
      {children({ id, className: 'form-input', 'aria-invalid': !!error, 'aria-describedby': error ? errorId : undefined })}
      {error && <p id={errorId} className="mt-1 text-sm text-red-700" role="alert">{error}</p>}
    </div>
  );
}

export const blankToNull = (value: string) => value === '' ? null : value;
