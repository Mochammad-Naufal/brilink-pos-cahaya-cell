import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { PasswordService } from '../auth/password.service.js';
import { AccountsService } from './accounts.service.js';
import { CommissionService } from './commission.service.js';
import { CashiersService } from './cashiers.service.js';
import { ServicesService } from './services.service.js';
import { SettingsController } from './settings.controller.js';

@Module({
  imports: [AuthModule],
  controllers: [SettingsController],
  providers: [ServicesService, AccountsService, CashiersService, CommissionService, PasswordService],
})
export class SettingsModule {}
