import type { Prisma } from '@prisma/client';

export async function syncLearningProducts(tx: Prisma.TransactionClient, accountId: string, roadmapId?: string) {
  const roadmaps = await tx.learningRoadmap.findMany({
    where: { accountId, id: roadmapId },
    select: {
      subjects: { select: { id: true, title: true, quarterProduct: { select: { quarterProjectId: true, name: true } } } },
      quarterProjectLinks: {
        orderBy: [{ quarterProject: { quarterPeriod: { startDate: 'asc' } } }, { quarterProjectId: 'asc' }],
        take: 1,
        select: { quarterProjectId: true },
      },
    },
  });

  for (const { subjects, quarterProjectLinks } of roadmaps) {
    const project = quarterProjectLinks[0];
    if (!project) {
      const obsolete = subjects.filter(subject => subject.quarterProduct).map(subject => subject.id);
      if (obsolete.length) await tx.quarterProduct.deleteMany({ where: { learningSubjectId: { in: obsolete } } });
      continue;
    }
    for (const { id, title, quarterProduct } of subjects) {
      const name = `Hoàn thành môn học ${title}`;
      const quarterProjectId = project.quarterProjectId;
      if (quarterProduct?.quarterProjectId === quarterProjectId && quarterProduct.name === name) continue;
      await tx.quarterProduct.upsert({
        where: { learningSubjectId: id },
        create: { learningSubjectId: id, quarterProjectId, name, field: 'Học tập' },
        update: { quarterProjectId, name },
      });
    }
  }
}

export async function lockLearningProductChanges(tx: Prisma.TransactionClient, accountId: string) {
  await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${accountId}::uuid FOR NO KEY UPDATE`;
}
