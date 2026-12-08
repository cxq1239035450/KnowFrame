/**
 * @file 视频发布控制器
 * @description 成片发布到社媒平台：提交发布（一次可选多个投放位置，异步执行，客户端轮询发布记录）、重新发布、发布记录列表（筛选与按播放 / 互动率排序）、数据汇总、详情、单条数据趋势与手动同步数据。只做参数接收与结果返回。
 */
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common'
import { ApiAcceptedResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger'
import type {
  CreateVideoPublicationsResult,
  PageResult,
  SyncVideoPublicationMetricsResult,
  VideoPublication,
  VideoPublicationStats,
  VideoPublicationTrend,
} from '@knowframe/shared'
import { IdParamDto } from '@dtos/id-param.dto'
import {
  CreateVideoPublicationsRequestDto,
  CreateVideoPublicationsResultDto,
  SyncVideoPublicationMetricsRequestDto,
  SyncVideoPublicationMetricsResultDto,
  VideoPublicationDto,
  VideoPublicationListQueryDto,
  VideoPublicationPageDto,
  VideoPublicationStatsDto,
  VideoPublicationStatsQueryDto,
  VideoPublicationTrendDto,
} from '../dto/video-publication.dto'
import { VideoPublicationService } from './video-publication.service'

@ApiTags('视频发布')
@Controller('video-publications')
export class VideoPublicationsController {
  constructor(private readonly publicationService: VideoPublicationService) {}

  @ApiOperation({
    summary: '发布记录列表，可按平台、投放位置、状态、成片筛选，按最近提交、播放或互动率排序',
  })
  @ApiOkResponse({ type: VideoPublicationPageDto })
  @Get()
  list(@Query() query: VideoPublicationListQueryDto): Promise<PageResult<VideoPublication>> {
    return this.publicationService.list(query)
  }

  @ApiOperation({
    summary: '发布数据汇总（按与列表相同的筛选条件），数据只统计已发布且同步过的记录',
  })
  @ApiOkResponse({ type: VideoPublicationStatsDto })
  @Get('stats')
  stats(@Query() query: VideoPublicationStatsQueryDto): Promise<VideoPublicationStats> {
    return this.publicationService.stats(query)
  }

  @ApiOperation({
    summary:
      '把成片发布到一个或多个投放位置；每个投放位置一条发布记录，已发布或发布中的保持不变，失败或中断的重新发布。轮询发布记录直到 status=published 或 failed',
  })
  @ApiAcceptedResponse({ type: CreateVideoPublicationsResultDto })
  @HttpCode(HttpStatus.ACCEPTED)
  @Post()
  create(@Body() body: CreateVideoPublicationsRequestDto): Promise<CreateVideoPublicationsResult> {
    return this.publicationService.create(body)
  }

  @ApiOperation({
    summary: '同步已发布记录的数据；不传 ids 时同步全部，staleOnly 只同步超过 10 分钟未更新的',
  })
  @ApiOkResponse({ type: SyncVideoPublicationMetricsResultDto })
  @HttpCode(HttpStatus.OK)
  @Post('metrics-syncs')
  syncMetrics(
    @Body() body: SyncVideoPublicationMetricsRequestDto,
  ): Promise<SyncVideoPublicationMetricsResult> {
    return this.publicationService.syncMetrics(body)
  }

  @ApiOperation({ summary: '发布记录详情（含最近一次同步的数据、是否发布中与是否中断）' })
  @ApiOkResponse({ type: VideoPublicationDto })
  @Get(':id')
  get(@Param() params: IdParamDto): Promise<VideoPublication> {
    return this.publicationService.get(params.id)
  }

  @ApiOperation({ summary: '单条发布的数据趋势：每次同步一个点，按时间正序，最多返回最近 200 个' })
  @ApiOkResponse({ type: VideoPublicationTrendDto })
  @Get(':id/trend')
  trend(@Param() params: IdParamDto): Promise<VideoPublicationTrend> {
    return this.publicationService.trend(params.id)
  }

  @ApiOperation({ summary: '重新发布失败或中断的记录；已发布或发布中时返回 409' })
  @ApiAcceptedResponse({ type: VideoPublicationDto })
  @HttpCode(HttpStatus.ACCEPTED)
  @Post(':id/retries')
  retry(@Param() params: IdParamDto): Promise<VideoPublication> {
    return this.publicationService.retry(params.id)
  }
}
