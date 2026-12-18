import {
  actionLogCategoryLabels, actionLogCategorySchema, actionLogQuerySchema, type ActionLogList,
} from '@jkp/contracts';
import type { Metadata } from 'next';
import Form from 'next/form';
import Link from 'next/link';
import { Button, ButtonLink } from '@/components/ui/button';
import { getLogActions, logGet, requireLogAccess } from './action-log-data';
import { ActionLogNotice } from './action-log-notice';

export const metadata: Metadata = { title: 'Action Log' };

type SearchParams = Record<string, string | string[] | undefined>;

export default async function ActionLogsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const { state, canWrite } = await requireLogAccess();
  if (state === 'DISABLED') return <ActionLogNotice disabled />;
  const raw = await searchParams;
  const params = Object.fromEntries(Object.entries(raw).filter(([, value]) => value !== '' && value !== undefined));
  const filters = actionLogQuerySchema.safeParse(params);
  const query = new URLSearchParams();
  if (filters.success) {
    for (const [name, value] of Object.entries(filters.data)) query.set(name, value);
  }
  const [actions, result] = await Promise.all([
    getLogActions(),
    filters.success
      ? logGet<ActionLogList | string>(`/action-logs?${query}`, error => {
        if (error.status === 400 || error.status === 404) return error.message;
        throw error;
      })
      : Promise.resolve(filters.error.issues[0].message),
  ]);
  const actionId = filters.data?.actionId;
  const action = actions.find(item => item.id === actionId);
  const value = (name: string) => typeof raw[name] === 'string' ? raw[name] : '';
  query.delete('cursor');
  const firstPage = query.size ? `/action-logs?${query}` : '/action-logs';
  if (typeof result !== 'string' && result.nextCursor) query.set('cursor', result.nextCursor);

  return (
    <div className="workspace-page">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {canWrite && actions.length > 0 && (
          <ButtonLink prefetch={false} href={action ? `/action-logs/new?actionId=${action.id}` : '/action-logs/new'}>
            Ghi Action Log
          </ButtonLink>
        )}
      </div>
      {state === 'LOCKED' && <ActionLogNotice />}
      <Form action="/action-logs" key={firstPage}
        className="grid grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-white p-3 lg:grid-cols-4">
        <label className="space-y-1.5 text-sm font-semibold">
          <span className="block">Action</span>
          <select name="actionId" defaultValue={value('actionId')} className="form-input">
            <option value="">Tất cả Action</option>
            {actions.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        <label className="space-y-1.5 text-sm font-semibold">
          <span className="block">Nhóm</span>
          <select name="category" defaultValue={value('category')} className="form-input">
            <option value="">Tất cả nhóm</option>
            {actionLogCategorySchema.options.map(category => (
              <option key={category} value={category}>{actionLogCategoryLabels[category]}</option>
            ))}
          </select>
        </label>
        <label className="space-y-1.5 text-sm font-semibold">
          <span className="block">Từ ngày</span>
          <input name="from" type="date" defaultValue={value('from')} className="form-input" />
        </label>
        <label className="space-y-1.5 text-sm font-semibold">
          <span className="block">Đến ngày</span>
          <input name="to" type="date" defaultValue={value('to')} className="form-input"
            aria-invalid={filters.error?.issues.some(issue => issue.path[0] === 'to')} />
        </label>
        <div className="col-span-full flex flex-wrap gap-2">
          <Button type="submit">Lọc</Button>
          <ButtonLink href="/action-logs" variant="outline">Xóa bộ lọc</ButtonLink>
        </div>
      </Form>
      {typeof result === 'string' ? (
        <p role="alert" className="text-sm text-red-700">{result}</p>
      ) : (
        <>
          {result.items.length > 0 ? (
            <div className="workspace-panel rounded-xl border border-slate-200 bg-white"
              role="region" aria-label="Danh sách Action Log" tabIndex={0}>
              <ul className="divide-y divide-slate-200">
                {result.items.map(log => (
                  <li key={log.id} className="space-y-1 px-5 py-4 wrap-anywhere">
                    <Link href={`/action-logs/${log.id}`} prefetch={false} className="font-semibold text-teal-800 hover:underline">
                      {log.title}
                    </Link>
                    <p className="text-sm text-slate-600">
                      {log.actionName} · {actionLogCategoryLabels[log.category]} · <time>{log.logDate}</time>
                    </p>
                    <p className="line-clamp-2 whitespace-pre-wrap text-sm text-slate-700">{log.content}</p>
                  </li>
                ))}
            </ul>
            </div>
          ) : (
            <p className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600">
              Chưa có Action Log phù hợp với bộ lọc.
            </p>
          )}
          {(filters.data?.cursor || result.nextCursor) && (
            <nav aria-label="Phân trang Action Log" className="flex flex-wrap gap-2">
              {filters.data?.cursor && <ButtonLink href={firstPage} variant="outline">Trang đầu</ButtonLink>}
              {result.nextCursor && <ButtonLink href={`/action-logs?${query}`} variant="outline">Trang sau</ButtonLink>}
            </nav>
          )}
        </>
      )}
    </div>
  );
}
