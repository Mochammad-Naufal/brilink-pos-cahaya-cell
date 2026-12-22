import { Module } from '@nestjs/common';
import { CashierRecountController, OwnerRecountController } from './recount.controller.js';
import { RecountService } from './recount.service.js';

@Module({ controllers: [OwnerRecountController, CashierRecountController], providers: [RecountService] })
export class RecountModule {}
