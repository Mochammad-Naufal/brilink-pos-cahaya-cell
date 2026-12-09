import { Module } from '@nestjs/common';
import { OperationsController } from './operations.controller.js';
import { ScheduleModule } from '../schedule/schedule.module.js';
import { ShiftSweeper } from './shift-sweeper.js';
import { ShiftsService } from './shifts.service.js';
import { TransactionsService } from './transactions.service.js';

@Module({
  imports: [ScheduleModule],
  controllers: [OperationsController],
  providers: [ShiftsService, TransactionsService, ShiftSweeper],
})
export class OperationsModule {}
