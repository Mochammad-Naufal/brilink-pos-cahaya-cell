import { Body, Controller, Get, HttpCode, Inject, Param, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { Roles } from '../auth/auth.decorators.js';
import type { AuthedRequest } from '../auth/auth.guard.js';
import type { Actor } from '../settings/services.service.js';
import { type RespondDto, respondSchema, type ReverseSettlementDto, reverseSettlementSchema, type SalaryPlanDto, salaryPlanSchema, type SettleDto, settleSchema } from './debts.schemas.js';
import { DebtsService } from './debts.service.js';

const actorOf = (req: Request): Actor => {
  const auth = (req as AuthedRequest).auth!;
  return { userId: auth.userId, businessId: auth.businessId, ip: req.ip };
};

@Roles('OWNER')
@Controller('owner')
export class OwnerDebtsController {
  constructor(@Inject(DebtsService) private readonly debts: DebtsService) {}

  @Get('cashiers/:id/debts')
  list(@Param('id') id: string, @Req() req: Request) {
    return this.debts.forOwner(actorOf(req), id);
  }
  @Post('debts/:id/settlements')
  @HttpCode(201)
  settle(@Param('id') id: string, @Body({ schema: settleSchema }) body: SettleDto, @Req() req: Request) {
    return this.debts.settle(actorOf(req), id, body);
  }
  @Post('debts/:id/salary-plan')
  @HttpCode(200)
  salaryPlan(@Param('id') id: string, @Body({ schema: salaryPlanSchema }) body: SalaryPlanDto, @Req() req: Request) {
    return this.debts.planSalary(actorOf(req), id, body);
  }
  @Post('debt-settlements/:id/reverse')
  @HttpCode(200)
  reverse(@Param('id') id: string, @Body({ schema: reverseSettlementSchema }) body: ReverseSettlementDto, @Req() req: Request) {
    return this.debts.reverse(actorOf(req), id, body);
  }
}

@Roles('CASHIER')
@Controller('cashier/debts')
export class CashierDebtsController {
  constructor(@Inject(DebtsService) private readonly debts: DebtsService) {}

  @Get()
  mine(@Req() req: Request) {
    return this.debts.mine(actorOf(req));
  }
  @Post(':id/respond')
  @HttpCode(200)
  respond(@Param('id') id: string, @Body({ schema: respondSchema }) body: RespondDto, @Req() req: Request) {
    return this.debts.respond(actorOf(req), id, body);
  }
}
