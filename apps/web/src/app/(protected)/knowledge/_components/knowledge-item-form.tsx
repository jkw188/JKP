'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  knowledgeItemCreateSchema, knowledgePrioritySchema, knowledgeProficiencyBands, knowledgeStatusSchema, normalizeTechnologyKey,
  type KnowledgeItemCreate, type KnowledgeItemDto, type TechnologyMappingDto,
} from '@jkp/contracts';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { useFieldArray, useForm, useWatch, type FieldPath } from 'react-hook-form';
import { Button, ButtonLink } from '@/components/ui/button';
import { api, ApiError, apiMessage } from '@/lib/api';
import { KnowledgeField } from './knowledge-field';
import { priorityLabels, statusLabels, technologyFields } from './knowledge-options';

const blankToNull = (value: string | null) => value?.trim() ? value : null;

function formValues(item?: KnowledgeItemDto): KnowledgeItemCreate {
  return {
    mappingId: item?.mappingId ?? '',
    subtopic: item?.subtopic ?? '',
    topic: item?.topic ?? null,
    status: item?.status ?? 'BACKLOG',
    priority: item?.priority ?? null,
    activeDays: item?.activeDays ?? null,
    relatedProject: item?.relatedProject ?? null,
    targetDate: item?.targetDate ?? null,
    description: item?.description ?? null,
    note: item?.note ?? null,
    references: item?.references ?? [],
  };
}

export function KnowledgeItemForm({ mappings, item }: { mappings: TechnologyMappingDto[]; item?: KnowledgeItemDto }) {
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const [open, setOpen] = useState(!item);
  const [saved, setSaved] = useState(false);
  const [sessionExpired, setSessionExpired] = useState(false);
  const fields = technologyFields(mappings);
  const [field, setField] = useState(item?.mapping.field ?? '');
  const {
    control, register, handleSubmit, reset, setError, setValue,
    formState: { dirtyFields, errors, isDirty, isSubmitting },
  } = useForm<KnowledgeItemCreate>({ resolver: zodResolver(knowledgeItemCreateSchema), defaultValues: formValues(item) });
  const mappingId = useWatch({ control, name: 'mappingId' });
  const references = useFieldArray({ control, name: 'references' });
  const technologies = mappings.filter(mapping => normalizeTechnologyKey(mapping.field) === normalizeTechnologyKey(field));
  const busy = isSubmitting || refreshing;

  const submit = handleSubmit(async input => {
    setSaved(false);
    setSessionExpired(false);
    const body = item ? Object.fromEntries(Object.entries(input).filter(([key]) => dirtyFields[key as keyof KnowledgeItemCreate])) : input;
    if (item && Object.keys(body).length === 0) return;
    try {
      const result = await api<KnowledgeItemDto>(item ? `/knowledge/items/${item.id}` : '/knowledge/items', {
        method: item ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      startRefresh(() => {
        if (item) {
          reset(formValues(result));
          setOpen(false);
          setSaved(true);
          router.refresh();
        } else {
          router.replace(`/knowledge/${result.id}`);
        }
      });
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 401) setSessionExpired(true);
        if (error.status === 400 && error.field &&
            (Object.hasOwn(knowledgeItemCreateSchema.shape, error.field) || /^references\.\d+\.(label|url)$/.test(error.field))) {
          setError(error.field as FieldPath<KnowledgeItemCreate>, { message: error.message }, { shouldFocus: true });
          return;
        }
      }
      setError('root', { message: apiMessage(error) });
    }
  });

  if (!open) return (
    <div className="flex flex-wrap items-center gap-3">
      <Button type="button" variant="outline" disabled={refreshing} onClick={() => { setSaved(false); setOpen(true); }}>Sửa mục</Button>
      {saved && <p role="status" className="text-sm font-semibold text-teal-800">Đã lưu thay đổi.</p>}
    </div>
  );

  return (
    <form onSubmit={submit} noValidate className="rounded-xl border border-slate-200 bg-white p-5">
      <fieldset disabled={busy} className="space-y-5">
        <legend className="sr-only">{item ? 'Sửa mục kiến thức' : 'Tạo mục kiến thức'}</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <KnowledgeField label="Field">
            {attrs => (
              <select {...attrs} value={fields.find(value => normalizeTechnologyKey(value) === normalizeTechnologyKey(field)) ?? ''}
                onChange={event => {
                  setField(event.target.value);
                  setValue('mappingId', '', { shouldDirty: true });
                }} required>
                <option value="">Chọn Field</option>
                {fields.map(value => <option key={value}>{value}</option>)}
              </select>
            )}
          </KnowledgeField>
          <KnowledgeField label="Technology" error={errors.mappingId?.message}>
            {attrs => (
              <select {...attrs} {...register('mappingId')} value={mappingId} required disabled={!field}>
                <option value="">Chọn Technology</option>
                {technologies.map(mapping => <option key={mapping.id} value={mapping.id}>{mapping.technology}</option>)}
              </select>
            )}
          </KnowledgeField>
          <KnowledgeField label="Topic" error={errors.topic?.message}>
            {attrs => <input {...attrs} {...register('topic', { setValueAs: blankToNull })} />}
          </KnowledgeField>
          <KnowledgeField label="Subtopic" error={errors.subtopic?.message}>
            {attrs => <input {...attrs} {...register('subtopic')} required />}
          </KnowledgeField>
          <KnowledgeField label="Learning Status" error={errors.status?.message}>
            {attrs => (
              <select {...attrs} {...register('status')}>
                {knowledgeStatusSchema.options.map(value => <option key={value} value={value}>{statusLabels[value]}</option>)}
              </select>
            )}
          </KnowledgeField>
          <KnowledgeField label="Priority" error={errors.priority?.message}>
            {attrs => (
              <select {...attrs} {...register('priority', { setValueAs: blankToNull })}>
                <option value="">Chưa chọn</option>
                {knowledgePrioritySchema.options.map(value => <option key={value} value={value}>{priorityLabels[value]}</option>)}
              </select>
            )}
          </KnowledgeField>
          <KnowledgeField label="Active Days" error={errors.activeDays?.message}>
            {attrs => <input {...attrs} {...register('activeDays', { setValueAs: value => value === '' || value === null ? null : Number(value) })}
              type="number" min={0} step={1} />}
          </KnowledgeField>
          <KnowledgeField label="Target Date" error={errors.targetDate?.message}>
            {attrs => <input {...attrs} {...register('targetDate', { setValueAs: blankToNull })} type="date" />}
          </KnowledgeField>
          <KnowledgeField label="Related Project" error={errors.relatedProject?.message}>
            {attrs => <input {...attrs} {...register('relatedProject', { setValueAs: blankToNull })} />}
          </KnowledgeField>
        </div>
        <p className="text-sm text-slate-600">Nhập tổng số ngày thực hành. Mỗi ngày được tính một lần cho Subtopic này.</p>
        <details className="text-sm">
          <summary className="cursor-pointer font-semibold text-teal-800">Ngưỡng Proficiency</summary>
          <table className="mt-2 text-left">
            <thead className="border-b border-slate-200">
              <tr><th scope="col" className="py-1 pr-6">Active Days</th><th scope="col">Proficiency</th></tr>
            </thead>
            <tbody>
              <tr><td className="py-1 pr-6">Để trống</td><td>Days Not Provided</td></tr>
              {knowledgeProficiencyBands.map(({ minDays, maxDays, proficiency }) => (
                <tr key={proficiency}>
                  <td className="py-1 pr-6">{maxDays === null ? `${minDays}+` : minDays === maxDays ? minDays : `${minDays}–${maxDays}`}</td>
                  <td>{proficiency}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
        <KnowledgeField label="Description" error={errors.description?.message}>
          {attrs => <textarea {...attrs} {...register('description', { setValueAs: blankToNull })} rows={3} />}
        </KnowledgeField>
        <KnowledgeField label="Ghi chú" error={errors.note?.message}>
          {attrs => <textarea {...attrs} {...register('note', { setValueAs: blankToNull })} rows={4} />}
        </KnowledgeField>
        <section className="space-y-3 border-t border-slate-200 pt-4" aria-label="Nguồn tham khảo">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-semibold">Nguồn tham khảo</h2>
            <Button type="button" variant="outline" onClick={() => references.append({ url: '', label: null })}>Thêm nguồn</Button>
          </div>
          {errors.references?.message && <p role="alert" className="text-sm text-red-700">{errors.references.message}</p>}
          {references.fields.map((reference, index) => (
            <div key={reference.id} className="grid items-start gap-3 rounded-lg border border-slate-200 p-3 sm:grid-cols-2">
              <KnowledgeField label={`Tên nguồn ${index + 1}`} error={errors.references?.[index]?.label?.message}>
                {attrs => <input {...attrs} {...register(`references.${index}.label`, { setValueAs: blankToNull })} />}
              </KnowledgeField>
              <KnowledgeField label={`URL nguồn ${index + 1}`} error={errors.references?.[index]?.url?.message}>
                {attrs => <input {...attrs} {...register(`references.${index}.url`)} type="url" required />}
              </KnowledgeField>
              <Button type="button" variant="outline" className="justify-self-start" onClick={() => references.remove(index)}>Gỡ nguồn {index + 1}</Button>
            </div>
          ))}
        </section>
        {errors.root?.message && <p className="text-sm text-red-700" role="alert">{errors.root.message}</p>}
        {sessionExpired && <Link href="/login" target="_blank" rel="noopener noreferrer" className="text-sm text-teal-800 underline">Đăng nhập lại trong tab mới</Link>}
        <div className="workspace-form-actions">
          <Button type="submit" disabled={busy || (item !== undefined && !isDirty)}>{busy ? 'Đang lưu…' : 'Lưu mục'}</Button>
          {item ? (
            <Button type="button" variant="outline" onClick={() => {
              reset(formValues(item));
              setField(item.mapping.field);
              setSessionExpired(false);
              setOpen(false);
            }}>Hủy</Button>
          ) : <ButtonLink href="/knowledge" variant="outline">Hủy</ButtonLink>}
        </div>
      </fieldset>
    </form>
  );
}
