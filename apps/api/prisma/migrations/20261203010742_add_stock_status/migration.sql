-- CreateEnum
CREATE TYPE "StockStatus" AS ENUM ('IN_STOCK', 'LOW_STOCK', 'OUT_OF_STOCK');

-- AlterTable
ALTER TABLE "StockBalance" ADD COLUMN     "stockStatus" "StockStatus" NOT NULL DEFAULT 'OUT_OF_STOCK';

-- CreateIndex
CREATE INDEX "StockBalance_stockStatus_idx" ON "StockBalance"("stockStatus");
