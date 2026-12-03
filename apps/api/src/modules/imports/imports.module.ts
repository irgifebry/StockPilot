import { Module } from '@nestjs/common';
import { InventoryModule } from '@/modules/inventory/inventory.module';
import { MovementsModule } from '@/modules/movements/movements.module';
import { ProductsModule } from '@/modules/products/products.module';
import { PurchaseOrdersModule } from '@/modules/purchase-orders/purchase-orders.module';
import { SuppliersModule } from '@/modules/suppliers/suppliers.module';
import { ExportsService } from './exports.service';
import { ImportsController } from './imports.controller';
import { ImportsService } from './imports.service';

@Module({
  imports: [InventoryModule, MovementsModule, ProductsModule, PurchaseOrdersModule, SuppliersModule],
  controllers: [ImportsController],
  providers: [ImportsService, ExportsService],
  exports: [ImportsService, ExportsService],
})
export class ImportsModule {}
