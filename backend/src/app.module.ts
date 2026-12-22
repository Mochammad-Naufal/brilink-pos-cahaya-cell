import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module.js';
import { CashModule } from './cash/cash.module.js';
import { DebtsModule } from './debts/debts.module.js';
import { SalaryModule } from './salary/salary.module.js';
import { RecountModule } from './recount/recount.module.js';
import { FinanceModule } from './finance/finance.module.js';
import { OperationsModule } from './operations/operations.module.js';
import { OwnerModule } from './owner/owner.module.js';
import { ScheduleModule } from './schedule/schedule.module.js';
import { SettingsModule } from './settings/settings.module.js';
import { ConfigModule } from './config/config.module.js';
import { DatabaseModule } from './database/database.module.js';
import { HealthController } from './health/health.controller.js';

@Module({
  imports: [ConfigModule, DatabaseModule, AuthModule, SettingsModule, OperationsModule, OwnerModule, ScheduleModule, FinanceModule, CashModule, RecountModule, DebtsModule, SalaryModule],
  controllers: [HealthController],
})
export class AppModule {}
