import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { Roles } from '@/common/decorators/roles.decorator';
import { RolesGuard } from '@/common/guards/roles.guard';
import { ALL_ROLES, INVENTORY_WRITE_ROLES } from '@/common/roles';
import type { AuthenticatedUser } from '@/common/interfaces/authenticated-user';
import { InventoryService } from './inventory.service';
import { InventoryQueryDto, StockAdjustmentDto, StockOpnameDto, ValuationQueryDto } from './dto/inventory.dto';

@ApiTags('Inventory')
@ApiBearerAuth()
@Controller('inventory')
@UseGuards(RolesGuard)
export class InventoryController {
  constructor(private readonly service: InventoryService) {}

  @Get()
  @Roles(...ALL_ROLES)
  @ApiOperation({ summary: 'Ringkasan stok per produk dan cabang' })
  findAll(@Query() query: InventoryQueryDto, @CurrentUser() user: AuthenticatedUser) {
    return this.service.findAll(query, user);
  }

  @Get('valuation')
  @Roles(...ALL_ROLES)
  @ApiOperation({ summary: 'Valuasi stok per cabang' })
  valuation(@Query() query: ValuationQueryDto, @CurrentUser() user: AuthenticatedUser) {
    return this.service.valuation(query, user);
  }

  @Get(':branchId/:productId')
  @Roles(...ALL_ROLES)
  findOne(@Param('branchId') branchId: string, @Param('productId') productId: string, @CurrentUser() user: AuthenticatedUser) {
    return this.service.findOne(branchId, productId, user);
  }

  @Get(':branchId')
  @Roles(...ALL_ROLES)
  findByBranch(@Param('branchId') branchId: string, @Query() query: InventoryQueryDto, @CurrentUser() user: AuthenticatedUser) {
    return this.service.findAll({ ...query, branchId }, user);
  }

  @Post('adjustments')
  @Roles(...INVENTORY_WRITE_ROLES)
  @ApiOperation({ summary: 'Penyesuaian stok dengan pencatatan ledger' })
  adjust(@Body() dto: StockAdjustmentDto, @CurrentUser() user: AuthenticatedUser) {
    return this.service.adjustStock(dto, user);
  }

  @Post('opname')
  @Roles(...INVENTORY_WRITE_ROLES)
  @ApiOperation({ summary: 'Stock opname multi-produk dalam satu transaksi' })
  opname(@Body() dto: StockOpnameDto, @CurrentUser() user: AuthenticatedUser) {
    return this.service.stockOpname(dto, user);
  }
}
