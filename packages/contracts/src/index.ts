import { z } from 'zod';
export * from './quarterly-planning';
export * from './action-management';
export * from './plan-schedule';
export * from './action-logs';
export * from './application-date';
export * from './product-actions';
export * from './task-assignments';
export * from './notifications';
export * from './blocking';
export * from './pomodoro';
export * from './user-preferences';
export * from './project-management';
export * from './learning-management';
export * from './knowledge-management';
export * from './evidence-storage';
export * from './finance';
export * from './finance-planning';
export * from './personal-reflection';
export * from './period-report';
export * from './feature-policy';
export * from './audit-log';

export const Permission = {
  AccountRead: 'account:read',
  AccountWrite: 'account:write',
  QuarterProjectRead: 'quarter-project:read',
  QuarterProjectWrite: 'quarter-project:write',
  ActionPlanRead: 'action-plan:read',
  ActionPlanWrite: 'action-plan:write',
  ActionLogRead: 'action-log:read',
  ActionLogWrite: 'action-log:write',
  TaskAssignmentRead: 'task-assignment:read',
  TaskAssignmentWrite: 'task-assignment:write',
  BlockingRead: 'blocking:read',
  BlockingWrite: 'blocking:write',
  PomodoroRead: 'pomodoro:read',
  PomodoroWrite: 'pomodoro:write',
  ProjectRead: 'project:read',
  ProjectWrite: 'project:write',
  LearningRead: 'learning:read',
  LearningWrite: 'learning:write',
  KnowledgeRead: 'knowledge:read',
  KnowledgeWrite: 'knowledge:write',
  FinanceRead: 'finance:read',
  FinanceWrite: 'finance:write',
  ReflectionRead: 'reflection:read',
  ReflectionWrite: 'reflection:write',
  AnalyticsRead: 'analytics:read',
  FeatureControlRead: 'feature-control:read',
  FeatureControlWrite: 'feature-control:write',
  AuditReadOwn: 'audit:read:own',
  AuditReadSystem: 'audit:read:system',
} as const;

export const permissionSchema = z.enum(Permission);
export type PermissionCode = z.infer<typeof permissionSchema>;

export const emailSchema = z.string().trim().toLowerCase().max(254, 'Email quá dài.')
  .pipe(z.email('Email không hợp lệ.'));

export const loginSchema = z.strictObject({
  email: emailSchema,
  password: z.string().min(1, 'Nhập mật khẩu.').max(256, 'Mật khẩu quá dài.'),
});

export const newAccountPasswordSchema = z.string({ error: 'Nhập mật khẩu.' })
  .min(12, 'Mật khẩu phải có ít nhất 12 ký tự.').max(256, 'Mật khẩu quá dài.');

const registrationPasswords = z.object({
  password: newAccountPasswordSchema,
  confirmPassword: z.string({ error: 'Nhập lại mật khẩu.' })
    .min(1, 'Nhập lại mật khẩu.').max(256, 'Mật khẩu xác nhận quá dài.'),
});

export const registerAccountSchema = z.strictObject({
  email: emailSchema,
  ...registrationPasswords.shape,
}).refine(({ password, confirmPassword }) => password === confirmPassword, {
  path: ['confirmPassword'],
  message: 'Xác nhận mật khẩu chưa khớp.',
  when: ({ value }) => registrationPasswords.safeParse(value).success,
});

export const registerAccountIssuesSchema = z.array(z.object({
  field: z.enum(['email', 'password', 'confirmPassword']),
  message: z.string(),
}));

export const registerResultSchema = z.strictObject({
  account: z.strictObject({ id: z.uuid(), email: z.email() }),
});

export const accountUpdateSchema = z.strictObject({
  displayName: z.string().trim().min(1, 'Nhập tên hiển thị.').max(80, 'Tên tối đa 80 ký tự.'),
});

export type LoginInput = z.infer<typeof loginSchema>;
export type RegisterAccountInput = z.infer<typeof registerAccountSchema>;
export type RegisterResult = z.infer<typeof registerResultSchema>;
export type AccountUpdate = z.infer<typeof accountUpdateSchema>;

export const avatarFileLimit = 2 * 1024 * 1024;
export const avatarContentTypes = ['image/jpeg', 'image/png', 'image/webp'] as const;

export interface Account {
  userId: string;
  email: string;
  displayName: string;
  avatarVersion?: string;
}

export interface SessionUser extends Account {
  permissions: string[];
}
