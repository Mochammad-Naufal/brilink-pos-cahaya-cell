import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { Roles } from '../auth/auth.decorators.js';
import type { AuthedRequest } from '../auth/auth.guard.js';
import type { Actor } from '../settings/services.service.js';
import {
  type CreateSafeDto, type CreateTransferDto, type GrantPermitDto, type ReviewDto, type SubmitReconciliationDto,
  createSafeSchema, createTransferSchema, grantPermitSchema, reviewSchema, submitReconciliationSchema,
} from './cash.schemas.js';
import { CashService } from './cash.service.js';

const actorOf = (req: Request): Actor => {
  const auth = (req as AuthedRequest).auth!; // dijamin ada oleh AuthGuard pada endpoint non-publik
  return { userId: auth.userId, businessId: auth.businessId, ip: req.ip };
};

/** Brankas, pemindahan dana, izin, dan pencocokan saldo global versi Owner. */
@Roles('OWNER')
@Controller('cash')
export class CashController {
  constructor(@Inject(CashService) private readonly cash: CashService) {}

  @Get('overview')
  overview(@Req() req: Request) {
    return this.cash.overview(actorOf(req).businessId);
  }

  @Post('safe')
  @HttpCode(201)
  createSafe(@Body({ schema: createSafeSchema }) body: CreateSafeDto, @Req() req: Request) {
    return this.cash.createSafe(actorOf(req), body);
  }

  @Get('transfers')
  transfers(@Req() req: Request) {
    return this.cash.listTransfers(actorOf(req).businessId);
  }
  @Post('transfers')
  @HttpCode(201)
  transfer(@Body({ schema: createTransferSchema }) body: CreateTransferDto, @Req() req: Request) {
    return this.cash.transfer(actorOf(req), body);
  }

  @Post('permits')
  @HttpCode(201)
  grantPermit(@Body({ schema: grantPermitSchema }) body: GrantPermitDto, @Req() req: Request) {
    return this.cash.grantPermit(actorOf(req), body);
  }
  @Post('permits/:id/revoke')
  @HttpCode(200)
  revokePermit(@Param('id') id: string, @Req() req: Request) {
    return this.cash.revokePermit(actorOf(req), id);
  }

  @Get('reconciliation/preview')
  preview(@Req() req: Request) {
    return this.cash.preview(actorOf(req), 'OWNER');
  }
  @Get('reconciliations')
  list(@Query('limit') limit: string | undefined, @Req() req: Request) {
    return this.cash.list(actorOf(req).businessId, Math.min(Math.max(Number(limit) || 30, 1), 100));
  }
  @Get('reconciliations/:id')
  detail(@Param('id') id: string, @Req() req: Request) {
    return this.cash.detail(actorOf(req).businessId, id);
  }
  @Post('reconciliations')
  @HttpCode(201)
  async submit(@Body({ schema: submitReconciliationSchema }) body: SubmitReconciliationDto, @Req() req: Request) {
    const actor = actorOf(req);
    const id = await this.cash.submit(actor, 'OWNER', body);
    return this.cash.detail(actor.businessId, id);
  }
  @Post('reconciliations/:id/approve')
  @HttpCode(200)
  approve(@Param('id') id: string, @Body({ schema: reviewSchema }) body: ReviewDto, @Req() req: Request) {
    return this.cash.approve(actorOf(req), id, body);
  }
  @Post('reconciliations/:id/dismiss')
  @HttpCode(200)
  dismiss(@Param('id') id: string, @Body({ schema: reviewSchema }) body: ReviewDto, @Req() req: Request) {
    return this.cash.dismiss(actorOf(req), id, body);
  }
}

/** Pencocokan saldo global versi kasir: hanya bila Owner memberi izin. Kasir tidak melihat saldo buku. */
@Roles('CASHIER')
@Controller('cashier/reconciliation')
export class CashierReconciliationController {
  constructor(@Inject(CashService) private readonly cash: CashService) {}

  @Get('status')
  async status(@Req() req: Request) {
    return { permit: await this.cash.activePermit(actorOf(req).userId) };
  }
  @Get('preview')
  preview(@Req() req: Request) {
    return this.cash.preview(actorOf(req), 'CASHIER');
  }
  @Post()
  @HttpCode(201)
  async submit(@Body({ schema: submitReconciliationSchema }) body: SubmitReconciliationDto, @Req() req: Request) {
    const id = await this.cash.submit(actorOf(req), 'CASHIER', body);
    return { id, submitted: true };
  }
}
