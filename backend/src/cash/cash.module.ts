import { Module } from '@nestjs/common';
import { CashController, CashierReconciliationController } from './cash.controller.js';
import { CashService } from './cash.service.js';

@Module({ controllers: [CashController, CashierReconciliationController], providers: [CashService] })
export class CashModule {}
