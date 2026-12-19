DROP TABLE IF EXISTS "TimetableRequest";
DROP TABLE IF EXISTS "TimetableItem";

UPDATE "User"
SET "permissions" = array_remove(array_remove("permissions", 'timetable:read'), 'timetable:write')
WHERE "permissions" @> ARRAY['timetable:read']::text[]
   OR "permissions" @> ARRAY['timetable:write']::text[];
