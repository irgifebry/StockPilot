import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { Roles } from '@/common/decorators/roles.decorator';
import { RolesGuard } from '@/common/guards/roles.guard';
import { ADMIN_ROLES, ALL_ROLES, MANAGER_ROLES } from '@/common/roles';
import type { AuthenticatedUser } from '@/common/interfaces/authenticated-user';
import { BranchesService } from './branches.service';
import { AssignUsersDto, BranchQueryDto, CreateBranchDto, UpdateBranchDto } from './dto/branch.dto';

@ApiTags('Branches')
@ApiBearerAuth()
@Controller('branches')
@UseGuards(RolesGuard)
export class BranchesController {
  constructor(private readonly service: BranchesService) {}

  @Get()
  @Roles(...ALL_ROLES)
  @ApiOperation({ summary: 'Daftar cabang yang diizinkan untuk pengguna' })
  findAll(@Query() query: BranchQueryDto, @CurrentUser() user: AuthenticatedUser) {
    return this.service.findAll(query, user);
  }

  @Get('options')
  @Roles(...ALL_ROLES)
  options(@CurrentUser() user: AuthenticatedUser) {
    return this.service.options(user);
  }

  @Get(':id')
  @Roles(...ALL_ROLES)
  findOne(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.service.findOne(id, user);
  }

  @Post()
  @Roles(...ADMIN_ROLES)
  create(@Body() dto: CreateBranchDto) {
    return this.service.create(dto);
  }

  @Patch(':id')
  @Roles(...ADMIN_ROLES)
  update(@Param('id') id: string, @Body() dto: UpdateBranchDto) {
    return this.service.update(id, dto);
  }

  @Put(':id/users')
  @Roles(...ADMIN_ROLES)
  assignUsers(@Param('id') id: string, @Body() dto: AssignUsersDto) {
    return this.service.assignUsers(id, dto);
  }

  @Delete(':id')
  @Roles(...ADMIN_ROLES)
  archive(@Param('id') id: string) {
    return this.service.archive(id);
  }
}
