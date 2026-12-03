import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { Roles } from '@/common/decorators/roles.decorator';
import { RolesGuard } from '@/common/guards/roles.guard';
import { ALL_ROLES } from '@/common/roles';
import type { AuthenticatedUser } from '@/common/interfaces/authenticated-user';
import { AnalyticsConfig } from './analytics.config';
import { AnalyticsService } from './analytics.service';
import { AnalyticsQueryDto, MovementAnalysisQueryDto, ReorderQueryDto } from './dto/analytics.dto';

@ApiTags('Analytics')
@ApiBearerAuth()
@Controller('analytics')
@UseGuards(RolesGuard)
export class AnalyticsController {
  constructor(
    private readonly service: AnalyticsService,
    private readonly config: AnalyticsConfig,
  ) {}

  @Get('config')
  @Roles(...ALL_ROLES)
  @ApiOperation({ summary: 'Aturan klasifikasi dan formula yang digunakan' })
  configInfo() {
    return this.config.rules();
  }

  @Get('dashboard')
  @Roles(...ALL_ROLES)
  @ApiOperation({ summary: 'KPI dan grafik dashboard dari data nyata' })
  dashboard(@Query() query: AnalyticsQueryDto, @CurrentUser() user: AuthenticatedUser) {
    return this.service.dashboard(query, user);
  }

  @Get('fast-moving')
  @Roles(...ALL_ROLES)
  fastMoving(@Query() query: MovementAnalysisQueryDto, @CurrentUser() user: AuthenticatedUser) {
    return this.service.movementAnalysis(query, user);
  }

  @Get('slow-moving')
  @Roles(...ALL_ROLES)
  slowMoving(@Query() query: MovementAnalysisQueryDto, @CurrentUser() user: AuthenticatedUser) {
    return this.service.movementAnalysis(query, user);
  }

  @Get('reorder-recommendations')
  @Roles(...ALL_ROLES)
  @ApiOperation({ summary: 'Rekomendasi reorder berdasarkan riwayat dan kebijakan' })
  reorder(@Query() query: ReorderQueryDto, @CurrentUser() user: AuthenticatedUser) {
    return this.service.reorderRecommendations(query, user);
  }

  @Get('branch-comparison')
  @Roles(...ALL_ROLES)
  branchComparison(@Query() query: AnalyticsQueryDto, @CurrentUser() user: AuthenticatedUser) {
    return this.service.branchComparison(query, user);
  }
}
