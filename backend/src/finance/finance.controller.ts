import { Body, Controller, Get, HttpCode, Inject, Param, Patch, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { Roles } from '../auth/auth.decorators.js';
import type { AuthedRequest } from '../auth/auth.guard.js';
import { appError } from '../common/app-error.js';
import type { Actor } from '../settings/services.service.js';
import {
  type CreateCategoryDto, type CreateEntryDto, type ReverseEntryDto, type UpdateCategoryDto,
  createCategorySchema, createEntrySchema, periodQuerySchema, reverseEntrySchema, updateCategorySchema,
} from './finance.schemas.js';
import { FinanceService } from './finance.service.js';

const actorOf = (req: Request): Actor => {
  const auth = (req as AuthedRequest).auth!;
  return { userId: auth.userId, businessId: auth.businessId, ip: req.ip };
};
const parsePeriod = (query: Record<string, unknown>) => {
  const r = periodQuerySchema.safeParse(query);
  if (!r.success) throw appError(400, 'VALIDATION_ERROR', r.error.issues[0]?.message ?? 'Parameter tidak valid.');
  return r.data;
};

/** Pemasukan, pengeluaran, kategori, dan laporan keuangan. Khusus Owner. */
@Roles('OWNER')
@Controller('finance')
export class FinanceController {
  constructor(@Inject(FinanceService) private readonly finance: FinanceService) {}

  @Get('categories')
  categories(@Req() req: Request) {
    return this.finance.listCategories(actorOf(req).businessId);
  }
  @Post('categories')
  createCategory(@Body({ schema: createCategorySchema }) body: CreateCategoryDto, @Req() req: Request) {
    return this.finance.createCategory(actorOf(req), body);
  }
  @Patch('categories/:id')
  updateCategory(@Param('id') id: string, @Body({ schema: updateCategorySchema }) body: UpdateCategoryDto, @Req() req: Request) {
    return this.finance.updateCategory(actorOf(req), id, body);
  }

  @Get('entries')
  entries(@Query() query: Record<string, unknown>, @Req() req: Request) {
    return this.finance.listEntries(actorOf(req).businessId, parsePeriod(query));
  }
  @Post('entries')
  createEntry(@Body({ schema: createEntrySchema }) body: CreateEntryDto, @Req() req: Request) {
    return this.finance.createEntry(actorOf(req), body);
  }
  @Post('entries/:id/reverse')
  @HttpCode(200)
  reverseEntry(@Param('id') id: string, @Body({ schema: reverseEntrySchema }) body: ReverseEntryDto, @Req() req: Request) {
    return this.finance.reverseEntry(actorOf(req), id, body);
  }

  @Get('report')
  report(@Query() query: Record<string, unknown>, @Req() req: Request) {
    const q = parsePeriod(query);
    return this.finance.report(actorOf(req).businessId, q);
  }
}
