import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { Roles } from '../auth/auth.decorators.js';
import type { AuthedRequest } from '../auth/auth.guard.js';
import { appError } from '../common/app-error.js';
import type { Actor } from '../settings/services.service.js';
import { type DecideRecountDto, decideRecountSchema, phaseSchema, type RequestRecountDto, requestRecountSchema, type SubmitRecountDto, submitRecountSchema } from './recount.schemas.js';
import { RecountService } from './recount.service.js';

const actorOf = (req: Request): Actor => {
  const auth = (req as AuthedRequest).auth!;
  return { userId: auth.userId, businessId: auth.businessId, ip: req.ip };
};

@Roles('OWNER')
@Controller('owner')
export class OwnerRecountController {
  constructor(@Inject(RecountService) private readonly recounts: RecountService) {}

  @Get('shifts/:id/variance')
  investigate(@Param('id') id: string, @Query('phase') phase: string, @Req() req: Request) {
    const p = phaseSchema.safeParse(phase ?? 'CLOSING');
    if (!p.success) throw appError(400, 'VALIDATION_ERROR', 'Pilih selisih saat buka atau tutup shift.');
    return this.recounts.investigate(actorOf(req), id, p.data);
  }
  @Post('shifts/:id/recount')
  @HttpCode(201)
  request(@Param('id') id: string, @Body({ schema: requestRecountSchema }) body: RequestRecountDto, @Req() req: Request) {
    return this.recounts.request(actorOf(req), id, body);
  }
  @Post('recounts/:id/cancel')
  @HttpCode(200)
  cancel(@Param('id') id: string, @Req() req: Request) {
    return this.recounts.cancel(actorOf(req), id);
  }
  @Post('recounts/:id/decide')
  @HttpCode(200)
  decide(@Param('id') id: string, @Body({ schema: decideRecountSchema }) body: DecideRecountDto, @Req() req: Request) {
    return this.recounts.decide(actorOf(req), id, body);
  }
}

@Roles('CASHIER')
@Controller('cashier/recount')
export class CashierRecountController {
  constructor(@Inject(RecountService) private readonly recounts: RecountService) {}

  @Get()
  mine(@Req() req: Request) {
    return this.recounts.mine(actorOf(req));
  }
  @Post(':id')
  @HttpCode(200)
  submit(@Param('id') id: string, @Body({ schema: submitRecountSchema }) body: SubmitRecountDto, @Req() req: Request) {
    return this.recounts.submit(actorOf(req), id, body);
  }
}
