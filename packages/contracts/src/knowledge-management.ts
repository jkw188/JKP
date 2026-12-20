import { z } from 'zod';
import { calendarDateSchema } from './quarterly-planning';

const text = (message: string) => z.string({ error: message }).trim().refine(value => !value.includes('\0'), message);
const requiredName = (message: string, max: number) =>
  z.string({ error: message }).trim().min(1, message).max(max, `Tối đa ${max} ký tự.`)
    .refine(value => !value.includes('\0'), message);
const field = requiredName('Nhập Field hợp lệ.', 120);

export function normalizeTechnologyKey(value: string) {
  return value.normalize('NFC').toLowerCase();
}

export const knowledgeStatusSchema = z.enum([
  'BACKLOG', 'PLANNED', 'IN_PROGRESS', 'FINISHED', 'ON_HOLD',
], 'Chọn Learning Status hợp lệ.');
export const knowledgePrioritySchema = z.enum(['HIGH', 'MEDIUM', 'LOW'], 'Chọn Priority hợp lệ.');
export const knowledgeProficiencySchema = z.enum([
  'Days Not Provided', 'Not Started', 'Initial Exposure', 'Basic Exposure', 'Familiar', 'Extensive Exposure',
]);
export const knowledgeProficiencyBands = [
  { minDays: 0, maxDays: 0, proficiency: 'Not Started' },
  { minDays: 1, maxDays: 3, proficiency: 'Initial Exposure' },
  { minDays: 4, maxDays: 10, proficiency: 'Basic Exposure' },
  { minDays: 11, maxDays: 30, proficiency: 'Familiar' },
  { minDays: 31, maxDays: null, proficiency: 'Extensive Exposure' },
] as const satisfies ReadonlyArray<{ minDays: number; maxDays: number | null; proficiency: KnowledgeProficiency }>;

export const technologyMappingCreateSchema = z.strictObject({
  field,
  technology: requiredName('Nhập Technology hợp lệ.', 120),
  prefix: requiredName('Nhập Prefix hợp lệ.', 32),
});
export const technologyMappingDtoSchema = technologyMappingCreateSchema.extend({ id: z.uuid(), accountId: z.uuid() });
export const technologyMappingListSchema = z.strictObject({ items: z.array(technologyMappingDtoSchema) });
export const technologyMappingQuerySchema = z.strictObject({ field: field.optional() });

const invalidUrl = 'Nhập URL bắt đầu bằng http:// hoặc https://.';
const referenceDtoSchema = z.strictObject({
  label: text('Nhập tên nguồn hợp lệ.').nullable(),
  url: z.string({ error: invalidUrl }).trim().regex(/^https?:\/\//i, invalidUrl)
    .pipe(z.url({ protocol: /^https?$/, error: invalidUrl }))
    .refine(url => !/[\u0000-\u001f\u007f]/.test(url), invalidUrl),
});
const mappingId = z.uuid('Chọn Technology hợp lệ.');
const optionalDetails = z.strictObject({
  topic: text('Nhập Topic hợp lệ.').nullable(),
  priority: knowledgePrioritySchema.nullable(),
  activeDays: z.int('Active Days phải là số nguyên.').min(0, 'Active Days phải từ 0 trở lên.')
    .max(2_147_483_647, 'Active Days vượt giới hạn lưu trữ.').nullable(),
  relatedProject: text('Nhập tên dự án hợp lệ.').nullable(),
  targetDate: calendarDateSchema.nullable(),
  description: text('Nhập Description hợp lệ.').nullable(),
  note: text('Nhập ghi chú hợp lệ.').nullable(),
});
const itemFields = {
  mappingId,
  subtopic: requiredName('Nhập Subtopic hợp lệ.', 300),
};
export const knowledgeItemCreateSchema = optionalDetails.partial().extend({
  ...itemFields,
  status: knowledgeStatusSchema.optional(),
  references: z.array(referenceDtoSchema.partial({ label: true })).optional(),
});
export const knowledgeItemUpdateSchema = knowledgeItemCreateSchema.partial()
  .refine(input => Object.keys(input).length > 0, 'Nhập ít nhất một trường cần sửa.');
export const knowledgeItemDtoSchema = optionalDetails.extend({
  ...itemFields,
  id: z.uuid(),
  code: z.string(),
  mapping: technologyMappingDtoSchema,
  status: knowledgeStatusSchema,
  proficiency: knowledgeProficiencySchema,
  overdue: z.boolean(),
  references: z.array(referenceDtoSchema),
});

const cursor = z.templateLiteral([z.iso.datetime({ precision: 3 }), '~', z.uuid()], 'Mốc phân trang không hợp lệ.');
export const knowledgeItemQuerySchema = z.strictObject({
  q: text('Nhập từ khóa hợp lệ.').optional(),
  field: field.optional(),
  mappingId: mappingId.optional(),
  status: knowledgeStatusSchema.optional(),
  priority: knowledgePrioritySchema.optional(),
  overdue: z.enum(['true', 'false'], 'Chọn bộ lọc quá hạn hợp lệ.').optional(),
  cursor: cursor.optional(),
  pageSize: z.string().regex(/^(?:[1-9]|[1-4]\d|50)$/).optional(),
});
export const knowledgeItemPageSchema = z.strictObject({
  items: z.array(knowledgeItemDtoSchema),
  nextCursor: cursor.nullable(),
});

export type TechnologyMappingCreate = z.infer<typeof technologyMappingCreateSchema>;
export type TechnologyMappingDto = z.infer<typeof technologyMappingDtoSchema>;
export type TechnologyMappingList = z.infer<typeof technologyMappingListSchema>;
export type KnowledgeItemCreate = z.infer<typeof knowledgeItemCreateSchema>;
export type KnowledgeItemUpdate = z.infer<typeof knowledgeItemUpdateSchema>;
export type KnowledgeItemDto = z.infer<typeof knowledgeItemDtoSchema>;
export type KnowledgeItemQuery = z.infer<typeof knowledgeItemQuerySchema>;
export type KnowledgeItemPage = z.infer<typeof knowledgeItemPageSchema>;
export type KnowledgeProficiency = z.infer<typeof knowledgeProficiencySchema>;
