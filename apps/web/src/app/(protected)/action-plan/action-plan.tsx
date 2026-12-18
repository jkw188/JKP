'use client';

import {
  periodTypeSchema, type ActionDto, type ActionFieldDto, type ActionGoalDto, type ActionPlanDto,
} from '@jkp/contracts';
import { useState, type ReactNode } from 'react';
import { Button, ButtonLink } from '@/components/ui/button';
import { WorkspaceTabs } from '@/components/ui/workspace-tabs';
import { periodLabels } from '@/lib/action-management';
import { ActionForm, FieldForm, GoalForm } from './plan-forms';

type Editor =
  | { kind: 'field'; item?: ActionFieldDto }
  | { kind: 'goal'; item?: ActionGoalDto }
  | { kind: 'action'; item?: ActionDto };

function upsert<T extends { id: string; name: string }>(items: T[], saved: T) {
  return [...items.filter(item => item.id !== saved.id), saved]
    .sort((first, second) => first.name.localeCompare(second.name, 'vi'));
}

function PlanSection({ title, empty, add, children }: {
  title: string; empty?: string; add?: () => void; children: ReactNode;
}) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white">
      <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 rounded-t-xl bg-white px-4 py-3">
        <h2 className="text-lg font-semibold">{title}</h2>
        {add && <Button type="button" variant="outline" onClick={add}>Thêm {title.toLowerCase()}</Button>}
      </div>
      {empty
        ? <p className="px-5 pb-5 text-sm text-slate-600">{empty}</p>
        : <ul className="divide-y divide-slate-200 border-t border-slate-200">{children}</ul>}
    </section>
  );
}

function EditButton({ name, onClick }: { name: string; onClick: () => void }) {
  return <Button type="button" variant="outline" aria-label={`Sửa ${name}`} onClick={onClick}>Sửa</Button>;
}

export function ActionPlan({ initialPlan, canWrite, canReadLogs, canWriteLogs }: {
  initialPlan: ActionPlanDto; canWrite: boolean; canReadLogs: boolean; canWriteLogs: boolean;
}) {
  const [plan, setPlan] = useState(initialPlan);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [saved, setSaved] = useState('');
  const fieldNames = new Map(plan.fields.map(field => [field.id, field.name]));
  const goalNames = new Map(plan.goals.map(goal => [goal.id, goal.name]));

  function begin(next: Editor) {
    setSaved('');
    setEditor(next);
  }

  function finish(name: string) {
    setEditor(null);
    setSaved(`Đã lưu ${name}.`);
  }

  const editable = canWrite && !editor;
  const cancel = () => setEditor(null);
  const fieldSection = (
    <PlanSection title="Lĩnh vực" empty={!plan.fields.length ? 'Chưa có lĩnh vực.' : undefined}
      add={editable ? () => begin({ kind: 'field' }) : undefined}>
      {plan.fields.map(item => (
        <li key={item.id} className="flex items-center justify-between gap-4 px-5 py-3 text-sm">
          <span className="wrap-anywhere">{item.name}</span>
          {editable && <EditButton name={item.name} onClick={() => begin({ kind: 'field', item })} />}
        </li>
      ))}
    </PlanSection>
  );
  const goalSection = (
    <PlanSection title="Mục tiêu" empty={!plan.goals.length ? 'Chưa có mục tiêu.' : undefined}
      add={editable && plan.fields.length ? () => begin({ kind: 'goal' }) : undefined}>
      {plan.goals.map(item => (
        <li key={item.id} className="flex items-center justify-between gap-4 px-5 py-3 text-sm">
          <div className="wrap-anywhere">
            <p className="font-medium">{item.name}</p>
            <p className="mt-1 text-slate-600">{fieldNames.get(item.fieldId)}</p>
          </div>
          {editable && <EditButton name={item.name} onClick={() => begin({ kind: 'goal', item })} />}
        </li>
      ))}
    </PlanSection>
  );

  const actionSection = (
    <PlanSection title="Action" empty={!plan.actions.length ? 'Chưa có Action.' : undefined}
      add={editable && plan.fields.length ? () => begin({ kind: 'action' }) : undefined}>
      {plan.actions.map(item => (
        <li key={item.id} id={`action-${item.id}`} className="scroll-mt-20 space-y-3 px-5 py-4 text-sm wrap-anywhere">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h3 className="font-semibold">{item.name}</h3>
              <p className="mt-1 text-slate-600">
                {fieldNames.get(item.fieldId)}{item.goalId && ` / ${goalNames.get(item.goalId)}`}
              </p>
            </div>
            {editable && <EditButton name={item.name} onClick={() => begin({ kind: 'action', item })} />}
          </div>
          {canReadLogs && (
            <div className="flex flex-wrap gap-2">
              {canWriteLogs && (
                <ButtonLink href={`/action-logs/new?actionId=${item.id}`} prefetch={false} variant="outline"
                  aria-label={`Ghi Action Log cho ${item.name}`}>Ghi Action Log</ButtonLink>
              )}
              <ButtonLink href={`/action-logs?actionId=${item.id}`} prefetch={false} variant="outline"
                aria-label={`Xem log của ${item.name}`}>Xem log</ButtonLink>
            </div>
          )}
          {item.blockLabel && <p><span className="font-medium">Block</span> · {item.blockLabel}</p>}
          {item.note && <p className="whitespace-pre-wrap text-slate-700">{item.note}</p>}
          <dl className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3 sm:grid-cols-3 lg:grid-cols-6">
            {periodTypeSchema.options.map(type => (
              <div key={type}>
                <dt className="font-medium text-slate-600">{periodLabels[type]}</dt>
                <dd>{item.targets[type] ?? '—'}</dd>
              </div>
            ))}
          </dl>
        </li>
      ))}
    </PlanSection>
  );

  return (
    <>
      {saved && <p role="status" className="text-sm font-medium text-teal-800">{saved}</p>}
      {editor?.kind === 'field' && <FieldForm item={editor.item} onCancel={cancel} onSave={item => {
        setPlan(current => ({ ...current, fields: upsert(current.fields, item) }));
        finish(item.name);
      }} />}
      {editor?.kind === 'goal' && <GoalForm item={editor.item} fields={plan.fields} onCancel={cancel} onSave={item => {
        setPlan(current => ({ ...current, goals: upsert(current.goals, item) }));
        finish(item.name);
      }} />}
      {editor?.kind === 'action' && <ActionForm item={editor.item} fields={plan.fields} goals={plan.goals} onCancel={cancel} onSave={item => {
        setPlan(current => ({ ...current, actions: upsert(current.actions, item) }));
        finish(item.name);
      }} />}
      <WorkspaceTabs label="Danh mục kế hoạch" tabs={[
        { id: 'actions', label: 'Action', content: actionSection },
        { id: 'goals', label: 'Mục tiêu', content: goalSection },
        { id: 'fields', label: 'Lĩnh vực', content: fieldSection },
      ]} />
    </>
  );
}
