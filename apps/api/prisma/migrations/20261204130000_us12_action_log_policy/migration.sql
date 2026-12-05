INSERT INTO "FeaturePolicy" ("featureCode")
VALUES ('ACTION_LOG')
ON CONFLICT ("featureCode") DO NOTHING;
