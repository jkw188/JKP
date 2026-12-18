export class ApiError extends Error {
  constructor(
    readonly status: number, message: string, readonly field?: string, readonly issues?: unknown, readonly code?: string,
  ) {
    super(message);
  }
}

export async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`/api${path}`, { cache: 'no-store', ...options });
  return readApiResponse<T>(response);
}

export async function readApiResponse<T>(response: Response): Promise<T> {
  if (!response.ok) {
    const error: { message?: unknown; field?: unknown; issues?: unknown; code?: unknown } =
      await response.json().catch(() => ({}));
    const message = typeof error.message === 'string' && response.status < 500
      ? error.message : 'Không thể kết nối với JKP. Vui lòng thử lại.';
    const field = typeof error.field === 'string' ? error.field : undefined;
    const code = typeof error.code === 'string' ? error.code : undefined;
    throw new ApiError(response.status, message, field, error.issues, code);
  }
  return response.status === 204 ? undefined as T : response.json();
}

export function apiMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : 'Không thể kết nối với JKP. Vui lòng thử lại.';
}
