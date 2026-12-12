/**
 * @file 后台任务动态控制器
 * @description 返回顶部通知铃铛的数据：各模块运行中的任务与最近结束的任务。只做结果返回。
 */
import { Controller, Get } from '@nestjs/common'
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger'
import type { TaskActivityFeed } from '@knowframe/shared'
import { TaskActivityFeedDto } from '../dto/home.dto'
import { TaskActivityService } from './task-activity.service'

@ApiTags('首页')
@Controller('task-activities')
export class TaskActivitiesController {
  constructor(private readonly taskActivityService: TaskActivityService) {}

  @ApiOperation({
    summary:
      '后台任务动态：采集、总结、画像、视频分析、脚本、渲染、发布与入库评估中运行中的任务，以及最近 72 小时内结束的任务',
  })
  @ApiOkResponse({ type: TaskActivityFeedDto })
  @Get()
  feed(): Promise<TaskActivityFeed> {
    return this.taskActivityService.feed()
  }
}
