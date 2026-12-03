import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { Roles } from '@/common/decorators/roles.decorator';
import { RolesGuard } from '@/common/guards/roles.guard';
import { ALL_ROLES } from '@/common/roles';
import type { AuthenticatedUser } from '@/common/interfaces/authenticated-user';
import { MovementsService } from './movements.service';
import { MovementQueryDto } from './dto/movement.dto';

@ApiTags('Stock Movements')
@ApiBearerAuth()
@Controller('movements')
@UseGuards(RolesGuard)
export class MovementsController {
  constructor(private readonly service: MovementsService) {}

  @Get()
  @Roles(...ALL_ROLES)
  @ApiOperation({ summary: 'Buku besar pergerakan stok (immutable)' })
  findAll(@Query() query: MovementQueryDto, @CurrentUser() user: AuthenticatedUser) {
    return this.service.findAll(query, user);
  }

  @Get(':id')
  @Roles(...ALL_ROLES)
  findOne(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.service.findOne(id, user);
  }
}
