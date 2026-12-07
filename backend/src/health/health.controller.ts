import { Controller, Get } from '@nestjs/common';

@Controller('health')
export class HealthController {
  @Get()
  check() {
    return {
      status: 'ok',
      service: 'brilink-pos-api',
      time: new Date().toISOString(),
    };
  }
}
