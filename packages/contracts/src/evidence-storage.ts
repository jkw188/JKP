import { z } from 'zod';

export const evidenceFileLimit = 10 * 1024 * 1024;
export const evidenceFileTypes = {
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
} as const;

export const evidenceTitleSchema = z.string({ error: 'Nhập tên hiển thị hợp lệ.' })
  .trim().max(255, 'Tên hiển thị tối đa 255 ký tự.').refine(value => !value.includes('\0'), 'Tên hiển thị không hợp lệ.');

export const evidenceUrlSchema = z.string({ error: 'Nhập URL HTTP hoặc HTTPS hợp lệ.' })
  .trim().max(4096, 'URL tối đa 4096 ký tự.').refine(value => {
    const authority = /^https?:\/\/([^/?#]+)/i.exec(value)?.[1];
    if (!authority || authority.includes('@') || /[\s\\\p{Cc}]/u.test(value)) return false;
    try {
      const url = new URL(value);
      return !!url.hostname && !url.username && !url.password;
    } catch {
      return false;
    }
  }, 'Nhập URL HTTP hoặc HTTPS có hostname và không chứa thông tin đăng nhập.');

const deliverableId = z.uuid({ error: 'Chọn đầu ra hợp lệ.' });
const createFields = {
  deliverableId,
  clientRequestId: z.string().min(1, 'Thiếu mã yêu cầu.').max(128)
    .refine(value => value.trim().length > 0 && !value.includes('\0'), 'Mã yêu cầu không hợp lệ.'),
  title: evidenceTitleSchema.optional(),
};

export const evidenceListQuerySchema = z.strictObject({ deliverableId });
export const evidenceLinkCreateSchema = z.strictObject({ ...createFields, kind: z.literal('LINK'), url: evidenceUrlSchema });
export const evidenceFileCreateSchema = z.strictObject({ ...createFields, kind: z.literal('FILE') });
export const evidenceUpdateSchema = z.strictObject({ title: evidenceTitleSchema.optional(), url: evidenceUrlSchema.optional() })
  .refine(input => input.title !== undefined || input.url !== undefined, 'Nhập tên hiển thị hoặc URL để cập nhật.');

const dtoFields = {
  id: z.uuid(),
  deliverableId,
  title: z.string(),
  createdAt: z.iso.datetime(),
};

export const evidenceDtoSchema = z.discriminatedUnion('kind', [
  z.strictObject({ ...dtoFields, kind: z.literal('LINK'), url: evidenceUrlSchema }),
  z.strictObject({
    ...dtoFields,
    kind: z.literal('FILE'),
    fileName: z.string(),
    mimeType: z.enum(['application/pdf', 'image/png', 'image/jpeg']),
    sizeBytes: z.number().int().positive().max(evidenceFileLimit),
  }),
]);
export const evidenceListSchema = z.object({ items: z.array(evidenceDtoSchema) });

export type EvidenceLinkCreate = z.infer<typeof evidenceLinkCreateSchema>;
export type EvidenceFileCreate = z.infer<typeof evidenceFileCreateSchema>;
export type EvidenceUpdate = z.infer<typeof evidenceUpdateSchema>;
export type EvidenceDto = z.infer<typeof evidenceDtoSchema>;
export type EvidenceList = z.infer<typeof evidenceListSchema>;
