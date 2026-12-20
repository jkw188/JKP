-- Ensure every existing account has default SHORT_BREAK and LONG_BREAK blocks
INSERT INTO "BLOCK" ("id", "accountId", "code", "name", "description")
SELECT
    gen_random_uuid(),
    u."id",
    d.code,
    CASE
        WHEN EXISTS (SELECT 1 FROM "BLOCK" b WHERE b."accountId" = u."id" AND b."name" = d.name)
            THEN d.name || ' (Pomodoro)'
        ELSE d.name
    END,
    d.description
FROM "User" u
CROSS JOIN (
    VALUES
        ('SHORT_BREAK', 'Nghỉ ngắn', 'Khối mặc định cho phiên nghỉ ngắn Pomodoro'),
        ('LONG_BREAK', 'Nghỉ dài', 'Khối mặc định cho phiên nghỉ dài Pomodoro')
) AS d(code, name, description)
WHERE NOT EXISTS (
    SELECT 1 FROM "BLOCK" b WHERE b."accountId" = u."id" AND b."code" = d.code
);

-- Link existing SHORT_BREAK and LONG_BREAK Pomodoro sessions to their default blocks
INSERT INTO "PomodoroSessionBlock" ("accountId", "sessionId", "blockId", "position")
SELECT p."accountId", p."id", b."id", 0
FROM "PomodoroSession" p
JOIN "BLOCK" b
  ON b."accountId" = p."accountId"
 AND b."code" = p."type"::TEXT
WHERE p."type" IN ('SHORT_BREAK', 'LONG_BREAK')
ON CONFLICT DO NOTHING;
