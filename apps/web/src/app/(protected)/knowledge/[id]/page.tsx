import { ButtonLink } from '@/components/ui/button';
import { getKnowledgeItem, getTechnologyMappings, requireKnowledgeAccess } from '@/lib/knowledge-management';
import { KnowledgeItemForm } from '../_components/knowledge-item-form';
import { priorityLabels, statusLabels } from '../_components/knowledge-options';

export default async function KnowledgeItemPage({ params }: { params: Promise<{ id: string }> }) {
  const { canWrite } = await requireKnowledgeAccess();
  const { id } = await params;
  const [item, mappings] = await Promise.all([getKnowledgeItem(id), canWrite ? getTechnologyMappings() : null]);
  const details = [
    ['Field', item.mapping.field], ['Technology', item.mapping.technology], ['Topic', item.topic],
    ['Learning Status', statusLabels[item.status]], ['Priority', item.priority ? priorityLabels[item.priority] : null],
    ['Active Days', item.activeDays], ['Proficiency', item.proficiency], ['Target Date', item.targetDate],
    ['Related Project', item.relatedProject],
  ] as const;
  return (
    <section className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="font-mono text-sm font-semibold text-teal-900">{item.code}</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight wrap-break-word">{item.subtopic}</h1>
        </div>
        <ButtonLink href="/knowledge" variant="outline">Về Backlog</ButtonLink>
      </header>
      <dl className="grid gap-4 rounded-xl border border-slate-200 bg-white p-5 sm:grid-cols-3">
        {details.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="text-sm text-slate-600">{label}</dt>
            <dd className="mt-1 font-medium wrap-break-word">
              {value ?? '—'}
              {label === 'Target Date' && item.overdue && <span className="block text-xs font-semibold text-red-700">Quá hạn</span>}
            </dd>
          </div>
        ))}
      </dl>
      <div className="space-y-5 rounded-xl border border-slate-200 bg-white p-5">
        <section>
          <h2 className="font-semibold">Description</h2>
          <p className="mt-2 text-sm whitespace-pre-wrap wrap-break-word text-slate-700">{item.description || '—'}</p>
        </section>
        <section>
          <h2 className="font-semibold">Ghi chú</h2>
          <p className="mt-2 text-sm whitespace-pre-wrap wrap-break-word text-slate-700">{item.note || '—'}</p>
        </section>
        <section>
          <h2 className="font-semibold">Nguồn tham khảo</h2>
          {item.references.length ? (
            <ul className="mt-2 list-disc space-y-2 pl-5 text-sm">
              {item.references.map(({ label, url }, index) => (
                <li key={index} className="wrap-break-word">
                  <a href={url} target="_blank" rel="noopener noreferrer" className="text-teal-800 underline underline-offset-4">{label || url}</a>
                </li>
              ))}
            </ul>
          ) : <p className="mt-2 text-sm text-slate-700">Chưa có nguồn tham khảo.</p>}
        </section>
      </div>
      {mappings && <KnowledgeItemForm mappings={mappings.items} item={item} />}
    </section>
  );
}
