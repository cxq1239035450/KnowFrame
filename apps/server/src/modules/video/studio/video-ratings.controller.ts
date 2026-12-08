/**
 * @file 成片评分控制器
 * @description 提交 5 维度评分（同一评分人对同一成片覆盖已有评分）、评分列表与评分汇总；只做参数接收与结果返回。
 */
import { Body, Controller, Get, HttpCode, HttpStatus, Post, Query } from '@nestjs/common'
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger'
import type {
  PageResult,
  UpsertVideoRatingResult,
  VideoRating,
  VideoRatingSummary,
} from '@knowframe/shared'
import {
  UpsertVideoRatingRequestDto,
  UpsertVideoRatingResultDto,
  VideoRatingListQueryDto,
  VideoRatingPageDto,
  VideoRatingSummaryDto,
  VideoRatingSummaryQueryDto,
} from '../dto/video-studio.dto'
import { VideoRatingService } from './video-rating.service'

@ApiTags('视频工作室')
@Controller('video-ratings')
export class VideoRatingsController {
  constructor(private readonly ratingService: VideoRatingService) {}

  @ApiOperation({ summary: '评分列表，按创建时间倒序，可按成片与评分人过滤' })
  @ApiOkResponse({ type: VideoRatingPageDto })
  @Get()
  list(@Query() query: VideoRatingListQueryDto): Promise<PageResult<VideoRating>> {
    return this.ratingService.listRatings(query)
  }

  @ApiOperation({ summary: '提交评分；同一评分人再次提交会覆盖，created=false 表示覆盖' })
  @ApiOkResponse({ type: UpsertVideoRatingResultDto })
  @HttpCode(HttpStatus.OK)
  @Post()
  upsert(@Body() body: UpsertVideoRatingRequestDto): Promise<UpsertVideoRatingResult> {
    return this.ratingService.upsertRating(body)
  }

  @ApiOperation({ summary: '评分汇总：各维度均分与分布、最强与最弱维度、高频标签与近期评语' })
  @ApiOkResponse({ type: VideoRatingSummaryDto })
  @Get('summary')
  summary(@Query() query: VideoRatingSummaryQueryDto): Promise<VideoRatingSummary> {
    return this.ratingService.summary(query)
  }
}
