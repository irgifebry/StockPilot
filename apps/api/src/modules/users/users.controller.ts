import { Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { Roles } from '@/common/decorators/roles.decorator';
import { RolesGuard } from '@/common/guards/roles.guard';
import { ADMIN_ROLES, ALL_ROLES, MANAGER_ROLES } from '@/common/roles';
import type { AuthenticatedUser } from '@/common/interfaces/authenticated-user';
import { UsersService } from './users.service';
import { CreateUserDto, UpdateUserDto, UserQueryDto } from './dto/user.dto';

@ApiTags('Users')
@ApiBearerAuth()
@Controller('users')
@UseGuards(RolesGuard)
export class UsersController {
  constructor(private readonly service: UsersService) {}

  @Get()
  @Roles(...ALL_ROLES)
  @ApiOperation({ summary: 'Daftar pengguna sesuai cakupan cabang' })
  findAll(@Query() query: UserQueryDto, @CurrentUser() user: AuthenticatedUser) {
    return this.service.findAll(query, user);
  }

  @Get('options')
  @Roles(...MANAGER_ROLES)
  options() {
    return this.service.findOptions();
  }

  @Get(':id')
  @Roles(...MANAGER_ROLES)
  findOne(@Param('id') id: string) {
    return this.service.findOne(id);
  }

  @Post()
  @Roles(...ADMIN_ROLES)
  create(@Body() dto: CreateUserDto) {
    return this.service.create(dto);
  }

  @Patch(':id')
  @Roles(...ADMIN_ROLES)
  update(@Param('id') id: string, @Body() dto: UpdateUserDto) {
    return this.service.update(id, dto);
  }

  @Delete(':id')
  @Roles(...ADMIN_ROLES)
  deactivate(@Param('id') id: string) {
    return this.service.deactivate(id);
  }
}
