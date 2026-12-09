import { Module } from '@nestjs/common';
import { OperationsController } from './operations.controller.js';
import { ShiftsService } from './shifts.service.js';
import { TransactionsService } from './transactions.service.js';

@Module({
  controllers: [OperationsController],
  providers: [ShiftsService, TransactionsService],
})
export class OperationsModule {}
