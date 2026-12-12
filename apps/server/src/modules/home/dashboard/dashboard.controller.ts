/**
 * @file 首页看板控制器
 * @description 返回当前企业的首页看板，汇总各模块核心数字、待处理事项、最近动态与用户时区下的近 7 天趋势。只做参数接收与结果返回。
 */
import { Controller, Get, Query } from '@nestjs/common'
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger'
import type { Dashboard } from '@knowframe/shared'
import { DashboardDto, DashboardQueryDto } from '../dto/home.dto'
import { DashboardService } from './dashboard.service'

@ApiTags('首页')
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @ApiOperation({
    summary:
      '当前企业首页看板，汇总各模块核心数字、待处理事项、最近动态与近 7 天趋势（按 timeZone 分天）',
  })
  @ApiOkResponse({ type: DashboardDto })
  @Get()
  get(@Query() query: DashboardQueryDto): Promise<Dashboard> {
    return this.dashboardService.get(query.timeZone)
  }
}
