/**
 * @file 采集批次控制器
 * @description 提供采集批次的列表、详情、手动发起热点资讯采集与爆款内容采集、重新校验、重新生成爆款规律总结接口；采集、校验与总结异步执行，接口立即返回批次，客户端轮询状态。只做参数接收与结果返回。
 */
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common'
import { ApiAcceptedResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger'
import type { IntelCollection, PageResult } from '@knowframe/shared'
import { IdParamDto } from '@dtos/id-param.dto'
import { IntelCollectionService } from './collections/intel-collection.service'
import {
  CreateIntelCollectionRequestDto,
  CreateSocialCollectionRequestDto,
  IntelCollectionDto,
  IntelCollectionListQueryDto,
  IntelCollectionPageDto,
} from './dto/intel.dto'

@ApiTags('情报中心')
@Controller('intel-collections')
export class IntelCollectionsController {
  constructor(private readonly collectionService: IntelCollectionService) {}

  @ApiOperation({
    summary: '采集批次列表（status、kind、trigger、topicId、分页），按创建时间倒序',
  })
  @ApiOkResponse({ type: IntelCollectionPageDto })
  @Get()
  list(@Query() query: IntelCollectionListQueryDto): Promise<PageResult<IntelCollection>> {
    return this.collectionService.list(query)
  }

  @ApiOperation({
    summary:
      '手动发起热点资讯采集：异步采集后由 bot 校验并提交入库审批，轮询批次直到 status=completed 或 failed',
  })
  @ApiAcceptedResponse({ type: IntelCollectionDto })
  @HttpCode(HttpStatus.ACCEPTED)
  @Post()
  create(@Body() body: CreateIntelCollectionRequestDto): Promise<IntelCollection> {
    return this.collectionService.create(body)
  }

  @ApiOperation({
    summary:
      '手动发起爆款内容采集：Agent 按关键词、Hashtag、版位、市场与语言采集，bot 校验后按版位生成用户画像；关联的行业采集配置不存在返回 404',
  })
  @ApiAcceptedResponse({ type: IntelCollectionDto })
  @HttpCode(HttpStatus.ACCEPTED)
  @Post('social-videos')
  createSocial(@Body() body: CreateSocialCollectionRequestDto): Promise<IntelCollection> {
    return this.collectionService.createSocial(body)
  }

  @ApiOperation({ summary: '采集批次详情（含 bot 评分表与校验是否执行中）' })
  @ApiOkResponse({ type: IntelCollectionDto })
  @Get(':id')
  get(@Param() params: IdParamDto): Promise<IntelCollection> {
    return this.collectionService.get(params.id)
  }

  @ApiOperation({
    summary:
      '重新校验：只允许校验失败、提交入库审批失败或校验中断的批次，校验中或无新资料时返回 409',
  })
  @ApiAcceptedResponse({ type: IntelCollectionDto })
  @HttpCode(HttpStatus.ACCEPTED)
  @Post(':id/reviews')
  retryReview(@Param() params: IdParamDto): Promise<IntelCollection> {
    return this.collectionService.retryReview(params.id)
  }

  @ApiOperation({
    summary:
      '重新生成爆款规律总结：只允许已采集到内容的爆款内容批次，生成中或没有内容时返回 409；轮询批次直到 summaryStatus 离开 generating',
  })
  @ApiAcceptedResponse({ type: IntelCollectionDto })
  @HttpCode(HttpStatus.ACCEPTED)
  @Post(':id/summaries')
  retrySummary(@Param() params: IdParamDto): Promise<IntelCollection> {
    return this.collectionService.retrySummary(params.id)
  }
}
