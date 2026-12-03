import 'multer';
import { Body, Controller, Get, Param, Post, Query, Res, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { Roles } from '@/common/decorators/roles.decorator';
import { RolesGuard } from '@/common/guards/roles.guard';
import { ALL_ROLES, INVENTORY_WRITE_ROLES, MANAGER_ROLES } from '@/common/roles';
import type { AuthenticatedUser } from '@/common/interfaces/authenticated-user';
import { ExportsService, type ExportFormat, type ExportKind } from './exports.service';
import { ImportsService, type ImportKind } from './imports.service';

@ApiTags('Import / Export')
@ApiBearerAuth()
@Controller()
@UseGuards(RolesGuard)
export class ImportsController {
  constructor(
    private readonly imports: ImportsService,
    private readonly exports: ExportsService,
  ) {}

  @Post('imports/products')
  @Roles(...MANAGER_ROLES)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024 } }))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Pratinjau atau eksekusi impor produk (XLSX/CSV)' })
  importProducts(
    @UploadedFile() file: Express.Multer.File,
    @Body() body: { confirmed?: string },
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return body.confirmed === 'true'
      ? this.imports.commit(file, 'products' as ImportKind, user.id)
      : this.imports.preview(file, 'products' as ImportKind);
  }

  @Post('imports/inventory')
  @Roles(...INVENTORY_WRITE_ROLES)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024 } }))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Pratinjau atau eksekusi impor stok' })
  importInventory(
    @UploadedFile() file: Express.Multer.File,
    @Body() body: { confirmed?: string },
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return body.confirmed === 'true'
      ? this.imports.commit(file, 'inventory' as ImportKind, user.id)
      : this.imports.preview(file, 'inventory' as ImportKind);
  }

  @Get('imports/templates')
  @Roles(...ALL_ROLES)
  templates() {
    return this.imports.templates();
  }

  @Get('imports/templates/:kind')
  @Roles(...ALL_ROLES)
  async template(@Param('kind') kind: ImportKind, @Res() res: Response) {
    const buffer = await this.imports.templateBuffer(kind);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="template-${kind}.xlsx"`);
    res.send(buffer);
  }

  @Get('exports/:kind')
  @Roles(...ALL_ROLES)
  @ApiOperation({ summary: 'Ekspor data ke CSV atau XLSX' })
  async export(
    @Param('kind') kind: ExportKind,
    @Query() query: Record<string, string>,
    @CurrentUser() user: AuthenticatedUser,
    @Res() res: Response,
  ) {
    const format = (query.format === 'xlsx' ? 'xlsx' : 'csv') as ExportFormat;
    const result = await this.exports.export(kind, format, query, user);
    res.setHeader('Content-Type', result.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
    res.send(result.buffer);
  }
}
