import { ButtonLink } from '@/components/ui/button';

export default function KnowledgeNotFound() {
  return (
    <section>
      <h1 className="text-2xl font-bold">Mục kiến thức hoặc ánh xạ không khả dụng</h1>
      <ButtonLink className="mt-5" href="/knowledge" variant="outline">Về Backlog</ButtonLink>
    </section>
  );
}
