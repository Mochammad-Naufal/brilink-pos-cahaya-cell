import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Patch, Post, Put, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { Roles } from '../auth/auth.decorators.js';
import type { AuthedRequest } from '../auth/auth.guard.js';
import { appError } from '../common/app-error.js';
import type { Actor } from '../settings/services.service.js';
import {
  type AdHocDto, type CreateAssignmentsDto, type CreateDayOffsDto, type CreateTemplateDto, type ScheduleRange, type SetPhotoDto, type UpdateTemplateDto,
  adHocSchema, createAssignmentsSchema, createDayOffsSchema, createTemplateSchema, scheduleRangeSchema, setPhotoSchema, updateTemplateSchema,
} from './schedule.schemas.js';
import { ScheduleService } from './schedule.service.js';

const actorOf = (req: Request): Actor => {
  const auth = (req as AuthedRequest).auth!;
  return { userId: auth.userId, businessId: auth.businessId, ip: req.ip };
};
/** Posisi awal halaman riwayat; nilai aneh dianggap 0. */
const parseOffset = (v?: string) => Math.min(Math.max(Number.parseInt(v ?? '0', 10) || 0, 0), 100_000);
const parseRange = (query: Record<string, unknown>): ScheduleRange => {
  const r = scheduleRangeSchema.safeParse(query);
  if (!r.success) throw appError(400, 'VALIDATION_ERROR', r.error.issues[0]?.message ?? 'Parameter tidak valid.');
  return r.data;
};

/** Jadwal shift dan rekap absensi: khusus Owner. */
@Roles('OWNER')
@Controller('owner')
export class ScheduleController {
  constructor(@Inject(ScheduleService) private readonly schedule: ScheduleService) {}

  @Get('shift-templates')
  templates(@Req() req: Request) {
    return this.schedule.listTemplates(actorOf(req));
  }
  @Post('shift-templates')
  @HttpCode(201)
  createTemplate(@Body({ schema: createTemplateSchema }) body: CreateTemplateDto, @Req() req: Request) {
    return this.schedule.createTemplate(actorOf(req), body);
  }
  @Patch('shift-templates/:id')
  @HttpCode(200)
  updateTemplate(@Param('id') id: string, @Body({ schema: updateTemplateSchema }) body: UpdateTemplateDto, @Req() req: Request) {
    return this.schedule.updateTemplate(actorOf(req), id, body);
  }

  @Get('schedule')
  list(@Query() query: Record<string, unknown>, @Req() req: Request) {
    return this.schedule.schedule(actorOf(req), parseRange(query));
  }
  @Post('schedule/assignments')
  @HttpCode(201)
  assign(@Body({ schema: createAssignmentsSchema }) body: CreateAssignmentsDto, @Req() req: Request) {
    return this.schedule.createAssignments(actorOf(req), body);
  }
  @Post('schedule/ad-hoc')
  @HttpCode(201)
  adHoc(@Body({ schema: adHocSchema }) body: AdHocDto, @Req() req: Request) {
    return this.schedule.createAdHoc(actorOf(req), body);
  }
  @Delete('schedule/assignments/:id')
  @HttpCode(200)
  cancel(@Param('id') id: string, @Req() req: Request) {
    return this.schedule.cancelAssignment(actorOf(req), id);
  }

  @Get('cashiers-overview')
  cashiersOverview(@Req() req: Request) {
    return this.schedule.cashiersOverview(actorOf(req));
  }

  @Get('cashiers/:id/shifts')
  cashierShifts(@Param('id') id: string, @Query('offset') offset: string | undefined, @Req() req: Request) {
    return this.schedule.cashierShifts(actorOf(req), id, parseOffset(offset));
  }

  @Put('cashiers/:id/photo')
  setPhoto(@Param('id') id: string, @Body({ schema: setPhotoSchema }) body: SetPhotoDto, @Req() req: Request) {
    return this.schedule.setCashierPhoto(actorOf(req), id, body.image);
  }
  @Delete('cashiers/:id/photo')
  @HttpCode(200)
  deletePhoto(@Param('id') id: string, @Req() req: Request) {
    return this.schedule.deleteCashierPhoto(actorOf(req), id);
  }

  @Get('day-offs')
  dayOffs(@Query() query: Record<string, unknown>, @Req() req: Request) {
    return this.schedule.listDayOffs(actorOf(req), parseRange(query));
  }
  @Post('day-offs')
  @HttpCode(201)
  createDayOffs(@Body({ schema: createDayOffsSchema }) body: CreateDayOffsDto, @Req() req: Request) {
    return this.schedule.createDayOffs(actorOf(req), body);
  }
  @Delete('day-offs/:id')
  @HttpCode(200)
  deleteDayOff(@Param('id') id: string, @Req() req: Request) {
    return this.schedule.deleteDayOff(actorOf(req), id);
  }

  @Get('attendance')
  attendance(@Query() query: Record<string, unknown>, @Req() req: Request) {
    return this.schedule.attendance(actorOf(req), parseRange(query));
  }
}
