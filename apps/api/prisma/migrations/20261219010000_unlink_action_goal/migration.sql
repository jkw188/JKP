-- Remove direct relationship between Action and ActionGoal (Action links only to ActionField)
ALTER TABLE "Action" DROP CONSTRAINT IF EXISTS "Action_accountId_fieldId_goalId_fkey";
DROP INDEX IF EXISTS "Action_accountId_fieldId_goalId_idx";
ALTER TABLE "Action" DROP COLUMN IF EXISTS "goalId";

CREATE INDEX "Action_accountId_fieldId_idx" ON "Action"("accountId", "fieldId");
