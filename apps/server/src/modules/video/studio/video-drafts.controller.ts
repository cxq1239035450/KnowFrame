/**
 * @file 草稿与历史版本控制器
 * @description 手动保存生成任务的草稿，查询、查看与恢复草稿历史版本。只改草稿，不提交审核或生成。
 */
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Put, Query } from '@nestjs/common'
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger'
import type {
  PageResult,
  VideoDraftRevision,
  VideoDraftRevisionDetail,
  VideoGeneration,
} from '@knowframe/shared'
import { IdParamDto } from '@dtos/id-param.dto'
import {
  RestoreVideoDraftRequestDto,
  SaveVideoDraftRequestDto,
  VideoDraftRevisionDetailDto,
  VideoDraftRevisionListQueryDto,
  VideoDraftRevisionPageDto,
  VideoDraftRevisionParamDto,
} from '../dto/video-draft.dto'
import { VideoGenerationDto } from '../dto/video-studio.dto'
import { VideoDraftService } from './video-draft.service'

@ApiTags('视频工作室')
@Controller('video-generations')
export class VideoDraftsController {
  constructor(private readonly drafts: VideoDraftService) {}

  @ApiOperation({
    summary:
      '保存脚本、分镜、提示词与镜头生成设置，不提交审核；草稿版本号不一致时返回 409 DRAFT_REVISION_CONFLICT',
  })
  @ApiOkResponse({ type: VideoGenerationDto })
  @Put(':id/draft')
  save(@Param() params: IdParamDto, @Body() body: SaveVideoDraftRequestDto): Promise<VideoGeneration> {
    return this.drafts.save(params.id, body)
  }

  @ApiOperation({ summary: '草稿历史版本列表，按版本号倒序，只保留最近 50 个' })
  @ApiOkResponse({ type: VideoDraftRevisionPageDto })
  @Get(':id/draft-revisions')
  listRevisions(
    @Param() params: IdParamDto,
    @Query() query: VideoDraftRevisionListQueryDto,
  ): Promise<PageResult<VideoDraftRevision>> {
    return this.drafts.listRevisions(params.id, query)
  }

  @ApiOperation({ summary: '草稿历史版本详情（含快照），用于对比' })
  @ApiOkResponse({ type: VideoDraftRevisionDetailDto })
  @Get(':id/draft-revisions/:revision')
  getRevision(@Param() params: VideoDraftRevisionParamDto): Promise<VideoDraftRevisionDetail> {
    return this.drafts.getRevision(params.id, params.revision)
  }

  @ApiOperation({
    summary: '把历史版本复制为新的当前草稿，不删除任何版本；恢复后需要重新审核',
  })
  @ApiOkResponse({ type: VideoGenerationDto })
  @HttpCode(HttpStatus.OK)
  @Post(':id/draft-revisions/:revision/restorations')
  restore(
    @Param() params: VideoDraftRevisionParamDto,
    @Body() body: RestoreVideoDraftRequestDto,
  ): Promise<VideoGeneration> {
    return this.drafts.restore(params.id, params.revision, body)
  }
}
