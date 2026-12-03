import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { Roles } from '@/common/decorators/roles.decorator';
import { RolesGuard } from '@/common/guards/roles.guard';
import { ALL_ROLES, INVENTORY_WRITE_ROLES, MANAGER_ROLES } from '@/common/roles';
import type { AuthenticatedUser } from '@/common/interfaces/authenticated-user';
import { TransfersService } from './transfers.service';
import { CreateTransferDto, ReceiveTransferDto, TransferQueryDto, UpdateTransferDto } from './dto/transfer.dto';

@ApiTags('Stock Transfers')
@ApiBearerAuth()
@Controller('transfers')
@UseGuards(RolesGuard)
export class TransfersController {
  constructor(private readonly service: TransfersService) {}

  @Get()
  @Roles(...ALL_ROLES)
  findAll(@Query() query: TransferQueryDto, @CurrentUser() user: AuthenticatedUser) {
    return this.service.findAll(query, user);
  }

  @Get(':id')
  @Roles(...ALL_ROLES)
  findOne(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.service.findOne(id, user);
  }

  @Post()
  @Roles(...INVENTORY_WRITE_ROLES)
  create(@Body() dto: CreateTransferDto, @CurrentUser() user: AuthenticatedUser) {
    return this.service.create(dto, user);
  }

  @Patch(':id')
  @Roles(...MANAGER_ROLES)
  update(@Param('id') id: string, @Body() dto: UpdateTransferDto, @CurrentUser() user: AuthenticatedUser) {
    return this.service.updateDraft(id, dto, user);
  }

  @Post(':id/submit')
  @Roles(...INVENTORY_WRITE_ROLES)
  submit(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.service.changeStatus(id, 'PENDING_APPROVAL', user);
  }

  @Post(':id/approve')
  @Roles(...MANAGER_ROLES)
  approve(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.service.changeStatus(id, 'PENDING_APPROVAL', user, { approved: true });
  }

  @Post(':id/dispatch')
  @Roles(...INVENTORY_WRITE_ROLES)
  @ApiOperation({ summary: 'Kirim transfer dan kurangi stok cabang asal' })
  dispatch(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.service.dispatch(id, user);
  }

  @Post(':id/receive')
  @Roles(...INVENTORY_WRITE_ROLES)
  @ApiOperation({ summary: 'Terima transfer (mendukung penerimaan sebagian)' })
  receive(@Param('id') id: string, @Body() dto: ReceiveTransferDto, @CurrentUser() user: AuthenticatedUser) {
    return this.service.receive(id, dto, user);
  }

  @Post(':id/cancel')
  @Roles(...MANAGER_ROLES)
  cancel(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.service.changeStatus(id, 'CANCELLED', user);
  }
}
