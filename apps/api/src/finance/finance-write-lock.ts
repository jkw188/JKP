import type { Prisma } from '@prisma/client';

// Serialize writes that validate against the tracking date, even before a tracking row exists.
export async function lockFinanceAccount(db: Prisma.TransactionClient, accountId: string) {
  await db.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${accountId}::uuid FOR NO KEY UPDATE`;
}
