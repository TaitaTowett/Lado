-- CreateEnum
CREATE TYPE "CommerceOrderStatus" AS ENUM ('PAYMENT_PENDING', 'PAYMENT_REVIEW', 'PAID', 'FULFILLING', 'COMPLETED', 'PAYMENT_FAILED', 'FULFILLMENT_FAILED');

-- CreateTable
CREATE TABLE "DailyFxRate" (
    "id" UUID NOT NULL,
    "baseCurrency" CHAR(3) NOT NULL,
    "quoteCurrency" CHAR(3) NOT NULL,
    "rate" DECIMAL(14,6) NOT NULL,
    "source" VARCHAR(120) NOT NULL,
    "rateDate" DATE NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DailyFxRate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommerceQuote" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "domainName" VARCHAR(253) NOT NULL,
    "providerCostUsd" DECIMAL(12,4) NOT NULL,
    "ladoFeeUsd" DECIMAL(12,4) NOT NULL,
    "fxRate" DECIMAL(14,6) NOT NULL,
    "fxRateDate" DATE NOT NULL,
    "fxRateSource" VARCHAR(120) NOT NULL,
    "amountKes" INTEGER NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CommerceQuote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommerceOrder" (
    "id" UUID NOT NULL,
    "quoteId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "status" "CommerceOrderStatus" NOT NULL DEFAULT 'PAYMENT_PENDING',
    "phoneNumber" VARCHAR(16) NOT NULL,
    "encryptedRegistrantData" TEXT NOT NULL,
    "amountKes" INTEGER NOT NULL,
    "mpesaCheckoutRequestId" VARCHAR(80),
    "mpesaMerchantRequestId" VARCHAR(80),
    "mpesaReceipt" VARCHAR(32),
    "providerOrderId" VARCHAR(80),
    "failureReason" VARCHAR(500),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "paidAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "CommerceOrder_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DailyFxRate_rateDate_idx" ON "DailyFxRate"("rateDate");

-- CreateIndex
CREATE UNIQUE INDEX "DailyFxRate_baseCurrency_quoteCurrency_rateDate_key" ON "DailyFxRate"("baseCurrency", "quoteCurrency", "rateDate");

-- CreateIndex
CREATE INDEX "CommerceQuote_userId_createdAt_idx" ON "CommerceQuote"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "CommerceQuote_organizationId_createdAt_idx" ON "CommerceQuote"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "CommerceQuote_expiresAt_idx" ON "CommerceQuote"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "CommerceOrder_quoteId_key" ON "CommerceOrder"("quoteId");

-- CreateIndex
CREATE UNIQUE INDEX "CommerceOrder_mpesaCheckoutRequestId_key" ON "CommerceOrder"("mpesaCheckoutRequestId");

-- CreateIndex
CREATE INDEX "CommerceOrder_userId_createdAt_idx" ON "CommerceOrder"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "CommerceOrder_organizationId_createdAt_idx" ON "CommerceOrder"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "CommerceOrder_status_createdAt_idx" ON "CommerceOrder"("status", "createdAt");

-- AddForeignKey
ALTER TABLE "CommerceQuote" ADD CONSTRAINT "CommerceQuote_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommerceQuote" ADD CONSTRAINT "CommerceQuote_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommerceOrder" ADD CONSTRAINT "CommerceOrder_quoteId_fkey" FOREIGN KEY ("quoteId") REFERENCES "CommerceQuote"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommerceOrder" ADD CONSTRAINT "CommerceOrder_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommerceOrder" ADD CONSTRAINT "CommerceOrder_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
