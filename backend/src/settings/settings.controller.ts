import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Patch, Post, Put, Req } from '@nestjs/common';
import type { Request } from 'express';
import { Roles } from '../auth/auth.decorators.js';
import type { AuthedRequest } from '../auth/auth.guard.js';
import { AccountsService } from './accounts.service.js';
import { CashiersService } from './cashiers.service.js';
import { CommissionService } from './commission.service.js';
import { ServicesService, type Actor } from './services.service.js';
import {
  type CreateAccountDto,
  type CreateCashierDto,
  type CreateServiceDto,
  type FeeTiersDto,
  type UpdateAccountDto,
  type UpdateCashierDto,
  type UpdateServiceDto,
  createAccountSchema,
  createCashierSchema,
  createServiceSchema,
  feeTiersSchema,
  updateAccountSchema,
  updateCashierSchema,
  updateServiceSchema,
  deleteCashierSchema,
  settleCommissionSchema,
  type SettleCommissionDto,
  type DeleteCashierDto,
} from './settings.schemas.js';

const actorOf = (req: Request): Actor => {
  const auth = (req as AuthedRequest).auth!; // dijamin ada oleh AuthGuard pada endpoint non-publik
  return { userId: auth.userId, businessId: auth.businessId, ip: req.ip };
};

/** Seluruh pengaturan master data khusus Owner. */
@Roles('OWNER')
@Controller('settings')
export class SettingsController {
  constructor(
    @Inject(ServicesService) private readonly services: ServicesService,
    @Inject(AccountsService) private readonly accounts: AccountsService,
    @Inject(CashiersService) private readonly cashiers: CashiersService,
    @Inject(CommissionService) private readonly commission: CommissionService,
  ) {}

  // ── Komisi fee dalam BRI (menunggu cair) ──
  @Get('commission')
  commissionOverview(@Req() req: Request) {
    return this.commission.overview(actorOf(req).businessId);
  }
  @Post('commission/settle')
  settleCommission(@Body({ schema: settleCommissionSchema }) body: SettleCommissionDto, @Req() req: Request) {
    return this.commission.settle(actorOf(req), body);
  }

  // ── Layanan & fee ──
  @Get('services')
  listServices(@Req() req: Request) {
    return this.services.list(actorOf(req).businessId);
  }
  @Post('services')
  createService(@Body({ schema: createServiceSchema }) body: CreateServiceDto, @Req() req: Request) {
    return this.services.create(actorOf(req), body);
  }
  @Patch('services/:id')
  updateService(@Param('id') id: string, @Body({ schema: updateServiceSchema }) body: UpdateServiceDto, @Req() req: Request) {
    return this.services.update(actorOf(req), id, body);
  }
  @Put('services/:id/fee-tiers')
  replaceTiers(@Param('id') id: string, @Body({ schema: feeTiersSchema }) body: FeeTiersDto, @Req() req: Request) {
    return this.services.replaceTiers(actorOf(req), id, body.tiers);
  }

  // ── Rekening & kas ──
  @Get('accounts')
  listAccounts(@Req() req: Request) {
    return this.accounts.list(actorOf(req).businessId);
  }
  @Post('accounts')
  createAccount(@Body({ schema: createAccountSchema }) body: CreateAccountDto, @Req() req: Request) {
    return this.accounts.create(actorOf(req), body);
  }
  @Patch('accounts/:id')
  updateAccount(@Param('id') id: string, @Body({ schema: updateAccountSchema }) body: UpdateAccountDto, @Req() req: Request) {
    return this.accounts.update(actorOf(req), id, body);
  }

  // ── Akun kasir ──
  @Get('cashiers')
  listCashiers(@Req() req: Request) {
    return this.cashiers.list(actorOf(req).businessId);
  }
  @Post('cashiers')
  createCashier(@Body({ schema: createCashierSchema }) body: CreateCashierDto, @Req() req: Request) {
    return this.cashiers.create(actorOf(req), body);
  }
  @Patch('cashiers/:id')
  updateCashier(@Param('id') id: string, @Body({ schema: updateCashierSchema }) body: UpdateCashierDto, @Req() req: Request) {
    return this.cashiers.update(actorOf(req), id, body);
  }
  @Delete('cashiers/:id')
  deleteCashier(@Param('id') id: string, @Body({ schema: deleteCashierSchema }) body: DeleteCashierDto, @Req() req: Request) {
    return this.cashiers.remove(actorOf(req), id, body.confirmUsername);
  }
  @Post('cashiers/:id/reset-password')
  @HttpCode(200)
  resetCashierPassword(@Param('id') id: string, @Req() req: Request) {
    return this.cashiers.resetPassword(actorOf(req), id);
  }
}
