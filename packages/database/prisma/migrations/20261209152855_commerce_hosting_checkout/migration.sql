/*
  Warnings:

  - Added the required column `productName` to the `CommerceQuote` table without a default value. This is not possible if the table is not empty.
  - Added the required column `productType` to the `CommerceQuote` table without a default value. This is not possible if the table is not empty.

*/
-- CreateEnum
CREATE TYPE "CommerceProductType" AS ENUM ('DOMAIN', 'HOSTING');

-- AlterTable
ALTER TABLE "CommerceOrder" ALTER COLUMN "encryptedRegistrantData" DROP NOT NULL;

-- AlterTable
ALTER TABLE "CommerceQuote" ADD COLUMN     "productData" JSONB,
ADD COLUMN     "productName" VARCHAR(253) NOT NULL,
ADD COLUMN     "productType" "CommerceProductType" NOT NULL,
ALTER COLUMN "domainName" DROP NOT NULL;
