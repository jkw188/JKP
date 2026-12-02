'use client';

import { Button } from '@/components/ui/button';

export default function QuarterProjectsError({ reset }: { reset: () => void }) {
  return (
    <section>
      <h1 className="text-2xl font-bold">Không thể tải dữ liệu dự án quý</h1>
      <Button className="mt-5" type="button" variant="outline" onClick={reset}>Thử lại</Button>
    </section>
  );
}
