-- Last time an open tab reported presence for the running session; null until the first report.
ALTER TABLE "PomodoroSession" ADD COLUMN "heartbeatAt" TIMESTAMPTZ(3);
