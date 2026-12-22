import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Patch, Put, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { Roles } from '../auth/auth.decorators.js';
import type { AuthedRequest } from '../auth/auth.guard.js';
import { appError } from '../common/app-error.js';
import type { Actor } from '../settings/services.service.js';
import { OwnerService } from './owner.service.js';
import { setPhotoSchema, type SetPhotoDto } from '../schedule/schedule.schemas.js';
import { type RangeQuery, type ReviewShiftDto, rangeQuerySchema, reviewShiftSchema } from './owner.schemas.js';

const actorOf = (req: Request): Actor => {
  const auth = (req as AuthedRequest).auth!;
  return { userId: auth.userId, businessId: auth.businessId, ip: req.ip };
};
const parseRange = (query: Record<string, unknown>): RangeQuery => {
  const r = rangeQuerySchema.safeParse(query);
  if (!r.success) throw appError(400, 'VALIDATION_ERROR', r.error.issues[0]?.message ?? 'Parameter tidak valid.');
  return r.data;
};

/** Pemantauan dan laporan khusus Owner. */
@Roles('OWNER')
@Controller('owner')
export class OwnerController {
  constructor(@Inject(OwnerService) private readonly owner: OwnerService) {}

  @Get('profile')
  profile(@Req() req: Request) {
    return this.owner.profile(actorOf(req));
  }
  @Put('profile/photo')
  setPhoto(@Body({ schema: setPhotoSchema }) body: SetPhotoDto, @Req() req: Request) {
    return this.owner.setPhoto(actorOf(req), body.image);
  }
  @Delete('profile/photo')
  deletePhoto(@Req() req: Request) {
    return this.owner.deletePhoto(actorOf(req));
  }

  @Get('overview')
  overview(@Query() query: Record<string, unknown>, @Req() req: Request) {
    return this.owner.overview(actorOf(req), parseRange(query));
  }
  @Get('cashflow')
  cashflow(@Query() query: Record<string, unknown>, @Req() req: Request) {
    return this.owner.cashflow(actorOf(req), parseRange(query));
  }
  @Get('transactions')
  transactions(@Query() query: Record<string, unknown>, @Req() req: Request) {
    return this.owner.transactions(actorOf(req), parseRange(query));
  }
  @Get('shifts')
  shifts(@Query() query: Record<string, unknown>, @Req() req: Request) {
    return this.owner.shifts(actorOf(req), parseRange(query));
  }
  @Get('mutations')
  mutations(@Query() query: Record<string, unknown>, @Req() req: Request) {
    return this.owner.mutations(actorOf(req), parseRange(query));
  }
  @Get('attention')
  attention(@Query() query: Record<string, unknown>, @Req() req: Request) {
    return this.owner.attention(actorOf(req), parseRange(query).outletId ?? null);
  }
  @Get('cashiers/:id/record')
  cashierRecord(@Param('id') id: string, @Query() query: Record<string, unknown>, @Req() req: Request) {
    return this.owner.cashierRecord(actorOf(req), id, parseRange(query));
  }
  @Get('cashiers/:id/variances')
  cashierVariances(@Param('id') id: string, @Query('offset') offset: string | undefined, @Req() req: Request) {
    return this.owner.cashierVariances(actorOf(req), id, Math.min(Math.max(Number.parseInt(offset ?? '0', 10) || 0, 0), 100_000));
  }
  /** Tinjauan selisih yang ditemukan saat buka shift. */
  @Patch('shifts/:id/opening-review')
  @HttpCode(200)
  reviewOpening(@Param('id') id: string, @Body({ schema: reviewShiftSchema }) body: ReviewShiftDto, @Req() req: Request) {
    return this.owner.reviewShift(actorOf(req), id, body, 'OPENING');
  }

  @Patch('shifts/:id/review')
  @HttpCode(200)
  review(@Param('id') id: string, @Body({ schema: reviewShiftSchema }) body: ReviewShiftDto, @Req() req: Request) {
    return this.owner.reviewShift(actorOf(req), id, body);
  }
}
