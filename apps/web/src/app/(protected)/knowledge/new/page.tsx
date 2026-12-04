import { ButtonLink } from '@/components/ui/button';
import { getTechnologyMappings, requireKnowledgeAccess } from '@/lib/knowledge-management';
import { KnowledgeItemForm } from '../_components/knowledge-item-form';

export default async function NewKnowledgeItemPage() {
  await requireKnowledgeAccess(true);
  const { items } = await getTechnologyMappings();
  return (
    <section className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-bold tracking-tight">Tạo mục kiến thức</h1>
        <ButtonLink href="/knowledge" variant="outline">Về Backlog</ButtonLink>
      </header>
      {items.length > 0 ? <KnowledgeItemForm mappings={items} /> : (
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-sm text-slate-700">Thêm ánh xạ Field và Technology trước khi tạo mục.</p>
          <ButtonLink href="/knowledge/technologies">Mở danh mục công nghệ</ButtonLink>
        </div>
      )}
    </section>
  );
}
