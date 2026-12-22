import { Body, Controller, Get, HttpCode, Inject, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { Roles } from '../auth/auth.decorators.js';
import type { AuthedRequest } from '../auth/auth.guard.js';
import type { Actor } from '../settings/services.service.js';
import { type CloseShiftDto, type CreateTransactionDto, closeShiftSchema, openShiftSchema, type OpenShiftDto, createTransactionSchema } from './operations.schemas.js';
import { ScheduleService } from '../schedule/schedule.service.js';
import { ShiftsService } from './shifts.service.js';
import { TransactionsService } from './transactions.service.js';

const actorOf = (req: Request): Actor & { outletId: string | null } => {
  const auth = (req as AuthedRequest).auth!; // dijamin ada oleh AuthGuard pada endpoint non-publik
  return { userId: auth.userId, businessId: auth.businessId, outletId: auth.outletId, ip: req.ip };
};

/** Operasional harian khusus Kasir. */
@Roles('CASHIER')
@Controller('cashier')
export class OperationsController {
  constructor(
    @Inject(ShiftsService) private readonly shifts: ShiftsService,
    @Inject(TransactionsService) private readonly transactions: TransactionsService,
    @Inject(ScheduleService) private readonly schedule: ScheduleService,
  ) {}

  @Get('schedule')
  mySchedule(@Req() req: Request) {
    return this.schedule.mySchedule(actorOf(req).userId);
  }

  @Get('calendar')
  myCalendar(@Query('month') month: string | undefined, @Req() req: Request) {
    return this.schedule.myCalendar(actorOf(req).userId, month ?? '');
  }

  @Get('attendance')
  myAttendance(@Query('days') days: string | undefined, @Req() req: Request) {
    return this.schedule.myAttendance(actorOf(req).userId, days ? Number(days) : 30);
  }

  @Get('shift')
  currentShift(@Req() req: Request) {
    return this.shifts.current(actorOf(req).userId);
  }
  @Get('shift/opening-preview')
  openingPreview(@Req() req: Request) {
    return this.shifts.openingPreview(actorOf(req));
  }
  @Post('shift/open')
  @HttpCode(201)
  openShift(@Req() req: Request, @Body({ schema: openShiftSchema }) body: OpenShiftDto) {
    return this.shifts.open(actorOf(req), body);
  }
  @Get('shift/closing-preview')
  closingPreview(@Req() req: Request) {
    return this.shifts.closingPreview(actorOf(req).userId);
  }
  @Post('shift/close')
  @HttpCode(200)
  closeShift(@Body({ schema: closeShiftSchema }) body: CloseShiftDto, @Req() req: Request) {
    return this.shifts.close(actorOf(req), body);
  }

  @Get('accounts-flow')
  accountsFlow(@Req() req: Request) {
    return this.shifts.accountsFlow(actorOf(req));
  }

  @Get('options')
  options(@Req() req: Request) {
    return this.transactions.options(actorOf(req));
  }
  @Post('transactions')
  @HttpCode(201)
  createTransaction(@Body({ schema: createTransactionSchema }) body: CreateTransactionDto, @Req() req: Request) {
    return this.transactions.create(actorOf(req), body);
  }
  @Get('history')
  history(@Query('date') date: string | undefined, @Req() req: Request) {
    return this.transactions.history(actorOf(req), date || undefined);
  }
  @Get('transactions')
  myTransactions(@Query('limit') limit: string | undefined, @Req() req: Request) {
    return this.transactions.mine(actorOf(req), limit ? Number(limit) || 50 : 50);
  }
}
