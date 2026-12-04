'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  evidenceFileLimit, evidenceFileTypes, evidenceTitleSchema, evidenceUrlSchema, type EvidenceDto,
} from '@jkp/contracts';
import { useRef, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { api, ApiError, apiMessage } from '@/lib/api';
import { ProjectField } from './project-field';

export const evidenceKindLabels = { FILE: 'Tệp', LINK: 'Liên kết' };
const accept = Object.keys(evidenceFileTypes).join(',');
const fileHelp = 'PDF, PNG hoặc JPEG, tối đa 10 MiB.';
const jsonHeaders = { 'Content-Type': 'application/json' };

type FormValues = { title: string; url: string; file?: FileList };
type CreateAttempt = { id: string; title: string; url: string; file?: File };

export function EvidenceForm({ kind, deliverableId, item, choices, onSaved, onCancel, onSessionError, onReload }: {
  kind: EvidenceDto['kind'];
  deliverableId: string;
  item?: EvidenceDto;
  choices?: ReactNode;
  onSaved: (item: EvidenceDto) => void;
  onCancel: () => void;
  onSessionError: (error: unknown) => boolean;
  onReload: () => void;
}) {
  const attempt = useRef<CreateAttempt | null>(null);
  const schema = z.object({
    title: evidenceTitleSchema,
    url: kind === 'LINK' ? evidenceUrlSchema : z.string(),
    file: z.custom<FileList>().optional().superRefine((files, context) => {
      if (kind !== 'FILE' || item) return;
      const file = files?.[0];
      const extension = file?.name.match(/\.[^.]+$/)?.[0].toLowerCase();
      if (file?.size && file.size <= evidenceFileLimit && extension && Object.hasOwn(evidenceFileTypes, extension)) return;
      context.addIssue({ code: 'custom', message: file?.size ? fileHelp : 'Chọn tệp minh chứng có nội dung.' });
    }),
  });
  const { register, handleSubmit, setError, formState: { dirtyFields, errors, isDirty, isSubmitting } } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { title: item?.title ?? '', url: item?.kind === 'LINK' ? item.url : '' },
  });

  const submit = handleSubmit(async ({ title, url, file: files }) => {
    const file = files?.[0];
    try {
      let saved: EvidenceDto;
      if (item) {
        const changes = { title: dirtyFields.title ? title : undefined, url: dirtyFields.url ? url : undefined };
        saved = await api<EvidenceDto>(`/evidence/${item.id}`, {
          method: 'PATCH', headers: jsonHeaders, body: JSON.stringify(changes),
        });
      } else {
        if (!attempt.current || attempt.current.title !== title || attempt.current.url !== url || attempt.current.file !== file) {
          attempt.current = { id: crypto.randomUUID(), title, url, file };
        }
        const values = { deliverableId, clientRequestId: attempt.current.id, kind, title };
        if (kind === 'FILE' && file) {
          const body = new FormData();
          for (const [name, value] of Object.entries(values)) body.append(name, value);
          body.append('file', file);
          saved = await api<EvidenceDto>('/evidence', { method: 'POST', body });
        } else {
          saved = await api<EvidenceDto>('/evidence', {
            method: 'POST', headers: jsonHeaders, body: JSON.stringify({ ...values, url }),
          });
        }
      }
      onSaved(saved);
    } catch (error) {
      if (onSessionError(error)) return;
      if (error instanceof ApiError) {
        if (error.status === 413) return setError('file', { message: 'Tệp minh chứng tối đa 10 MiB.' });
        if (error.status === 415) return setError('file', { message: 'Nội dung tệp phải khớp với phần mở rộng PDF, PNG hoặc JPEG.' });
        if (error.status === 400 && (error.field === 'file' || error.field === 'title' || error.field === 'url')) {
          return setError(error.field, { message: error.message });
        }
        if (error.status === 404 || error.status === 409) {
          return setError('root.reload', { message: error.message });
        }
        if (error.status === 503) {
          return setError('root', { message: 'Kho minh chứng tạm thời không khả dụng. Vui lòng thử lại.' });
        }
      }
      setError('root', { message: apiMessage(error) });
    }
  });

  return (
    <form onSubmit={submit} noValidate className="mt-4">
      <fieldset disabled={isSubmitting} className="space-y-4">
        {choices}
        {kind === 'LINK' && (
          <ProjectField label="URL" error={errors.url?.message}>
            {attributes => <input {...attributes} {...register('url')} type="url" placeholder="https://" required />}
          </ProjectField>
        )}
        {kind === 'FILE' && !item && (
          <ProjectField label="Tệp minh chứng" error={errors.file?.message}>
            {attributes => (
              <>
                <input {...attributes} {...register('file')} type="file" accept={accept} required />
                <p className="mt-1 text-sm text-slate-600">{fileHelp}</p>
              </>
            )}
          </ProjectField>
        )}
        <ProjectField label="Tên hiển thị (tùy chọn)" error={errors.title?.message}>
          {attributes => <input {...attributes} {...register('title')} maxLength={255} />}
        </ProjectField>
      </fieldset>
      {errors.root && (
        <p role="alert" className="mt-3 text-sm text-red-700">{errors.root.message ?? errors.root.reload?.message}</p>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={isSubmitting || (!!item && !isDirty)}>
          {isSubmitting ? (kind === 'FILE' && !item ? 'Đang tải tệp…' : 'Đang lưu…') : 'Lưu minh chứng'}
        </Button>
        <Button type="button" variant="outline" onClick={onCancel} disabled={isSubmitting}>Hủy</Button>
        {errors.root?.reload && <Button type="button" variant="outline" onClick={onReload}>Tải lại danh sách</Button>}
        {isSubmitting && <span role="status" className="sr-only">Đang xử lý minh chứng</span>}
      </div>
    </form>
  );
}
