import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module.js';
import { OperationsModule } from './operations/operations.module.js';
import { SettingsModule } from './settings/settings.module.js';
import { ConfigModule } from './config/config.module.js';
import { DatabaseModule } from './database/database.module.js';
import { HealthController } from './health/health.controller.js';

@Module({
  imports: [ConfigModule, DatabaseModule, AuthModule, SettingsModule, OperationsModule],
  controllers: [HealthController],
})
export class AppModule {}
