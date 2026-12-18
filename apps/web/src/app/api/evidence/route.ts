import { Buffer } from 'node:buffer';
import { evidenceFileLimit } from '@jkp/contracts';

const apiUrl = (process.env.API_INTERNAL_URL ?? 'http://127.0.0.1:24000').replace(/\/$/, '');
const multipartLimit = evidenceFileLimit + 128 * 1024;
const noStore = { 'Cache-Control': 'no-store' };

async function forward(request: Request, body?: BodyInit) {
  const headers = new Headers();
  for (const name of ['cookie', 'origin', 'content-type']) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  try {
    const upstream = await fetch(`${apiUrl}/evidence${new URL(request.url).search}`, {
      method: request.method, headers, body, cache: 'no-store', redirect: 'manual', signal: request.signal,
    });
    return new Response(upstream.body, {
      status: upstream.status,
      headers: { ...noStore, 'Content-Type': upstream.headers.get('content-type') ?? 'application/json' },
    });
  } catch {
    return Response.json({
      statusCode: 503, message: 'Kho minh chứng tạm thời không khả dụng. Vui lòng thử lại.',
    }, { status: 503, headers: noStore });
  }
}

export function GET(request: Request) {
  return forward(request);
}

export async function POST(request: Request) {
  if (!request.body) return forward(request);
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    // Drain oversized requests so the browser can receive 413 while keeping memory bounded.
    for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
      size += chunk.value.byteLength;
      if (size <= multipartLimit) chunks.push(chunk.value);
      else chunks.length = 0;
    }
  } finally {
    reader.releaseLock();
  }
  if (size > multipartLimit) {
    return Response.json({
      statusCode: 413, field: 'file', message: 'Tệp minh chứng tối đa 10 MiB.',
    }, { status: 413, headers: noStore });
  }
  return forward(request, Buffer.concat(chunks, size));
}
