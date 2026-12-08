/**
 * @file 每日定时采集控制器
 * @description 提供每日定时采集的状态查询接口（是否开启、cron 与时区、下次与最近一次运行时间、参与的监控对象数）；开关与时间由环境变量配置，接口只读。
 */
import { Controller, Get } from '@nestjs/common'
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger'
import type { IntelSchedule } from '@knowframe/shared'
import { IntelScheduleDto } from './dto/intel.dto'
import { IntelScheduleService } from './schedule/intel-schedule.service'

@ApiTags('情报中心')
@Controller('intel-schedule')
export class IntelScheduleController {
  constructor(private readonly scheduleService: IntelScheduleService) {}

  @ApiOperation({
    summary: '每日定时采集状态；开关、cron 与时区由 INTEL_SCHEDULE_* 环境变量配置',
  })
  @ApiOkResponse({ type: IntelScheduleDto })
  @Get()
  get(): Promise<IntelSchedule> {
    return this.scheduleService.getStatus()
  }
}
