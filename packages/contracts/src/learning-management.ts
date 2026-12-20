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

const sessionDate = z.iso.date('Chọn ngày học hợp lệ.')
  .refine(value => !value.startsWith('0000-'), 'Chọn ngày học hợp lệ.');

export const learningQuarterProjectRefSchema = z.strictObject({
  id: z.uuid(),
  code: z.string().nullable(),
  name: z.string().nullable(),
  quarterLabel: z.string(),
  startDate: sessionDate,
  endDate: sessionDate,
});

export const roadmapQuarterProjectsSchema = z.strictObject({
  currentProjectId: z.uuid().nullable(),
  items: z.array(learningQuarterProjectRefSchema),
});

export const roadmapListQuerySchema = z.strictObject({
  quarterProjectId: z.uuid('Chọn dự án quý hợp lệ.').optional(),
});

export const roadmapCreateSchema = z.strictObject({
  title,
  description: description.nullish(),
  quarterProjectIds: z.array(z.uuid('Chọn dự án quý hợp lệ.')).optional(),
});
export const roadmapUpdateSchema = roadmapCreateSchema.partial().refine(hasUpdates, updateMessage);
export const subjectCreateSchema = z.strictObject({ title, description: description.nullish(), position: position.optional() });
export const subjectUpdateSchema = subjectCreateSchema.partial().refine(hasUpdates, updateMessage);
export const lessonCreateSchema = subjectCreateSchema;
export const lessonUpdateSchema = lessonCreateSchema.extend({
  subjectId: z.uuid('Chọn môn học hợp lệ.').nullable(),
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
export const roadmapDtoSchema = namedItem.extend({
  accountId: z.uuid(),
  quarterProjectIds: z.array(z.uuid()),
  quarterProjects: z.array(learningQuarterProjectRefSchema),
});
export const subjectDtoSchema = namedItem.extend({ roadmapId: z.uuid(), position });
export const lessonDtoSchema = namedItem.extend({
  roadmapId: z.uuid(),
  subjectId: z.uuid().nullable(),
  position,
  status: lessonStatusSchema,
  progressNote: progressNote.nullable(),
});
const roadmapSummarySchema = roadmapDtoSchema.extend({ progress: learningProgressSchema });
const subjectSummarySchema = subjectDtoSchema.extend({ progress: learningProgressSchema });
export const roadmapListSchema = z.strictObject({ items: z.array(roadmapSummarySchema) });
export const roadmapDetailSchema = roadmapSummarySchema.extend({ subjects: z.array(subjectSummarySchema) });
export const subjectDetailSchema = subjectSummarySchema.extend({ lessons: z.array(lessonDtoSchema) });

const sessionFields = z.strictObject({ date: sessionDate, completed: z.boolean() });
export const learningSessionCreateSchema = sessionFields.pick({ date: true }).extend({ lessonId: z.uuid() });
export const learningSessionUpdateSchema = sessionFields.partial().refine(hasUpdates, updateMessage);
export const learningSessionSchema = sessionFields.extend({ id: z.uuid(), lessonId: z.uuid() });
export const learningReviewQualitySchema = z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]);
export const learningReviewSchema = z.strictObject({ quality: learningReviewQualitySchema, reviewedOn: sessionDate.optional() });
export const learningReviewResultSchema = z.strictObject({ reviewedOn: sessionDate, dueOn: sessionDate, scheduledOn: sessionDate.nullable() });
const pathwaySessionSchema = learningSessionSchema.extend({
  automatic: z.boolean(),
  reviewedOn: sessionDate.nullable(),
  reviewQuality: learningReviewQualitySchema.nullable(),
});
export const learningScheduleSchema = z.strictObject({
  today: sessionDate,
  unassignedLessons: z.array(lessonDtoSchema.pick({ id: true, title: true })),
  subjects: z.array(z.strictObject({
    ...subjectDtoSchema.pick({ id: true, title: true }).shape,
    lessons: z.array(lessonDtoSchema.pick({ id: true, title: true })),
  })),
  sessions: z.array(pathwaySessionSchema),
});

export type LearningQuarterProjectRef = z.infer<typeof learningQuarterProjectRefSchema>;
export type RoadmapQuarterProjects = z.infer<typeof roadmapQuarterProjectsSchema>;
export type RoadmapListQuery = z.infer<typeof roadmapListQuerySchema>;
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
export type LearningSessionCreate = z.infer<typeof learningSessionCreateSchema>;
export type LearningSessionUpdate = z.infer<typeof learningSessionUpdateSchema>;
export type LearningSessionDto = z.infer<typeof learningSessionSchema>;
export type LearningScheduleDto = z.infer<typeof learningScheduleSchema>;
export type LearningReviewQuality = z.infer<typeof learningReviewQualitySchema>;
export type LearningReview = z.infer<typeof learningReviewSchema>;
export type LearningReviewResult = z.infer<typeof learningReviewResultSchema>;
