/**
 * @file 审核经验控制器
 * @description 查询审核经验整理概况（上次完成整理后新增的问题数与自动整理阈值）与整理记录，接收手动整理请求；整理异步执行，客户端轮询概况或记录直到完成。归纳出的经验进入入库审批，通过后才用于写脚本。
 */
import { Controller, Get, HttpCode, HttpStatus, Post, Query } from '@nestjs/common'
import { ApiAcceptedResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger'
import type {
  VideoReviewLessonOverview,
  VideoReviewLessonRun,
  VideoReviewLessonRunPage,
} from '@knowframe/shared'
import {
  VideoReviewLessonOverviewDto,
  VideoReviewLessonRunDto,
  VideoReviewLessonRunPageDto,
  VideoReviewLessonRunQueryDto,
} from '../dto/video-review-lesson.dto'
import { VideoReviewLessonService } from './video-review-lesson.service'

@ApiTags('视频工作室')
@Controller('video-review-lessons')
export class VideoReviewLessonsController {
  constructor(private readonly lessons: VideoReviewLessonService) {}

  @ApiOperation({
    summary: '审核经验整理概况：上次完成整理后新增的中、高严重度问题数、自动整理阈值与最近一次整理',
  })
  @ApiOkResponse({ type: VideoReviewLessonOverviewDto })
  @Get('overview')
  overview(): Promise<VideoReviewLessonOverview> {
    return this.lessons.overview()
  }

  @ApiOperation({ summary: '审核经验整理记录，按创建时间倒序' })
  @ApiOkResponse({ type: VideoReviewLessonRunPageDto })
  @Get('runs')
  list(@Query() query: VideoReviewLessonRunQueryDto): Promise<VideoReviewLessonRunPage> {
    return this.lessons.list(query)
  }

  @ApiOperation({
    summary:
      '立即整理审核经验：归纳上次整理后新增的问题并提交入库审批；已有整理进行中或新增问题不足时返回 409',
  })
  @ApiAcceptedResponse({ type: VideoReviewLessonRunDto })
  @HttpCode(HttpStatus.ACCEPTED)
  @Post('runs')
  create(): Promise<VideoReviewLessonRun> {
    return this.lessons.createManual()
  }
}
