import { Plus } from 'lucide-react';
import { knowledgeItemQuerySchema } from '@jkp/contracts';
import { ButtonLink } from '@/components/ui/button';
import { getKnowledgeItems, getTechnologyMappings, requireKnowledgeAccess } from '@/lib/knowledge-management';
import { KnowledgeFilters } from './_components/knowledge-filters';
import { KnowledgeTable } from './_components/knowledge-table';

const filterKeys = Object.keys(knowledgeItemQuerySchema.shape);

export default async function KnowledgePage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { canWrite } = await requireKnowledgeAccess();
  const params = await searchParams;
  const query = Object.fromEntries(filterKeys.map(key => [key, params[key]]).filter(([, value]) => value !== '' && value !== undefined));
  const filters = knowledgeItemQuerySchema.safeParse(query);
  const [mappings, page] = await Promise.all([
    getTechnologyMappings(),
    filters.success ? getKnowledgeItems({ ...filters.data, pageSize: "6" }) : null,
  ]);
  const filtered = Object.keys(query).length > 0;
  return (
    <section className="knowledge-list-page workspace-page">
      <header className="toolbar-bar">
        <KnowledgeFilters key={JSON.stringify(query)} mappings={mappings.items} filters={filters.data ?? {}} clearable={filtered} />
        <div className="flex flex-wrap gap-2">
          <ButtonLink href="/knowledge/technologies" variant="outline">Danh mục công nghệ</ButtonLink>
          {canWrite && <ButtonLink href="/knowledge/new"><Plus aria-hidden="true" /> Tạo mục</ButtonLink>}
        </div>
      </header>
      {!filters.success && <p role="alert" className="text-sm text-red-700">{filters.error.issues[0].message}</p>}
      {filters.success && page && (
        <KnowledgeTable key={JSON.stringify(query)} initialPage={page} filters={filters.data} filtered={filtered} />
      )}
    </section>
  );
}
