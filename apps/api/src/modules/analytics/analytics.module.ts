import { Module } from '@nestjs/common';
import { InventoryModule } from '@/modules/inventory/inventory.module';
import { AnalyticsConfig } from './analytics.config';
import { AnalyticsController } from './analytics.controller';
import { AnalyticsService } from './analytics.service';

@Module({
  imports: [InventoryModule],
  controllers: [AnalyticsController],
  providers: [AnalyticsService, AnalyticsConfig],
  exports: [AnalyticsService, AnalyticsConfig],
})
export class AnalyticsModule {}
