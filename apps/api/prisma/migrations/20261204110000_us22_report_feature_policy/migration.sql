CREATE TYPE "FeatureCode" AS ENUM ('ACTION_LOG');
CREATE TYPE "FeatureState" AS ENUM ('ENABLED', 'LOCKED', 'DISABLED');

CREATE TABLE "FeaturePolicy" (
    "featureCode" "FeatureCode" NOT NULL,
    "state" "FeatureState" NOT NULL DEFAULT 'ENABLED',
    CONSTRAINT "FeaturePolicy_pkey" PRIMARY KEY ("featureCode")
);
