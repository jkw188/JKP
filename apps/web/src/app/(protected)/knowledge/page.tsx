import { knowledgeItemQuerySchema } from '@jkp/contracts';
import Link from 'next/link';
import { ButtonLink } from '@/components/ui/button';
import { getKnowledgeItems, getTechnologyMappings, knowledgeListHref, requireKnowledgeAccess } from '@/lib/knowledge-management';
import { KnowledgeFilters } from './_components/knowledge-filters';
import { priorityLabels, statusLabels } from './_components/knowledge-options';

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
    filters.success ? getKnowledgeItems(filters.data) : null,
  ]);
  const filtered = Object.keys(query).length > 0;
  return (
    <section className="knowledge-list-page space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-bold tracking-tight">Technical Knowledge Backlog</h1>
        <div className="flex flex-wrap gap-2">
          <ButtonLink href="/knowledge/technologies" variant="outline">Danh mục công nghệ</ButtonLink>
          {canWrite && <ButtonLink href="/knowledge/new">Tạo mục</ButtonLink>}
        </div>
      </header>
      <KnowledgeFilters key={JSON.stringify(query)} mappings={mappings.items} filters={filters.data ?? {}} clearable={filtered} />
      {!filters.success && <p role="alert" className="text-sm text-red-700">{filters.error.issues[0].message}</p>}
      {filters.success && page && (
        <>
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            {page.items.length === 0 ? (
              <p className="p-5 text-sm text-slate-700">{filtered ? 'Không tìm thấy mục phù hợp.' : 'Chưa có mục kiến thức.'}</p>
            ) : (
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-700">
                  <tr>
                    {['Mã', 'Subtopic', 'Field / Technology', 'Learning Status', 'Priority', 'Active Days', 'Proficiency', 'Target Date']
                      .map(label => <th scope="col" key={label} className="px-4 py-3">{label}</th>)}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {page.items.map(item => (
                    <tr key={item.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono">{item.code}</td>
                      <td className="min-w-36 max-w-64 px-4 py-3 wrap-break-word">
                        <Link className="font-semibold text-teal-900 underline-offset-4 hover:underline" href={`/knowledge/${item.id}`}>{item.subtopic}</Link>
                        {item.topic && <p className="mt-1 text-xs text-slate-600">{item.topic}</p>}
                      </td>
                      <td className="min-w-32 px-4 py-3 wrap-break-word">{item.mapping.field} / {item.mapping.technology}</td>
                      <td className="px-4 py-3">{statusLabels[item.status]}</td>
                      <td className="px-4 py-3">{item.priority ? priorityLabels[item.priority] : '—'}</td>
                      <td className="px-4 py-3 tabular-nums">{item.activeDays ?? '—'}</td>
                      <td className="min-w-28 px-4 py-3">{item.proficiency}</td>
                      <td className="px-4 py-3">
                        {item.targetDate ? <time dateTime={item.targetDate} className="whitespace-nowrap">{item.targetDate}</time> : '—'}
                        {item.overdue && <span className="block text-xs font-semibold text-red-700">Quá hạn</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          {(filters.data.cursor || page.nextCursor) && (
            <nav className="flex flex-wrap gap-2" aria-label="Phân trang mục kiến thức">
              {filters.data.cursor && <ButtonLink variant="outline" href={knowledgeListHref({ ...filters.data, cursor: undefined })}>Về trang đầu</ButtonLink>}
              {page.nextCursor && <ButtonLink variant="outline" href={knowledgeListHref({ ...filters.data, cursor: page.nextCursor })}>Trang tiếp</ButtonLink>}
            </nav>
          )}
        </>
      )}
    </section>
  );
}
