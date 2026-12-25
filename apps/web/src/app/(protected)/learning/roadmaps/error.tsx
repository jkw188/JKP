'use client';

import { Button } from '@/components/ui/button';

export default function LearningError({ reset }: { reset: () => void }) {
  return (
    <section className="workspace-page">
      <div className="card space-y-3 py-6">
        <h1 className="section-title-accent">Không thể tải dữ liệu học tập</h1>
        <p className="text-xs text-[#a2b0cc]">
          Đã xảy ra sự cố khi tải lộ trình học tập. Vui lòng thử lại.
        </p>
        <div>
          <Button type="button" variant="outline" onClick={reset}>Thử lại</Button>
        </div>
      </div>
    </section>
  );
}
