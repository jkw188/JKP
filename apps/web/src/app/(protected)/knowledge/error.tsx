'use client';

import { Button } from '@/components/ui/button';

export default function KnowledgeError({ retry }: { retry: () => void }) {
  return (
    <section>
      <h1 className="text-2xl font-bold">Không thể tải Knowledge Backlog</h1>
      <Button className="mt-5" type="button" variant="outline" onClick={retry}>Thử lại</Button>
    </section>
  );
}
