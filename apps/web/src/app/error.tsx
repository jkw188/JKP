'use client';

import { Button } from '@/components/ui/button';

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="mx-auto max-w-lg px-6 py-24">
      <h1 className="text-2xl font-bold text-[#f1f5fb]">Không thể mở JKP</h1>
      <p className="my-4 text-sm text-[#a2b0cc]">Kiểm tra kết nối rồi thử lại.</p>
      <Button onClick={reset} type="button">Thử lại</Button>
    </main>
  );
}
