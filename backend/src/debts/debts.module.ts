import { Module } from '@nestjs/common';
import { CashierDebtsController, OwnerDebtsController } from './debts.controller.js';
import { DebtsService } from './debts.service.js';

@Module({ controllers: [OwnerDebtsController, CashierDebtsController], providers: [DebtsService], exports: [DebtsService] })
export class DebtsModule {}
