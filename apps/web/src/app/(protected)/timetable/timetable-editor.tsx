'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  timetableInputErrorSchema, timetableItemFieldsSchema, timetableLastDate, type TimetableItemDto, type TimetableUpdate,
} from '@jkp/contracts';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { savePlan } from '@/lib/action-management';
import { api, ApiError, apiMessage } from '@/lib/api';
import { clockTimeInputSchema, formatBlockingTime } from '@/lib/blocking';

const editorSchema = z.object({
  date: z.string(),
  title: z.string(),
  startMinute: clockTimeInputSchema,
  endMinute: clockTimeInputSchema,
  location: timetableItemFieldsSchema.shape.location,
  note: timetableItemFieldsSchema.shape.note,
}).pipe(timetableItemFieldsSchema);
const fields = [
  { name: 'date', label: 'Ngày', type: 'date', required: true },
  { name: 'title', label: 'Tên lịch', type: 'text', required: true },
  { name: 'startMinute', label: 'Bắt đầu', type: 'text', required: true, placeholder: '08:00' },
  { name: 'endMinute', label: 'Kết thúc', type: 'text', required: true, placeholder: '09:30' },
  { name: 'location', label: 'Địa điểm', type: 'text' },
  { name: 'note', label: 'Ghi chú', type: 'textarea' },
] as const;
const path = '/timetable/items';

export function TimetableEditor({ date, item, onSave, onDelete, onClose, onReload }: {
  date: string;
  item?: TimetableItemDto;
  onSave: (item: TimetableItemDto) => void;
  onDelete: () => void;
  onClose: () => void;
  onReload: (message: string, date?: string) => void;
}) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const request = useRef<{ id: string; date: string } | undefined>(undefined);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [conflict, setConflict] = useState(false);
  const { register, handleSubmit, setError, clearErrors, formState: { errors, dirtyFields, isSubmitting } } =
    useForm<z.input<typeof editorSchema>, unknown, z.output<typeof editorSchema>>({
      resolver: zodResolver(editorSchema),
      defaultValues: {
        date,
        title: item?.title ?? '',
        startMinute: item ? formatBlockingTime(item.startMinute) : '',
        endMinute: item ? formatBlockingTime(item.endMinute) : '',
        location: item?.location ?? '',
        note: item?.note ?? '',
      },
    });
  const busy = isSubmitting || deleting;

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  function handleFailure(error: unknown) {
    if (error instanceof ApiError) {
      if (error.status === 401) return router.replace('/login');
      if (error.status === 403) return router.replace('/access-denied');
      if (error.status === 404) {
        onReload(error.message, request.current?.date);
        return;
      }
      if (error.status === 409) setConflict(true);
      const issues = timetableInputErrorSchema.shape.issues.safeParse(error.issues);
      if (issues.success) {
        for (const { field, message } of issues.data) {
          const matched = fields.find(({ name }) => name === field);
          if (matched) setError(matched.name, { message });
        }
      }
    }
    setError('root', { message: apiMessage(error) });
  }

  const save = handleSubmit(async input => {
    if (confirmDelete || conflict || deleting) return;
    try {
      if (item) {
        const patch: TimetableUpdate = {};
        for (const { name } of fields) {
          if (!dirtyFields[name]) continue;
          Object.assign(patch, { [name]: input[name] });
        }
        if (!Object.keys(patch).length) return onClose();
        onSave(await savePlan<TimetableItemDto>(`${path}/${item.id}`, 'PATCH', patch));
      } else {
        request.current ??= { id: crypto.randomUUID(), date: input.date };
        onSave(await savePlan<TimetableItemDto>(path, 'POST', { ...input, clientRequestId: request.current.id }));
      }
    } catch (error) {
      handleFailure(error);
    }
  });

  async function remove() {
    if (!item || busy) return;
    clearErrors('root');
    setDeleting(true);
    try {
      await api<void>(`${path}/${item.id}`, { method: 'DELETE' });
      onDelete();
    } catch (error) {
      handleFailure(error);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <dialog ref={dialogRef} aria-labelledby="timetable-editor-title"
      className="fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-xl bg-white p-5 text-slate-900 shadow-xl backdrop:bg-slate-900/45 sm:p-6"
      onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
      <h2 id="timetable-editor-title" className="text-xl font-semibold">{item ? 'Sửa mục lịch' : 'Thêm mục lịch'}</h2>
      <form className="mt-4 space-y-4" noValidate onSubmit={save}>
        <fieldset className="grid grid-cols-2 gap-3" disabled={busy || confirmDelete || conflict}>
          {fields.map(field => {
            const { name, label, type } = field;
            const id = `timetable-${name}`;
            const message = errors[name]?.message;
            const isTime = name === 'startMinute' || name === 'endMinute';
            const input = {
              ...register(name),
              id,
              className: 'form-input aria-invalid:border-red-600',
              'aria-invalid': Boolean(message),
              'aria-describedby': message ? `${id}-error` : undefined,
            };
            return (
              <div key={name} className={isTime ? 'min-w-0' : 'col-span-2'}>
                <label htmlFor={id} className="mb-1 block text-sm font-semibold">{label}</label>
                {type === 'textarea'
                  ? <textarea {...input} rows={2} />
                  : <input {...input} type={type} required={'required' in field}
                    placeholder={isTime ? field.placeholder : undefined}
                    min={type === 'date' ? '0001-01-01' : undefined} max={type === 'date' ? timetableLastDate : undefined} />}
                {message && <p id={`${id}-error`} className="mt-1 text-sm text-red-700">{message}</p>}
              </div>
            );
          })}
        </fieldset>
        <p className="text-xs text-slate-600">Nhập giờ theo dạng HH:mm. Dùng 24:00 cho cuối ngày.</p>
        {errors.root?.message && <p role="alert" className="text-sm text-red-700">{errors.root.message}</p>}
        {confirmDelete ? (
          <div role="group" aria-label="Xác nhận xóa" className="space-y-2 rounded-lg bg-red-50 p-3">
            <p className="text-sm text-red-900">Xóa mục “{item?.title}” khỏi thời khóa biểu?</p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" className="bg-red-700 hover:bg-red-800" disabled={busy}
                onClick={() => void remove()}>{deleting ? 'Đang xóa…' : 'Xác nhận xóa'}</Button>
              <Button type="button" variant="outline" disabled={busy} onClick={() => setConfirmDelete(false)}>Giữ lại</Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            {conflict
              ? <Button type="button" onClick={() => onReload('Đã yêu cầu tải lại tuần của lần gửi trước.', request.current?.date)}>
                Tải lại tuần
              </Button>
              : <Button type="submit" disabled={busy}>{isSubmitting ? 'Đang lưu…' : 'Lưu lịch'}</Button>}
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>Hủy</Button>
            {item && <Button type="button" variant="outline" className="ml-auto text-red-700" disabled={busy}
              onClick={() => setConfirmDelete(true)}>Xóa</Button>}
          </div>
        )}
      </form>
    </dialog>
  );
}
