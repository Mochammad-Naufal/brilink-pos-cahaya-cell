import { Body, Controller, Get, HttpCode, Inject, Param, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { Roles } from '../auth/auth.decorators.js';
import type { AuthedRequest } from '../auth/auth.guard.js';
import type { Actor } from '../settings/services.service.js';
import { type CorrectSalaryDto, correctSalarySchema, type PaySalaryDto, paySalarySchema, type ReverseSalaryDto, reverseSalarySchema, type SeenSalaryDto, seenSalarySchema, type SetRateDto, setRateSchema } from './salary.schemas.js';
import { SalaryService } from './salary.service.js';

const actorOf = (req: Request): Actor => {
  const auth = (req as AuthedRequest).auth!;
  return { userId: auth.userId, businessId: auth.businessId, ip: req.ip };
};

@Roles('OWNER')
@Controller('owner')
export class OwnerSalaryController {
  constructor(@Inject(SalaryService) private readonly salary: SalaryService) {}

  @Get('cashiers/:id/salary')
  get(@Param('id') id: string, @Req() req: Request) {
    return this.salary.forOwner(actorOf(req), id);
  }
  @Post('cashiers/:id/salary/rates')
  @HttpCode(201)
  setRate(@Param('id') id: string, @Body({ schema: setRateSchema }) body: SetRateDto, @Req() req: Request) {
    return this.salary.setRate(actorOf(req), id, body);
  }
  @Post('cashiers/:id/salary/payments')
  @HttpCode(201)
  pay(@Param('id') id: string, @Body({ schema: paySalarySchema }) body: PaySalaryDto, @Req() req: Request) {
    return this.salary.pay(actorOf(req), id, body);
  }
  @Post('salary-payments/:id/reverse')
  @HttpCode(200)
  reverse(@Param('id') id: string, @Body({ schema: reverseSalarySchema }) body: ReverseSalaryDto, @Req() req: Request) {
    return this.salary.reverse(actorOf(req), id, body);
  }
  @Post('salary-payments/:id/corrections')
  @HttpCode(201)
  correct(@Param('id') id: string, @Body({ schema: correctSalarySchema }) body: CorrectSalaryDto, @Req() req: Request) {
    return this.salary.correct(actorOf(req), id, body);
  }
}

@Roles('CASHIER')
@Controller('cashier/salary')
export class CashierSalaryController {
  constructor(@Inject(SalaryService) private readonly salary: SalaryService) {}

  @Get()
  mine(@Req() req: Request) {
    return this.salary.mine(actorOf(req));
  }
  @Get('changes')
  changes(@Req() req: Request) {
    return this.salary.changes(actorOf(req));
  }
  @Post('seen')
  @HttpCode(200)
  seen(@Body({ schema: seenSalarySchema }) body: SeenSalaryDto, @Req() req: Request) {
    return this.salary.markSeen(actorOf(req), body.ids);
  }
}
