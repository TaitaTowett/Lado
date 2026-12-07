CREATE TYPE "InfrastructureProvider" AS ENUM ('CLOUDFLARE');

CREATE TABLE "AgentToken" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "secretHash" VARCHAR(64) NOT NULL,
    "scopes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "lastUsedAt" TIMESTAMP(3),

    CONSTRAINT "AgentToken_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ProviderConnection" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "provider" "InfrastructureProvider" NOT NULL,
    "accountId" VARCHAR(32) NOT NULL,
    "encryptedToken" TEXT NOT NULL,
    "encryptionIv" VARCHAR(32) NOT NULL,
    "encryptionAuthTag" VARCHAR(32) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProviderConnection_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AgentToken_secretHash_key" ON "AgentToken"("secretHash");
CREATE INDEX "AgentToken_userId_createdAt_idx" ON "AgentToken"("userId", "createdAt");
CREATE UNIQUE INDEX "ProviderConnection_organizationId_provider_key" ON "ProviderConnection"("organizationId", "provider");
CREATE INDEX "ProviderConnection_organizationId_idx" ON "ProviderConnection"("organizationId");

ALTER TABLE "AgentToken" ADD CONSTRAINT "AgentToken_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProviderConnection" ADD CONSTRAINT "ProviderConnection_organizationId_fkey"
    FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
