import { ButtonLink } from '@/components/ui/button';
import { getTechnologyMappings, requireKnowledgeAccess } from '@/lib/knowledge-management';
import { technologyFields } from '../_components/knowledge-options';
import { TechnologyMappingForm } from '../_components/technology-mapping-form';

export default async function TechnologiesPage() {
  const { canWrite } = await requireKnowledgeAccess();
  const { items } = await getTechnologyMappings();
  return (
    <section className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-bold tracking-tight">Danh mục công nghệ</h1>
        <div className="flex flex-wrap gap-2">
          <ButtonLink href="/knowledge" variant="outline">Về Backlog</ButtonLink>
          {canWrite && items.length > 0 && <ButtonLink href="/knowledge/new">Tạo mục</ButtonLink>}
        </div>
      </header>
      {canWrite && <TechnologyMappingForm existingFields={technologyFields(items)} />}
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        {items.length === 0 ? (
          <p className="p-5 text-sm text-slate-700">Chưa có ánh xạ công nghệ.</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-700">
              <tr>
                <th scope="col" className="px-4 py-3">Field</th>
                <th scope="col" className="px-4 py-3">Technology</th>
                <th scope="col" className="px-4 py-3">Prefix</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map(item => (
                <tr key={item.id}>
                  <td className="px-4 py-3 wrap-break-word">{item.field}</td>
                  <td className="px-4 py-3 wrap-break-word">{item.technology}</td>
                  <td className="px-4 py-3 font-mono wrap-break-word">{item.prefix}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
