import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { Roles } from '@/common/decorators/roles.decorator';
import { RolesGuard } from '@/common/guards/roles.guard';
import { ALL_ROLES, MANAGER_ROLES, PURCHASING_ROLES } from '@/common/roles';
import type { AuthenticatedUser } from '@/common/interfaces/authenticated-user';
import { SuppliersService } from './suppliers.service';
import { CreateSupplierDto, PriceHistoryDto, SupplierProductDto, SupplierQueryDto, UpdateSupplierDto } from './dto/supplier.dto';

@ApiTags('Suppliers')
@ApiBearerAuth()
@Controller('suppliers')
@UseGuards(RolesGuard)
export class SuppliersController {
  constructor(private readonly service: SuppliersService) {}

  @Get()
  @Roles(...ALL_ROLES)
  findAll(@Query() query: SupplierQueryDto) {
    return this.service.findAll(query);
  }

  @Get('options')
  @Roles(...MANAGER_ROLES)
  options() {
    return this.service.findOptions();
  }

  @Get('compare/:productId')
  @Roles(...PURCHASING_ROLES)
  @ApiOperation({ summary: 'Perbandingan harga supplier untuk satu produk' })
  compare(@Param('productId') productId: string) {
    return this.service.compare(productId);
  }

  @Get(':id')
  @Roles(...ALL_ROLES)
  findOne(@Param('id') id: string) {
    return this.service.findOne(id);
  }

  @Post()
  @Roles(...PURCHASING_ROLES)
  create(@Body() dto: CreateSupplierDto) {
    return this.service.create(dto);
  }

  @Patch(':id')
  @Roles(...PURCHASING_ROLES)
  update(@Param('id') id: string, @Body() dto: UpdateSupplierDto) {
    return this.service.update(id, dto);
  }

  @Put(':id/products')
  @Roles(...PURCHASING_ROLES)
  upsertProduct(@Param('id') id: string, @Body() dto: SupplierProductDto, @CurrentUser() user: AuthenticatedUser) {
    return this.service.upsertProduct(id, dto, user.id);
  }

  @Get(':id/products/:productId/price-history')
  @Roles(...PURCHASING_ROLES)
  priceHistory(@Param('id') id: string, @Param('productId') productId: string) {
    return this.service.priceHistory(id, productId);
  }

  @Post(':id/products/:productId/price-history')
  @Roles(...PURCHASING_ROLES)
  recordPrice(
    @Param('id') id: string,
    @Param('productId') productId: string,
    @Body() dto: PriceHistoryDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.recordPrice(id, productId, dto, user.id);
  }

  @Delete(':id')
  @Roles(...PURCHASING_ROLES)
  archive(@Param('id') id: string) {
    return this.service.archive(id);
  }
}
