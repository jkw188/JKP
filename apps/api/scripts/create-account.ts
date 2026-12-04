import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { accountUpdateSchema, emailSchema, permissionSchema, Permission } from '@jkp/contracts';
import { hashPassword } from '../src/auth/password';

const schema = z.object({
  email: emailSchema,
  password: z.string().min(12).max(256),
  displayName: accountUpdateSchema.shape.displayName,
  permissions: z.array(permissionSchema),
});

async function main() {
  const args = process.argv.slice(2);
  const [
    email, displayName, access = 'read', quarterAccess = 'none', actionAccess = 'none', taskAccess = 'none',
    blockingAccess = 'none', logAccess = 'none', pomodoroAccess = 'none', timetableAccess = 'none', projectAccess = 'none',
    learningAccess = 'none', knowledgeAccess = 'none', financeAccess = 'none', reflectionAccess = 'none',
  ] = args;
  const accessSchema = z.enum(['read', 'write', 'none']);
  const parsedAccess = accessSchema.safeParse(access);
  const parsedQuarterAccess = accessSchema.safeParse(quarterAccess);
  const parsedActionAccess = accessSchema.safeParse(actionAccess);
  const parsedTaskAccess = accessSchema.safeParse(taskAccess);
  const parsedBlockingAccess = accessSchema.safeParse(blockingAccess);
  const parsedLogAccess = accessSchema.safeParse(logAccess);
  const parsedPomodoroAccess = accessSchema.safeParse(pomodoroAccess);
  const parsedTimetableAccess = accessSchema.safeParse(timetableAccess);
  const parsedProjectAccess = accessSchema.safeParse(projectAccess);
  const parsedLearningAccess = accessSchema.safeParse(learningAccess);
  const parsedKnowledgeAccess = accessSchema.safeParse(knowledgeAccess);
  const parsedFinanceAccess = accessSchema.safeParse(financeAccess);
  const parsedReflectionAccess = accessSchema.safeParse(reflectionAccess);
  if (!parsedAccess.success || !parsedQuarterAccess.success || !parsedActionAccess.success ||
      !parsedTaskAccess.success || !parsedBlockingAccess.success || !parsedLogAccess.success ||
      !parsedPomodoroAccess.success || !parsedTimetableAccess.success || !parsedProjectAccess.success ||
      !parsedLearningAccess.success || !parsedKnowledgeAccess.success || !parsedFinanceAccess.success ||
      !parsedReflectionAccess.success || args.length > 15) {
    throw new Error('Quyền tài khoản, dự án quý, Action Plan, Task Assignment, Blocking, Action Log, Pomodoro, Thời khóa biểu, Dự án, Học tập, Knowledge Backlog, Tài chính và Nhật ký cá nhân phải là read, write hoặc none.');
  }
  const accountGrants = {
    none: [],
    read: [Permission.AccountRead],
    write: [Permission.AccountRead, Permission.AccountWrite],
  };
  const quarterGrants = {
    none: [],
    read: [Permission.QuarterProjectRead],
    write: [Permission.QuarterProjectRead, Permission.QuarterProjectWrite],
  };
  const actionGrants = {
    none: [],
    read: [Permission.ActionPlanRead],
    write: [Permission.ActionPlanRead, Permission.ActionPlanWrite],
  };
  const taskGrants = {
    none: [],
    read: [Permission.TaskAssignmentRead],
    write: [Permission.TaskAssignmentRead, Permission.TaskAssignmentWrite],
  };
  const blockingGrants = {
    none: [],
    read: [Permission.BlockingRead],
    write: [Permission.BlockingRead, Permission.BlockingWrite],
  };
  const logGrants = {
    none: [],
    read: [Permission.ActionPlanRead, Permission.ActionLogRead],
    write: [Permission.ActionPlanRead, Permission.ActionLogRead, Permission.ActionLogWrite],
  };
  const pomodoroGrants = {
    none: [],
    read: [Permission.PomodoroRead],
    write: [Permission.PomodoroRead, Permission.PomodoroWrite],
  };
  const timetableGrants = {
    none: [],
    read: [Permission.TimetableRead],
    write: [Permission.TimetableRead, Permission.TimetableWrite],
  };
  const projectGrants = {
    none: [],
    read: [Permission.ProjectRead],
    write: [Permission.ProjectRead, Permission.ProjectWrite],
  };
  const learningGrants = {
    none: [],
    read: [Permission.LearningRead],
    write: [Permission.LearningRead, Permission.LearningWrite],
  };
  const knowledgeGrants = {
    none: [],
    read: [Permission.KnowledgeRead],
    write: [Permission.KnowledgeRead, Permission.KnowledgeWrite],
  };
  const financeGrants = {
    none: [],
    read: [Permission.FinanceRead],
    write: [Permission.FinanceRead, Permission.FinanceWrite],
  };
  const reflectionGrants = {
    none: [],
    read: [Permission.ReflectionRead],
    write: [Permission.ReflectionRead, Permission.ReflectionWrite],
  };
  const input = schema.safeParse({
    email, displayName, password: process.env.JKP_NEW_ACCOUNT_PASSWORD,
    permissions: [...new Set([
      ...accountGrants[parsedAccess.data], ...quarterGrants[parsedQuarterAccess.data], ...actionGrants[parsedActionAccess.data],
      ...taskGrants[parsedTaskAccess.data], ...blockingGrants[parsedBlockingAccess.data], ...logGrants[parsedLogAccess.data],
      ...pomodoroGrants[parsedPomodoroAccess.data], ...timetableGrants[parsedTimetableAccess.data],
      ...projectGrants[parsedProjectAccess.data], ...learningGrants[parsedLearningAccess.data],
      ...knowledgeGrants[parsedKnowledgeAccess.data], ...financeGrants[parsedFinanceAccess.data],
      ...reflectionGrants[parsedReflectionAccess.data],
    ])],
  });
  if (!input.success) {
    throw new Error('Cần email hợp lệ, tên hiển thị và biến JKP_NEW_ACCOUNT_PASSWORD dài từ 12 đến 256 ký tự.');
  }

  const prisma = new PrismaClient();
  try {
    const { password, ...account } = input.data;
    const passwordHash = await hashPassword(password);
    const user = await prisma.user.create({ data: { ...account, passwordHash }, select: { email: true } });
    const granted = [
      `tài khoản ${access}`, `dự án quý ${quarterAccess}`, `Action Plan ${actionAccess}`,
      `Task Assignment ${taskAccess}`, `Blocking ${blockingAccess}`, `Action Log ${logAccess}`, `Pomodoro ${pomodoroAccess}`,
      `Thời khóa biểu ${timetableAccess}`, `Dự án ${projectAccess}`, `Học tập ${learningAccess}`, `Knowledge Backlog ${knowledgeAccess}`,
      `Tài chính ${financeAccess}`, `Nhật ký cá nhân ${reflectionAccess}`,
    ].join(', ');
    console.log(`Đã tạo ${user.email} (${granted}).`);
  } finally {
    await prisma.$disconnect();
  }
}

void main().catch(error => {
  const message = error instanceof Error ? error.message.split('\n')[0] : 'Lỗi tạo tài khoản.';
  console.error(message || 'Tạo tài khoản thất bại. Kiểm tra kết nối DB và email đã tồn tại.');
  process.exitCode = 1;
});
