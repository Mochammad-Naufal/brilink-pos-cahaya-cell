import { Module } from '@nestjs/common';
import { DebtsModule } from '../debts/debts.module.js';
import { FinanceModule } from '../finance/finance.module.js';
import { CashierSalaryController, OwnerSalaryController } from './salary.controller.js';
import { SalaryService } from './salary.service.js';

@Module({ imports: [DebtsModule, FinanceModule], controllers: [OwnerSalaryController, CashierSalaryController], providers: [SalaryService] })
export class SalaryModule {}
