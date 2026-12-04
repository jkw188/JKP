import { z } from 'zod';

export const maxLearningPosition = 2_147_483_647;
export const lessonStatusSchema = z.enum(['NOT_STARTED', 'IN_PROGRESS', 'COMPLETED'], 'Chọn trạng thái bài học hợp lệ.');

const title = z.string('Nhập tên.').trim().min(1, 'Nhập tên.')
  .refine(value => !value.includes('\0'), 'Tên chứa ký tự không hợp lệ.');
const description = z.string('Nhập mô tả hợp lệ.')
  .refine(value => !value.includes('\0'), 'Mô tả chứa ký tự không hợp lệ.');
const progressNote = z.string('Nhập ghi chú hợp lệ.')
  .refine(value => !value.includes('\0'), 'Ghi chú chứa ký tự không hợp lệ.');
const position = z.number('Nhập thứ tự hợp lệ.').int('Thứ tự phải là số nguyên.')
  .min(1, 'Thứ tự phải lớn hơn 0.').max(maxLearningPosition, 'Thứ tự tối đa là 2.147.483.647.');
const hasUpdates = (input: object) => Object.keys(input).length > 0;
const updateMessage = 'Nhập ít nhất một trường cần sửa.';

export const roadmapCreateSchema = z.strictObject({ title, description: description.nullish() });
export const roadmapUpdateSchema = roadmapCreateSchema.partial().refine(hasUpdates, updateMessage);
export const subjectCreateSchema = roadmapCreateSchema.extend({ position: position.optional() });
export const subjectUpdateSchema = subjectCreateSchema.partial().refine(hasUpdates, updateMessage);
export const lessonCreateSchema = subjectCreateSchema;
export const lessonUpdateSchema = lessonCreateSchema.extend({
  status: lessonStatusSchema,
  progressNote: progressNote.nullish(),
}).partial().refine(hasUpdates, updateMessage);

export const learningProgressSchema = z.strictObject({
  completedLessons: z.int().nonnegative(),
  totalLessons: z.int().nonnegative(),
  progressPercent: z.int().min(0).max(100),
});
const namedItem = z.strictObject({
  id: z.uuid(),
  title,
  description: description.nullable(),
});
export const roadmapDtoSchema = namedItem.extend({ accountId: z.uuid() });
export const subjectDtoSchema = namedItem.extend({ roadmapId: z.uuid(), position });
export const lessonDtoSchema = namedItem.extend({
  subjectId: z.uuid(),
  position,
  status: lessonStatusSchema,
  progressNote: progressNote.nullable(),
});
const roadmapSummarySchema = roadmapDtoSchema.extend({ progress: learningProgressSchema });
const subjectSummarySchema = subjectDtoSchema.extend({ progress: learningProgressSchema });
export const roadmapListSchema = z.strictObject({ items: z.array(roadmapSummarySchema) });
export const roadmapDetailSchema = roadmapSummarySchema.extend({ subjects: z.array(subjectSummarySchema) });
export const subjectDetailSchema = subjectSummarySchema.extend({ lessons: z.array(lessonDtoSchema) });

export type RoadmapCreate = z.infer<typeof roadmapCreateSchema>;
export type RoadmapUpdate = z.infer<typeof roadmapUpdateSchema>;
export type SubjectCreate = z.infer<typeof subjectCreateSchema>;
export type SubjectUpdate = z.infer<typeof subjectUpdateSchema>;
export type LessonCreate = z.infer<typeof lessonCreateSchema>;
export type LessonUpdate = z.infer<typeof lessonUpdateSchema>;
export type LessonStatus = z.infer<typeof lessonStatusSchema>;
export type LearningProgressDto = z.infer<typeof learningProgressSchema>;
export type RoadmapDto = z.infer<typeof roadmapDtoSchema>;
export type SubjectDto = z.infer<typeof subjectDtoSchema>;
export type LessonDto = z.infer<typeof lessonDtoSchema>;
export type RoadmapList = z.infer<typeof roadmapListSchema>;
export type RoadmapDetailDto = z.infer<typeof roadmapDetailSchema>;
export type SubjectDetailDto = z.infer<typeof subjectDetailSchema>;
