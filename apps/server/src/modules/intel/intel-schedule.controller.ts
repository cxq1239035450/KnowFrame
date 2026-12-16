/**
 * @file 定时采集状态控制器
 * @description 提供定时采集的状态查询接口（总开关、时区、最早的下一次与最近一次运行时间、参与定时的配置数）；总开关与时区由环境变量配置，执行时间在各行业采集配置中设置，接口只读。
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
    summary: '定时采集状态；总开关与时区由 INTEL_SCHEDULE_* 环境变量配置，执行时间见各行业采集配置',
  })
  @ApiOkResponse({ type: IntelScheduleDto })
  @Get()
  get(): Promise<IntelSchedule> {
    return this.scheduleService.getStatus()
  }
}
