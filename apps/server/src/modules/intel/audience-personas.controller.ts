/**
 * @file 用户画像控制器
 * @description 提供分版位用户画像的列表（默认每个行业采集配置 × 版位 × 市场 × 语言的最新版本）、详情与重新生成接口；画像由 Agent 根据爆款内容的评论与互动推断，重新生成异步执行，接口立即返回 generating 的新版本，客户端轮询状态。只做参数接收与结果返回。
 */
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common'
import { ApiAcceptedResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger'
import type { AudiencePersona, PageResult } from '@knowframe/shared'
import { IdParamDto } from '@dtos/id-param.dto'
import {
  AudiencePersonaDto,
  AudiencePersonaListQueryDto,
  AudiencePersonaPageDto,
  CreateAudiencePersonaRequestDto,
} from './dto/intel.dto'
import { AudiencePersonaService } from './personas/audience-persona.service'

@ApiTags('情报中心')
@Controller('audience-personas')
export class AudiencePersonasController {
  constructor(private readonly personaService: AudiencePersonaService) {}

  @ApiOperation({
    summary:
      '用户画像列表（topicId、placement、platform、market、language、latest、分页）；latest=false 返回全部历史版本',
  })
  @ApiOkResponse({ type: AudiencePersonaPageDto })
  @Get()
  list(@Query() query: AudiencePersonaListQueryDto): Promise<PageResult<AudiencePersona>> {
    return this.personaService.list(query)
  }

  @ApiOperation({
    summary:
      '重新生成用户画像：按该版位（及行业采集配置、市场、语言）已采集的内容生成新版本，轮询直到 status=completed 或 failed；没有内容或已在生成中返回 409',
  })
  @ApiAcceptedResponse({ type: AudiencePersonaDto })
  @HttpCode(HttpStatus.ACCEPTED)
  @Post()
  regenerate(@Body() body: CreateAudiencePersonaRequestDto): Promise<AudiencePersona> {
    return this.personaService.regenerate(body)
  }

  @ApiOperation({ summary: '用户画像详情（推断结果、依据内容与局限）' })
  @ApiOkResponse({ type: AudiencePersonaDto })
  @Get(':id')
  get(@Param() params: IdParamDto): Promise<AudiencePersona> {
    return this.personaService.get(params.id)
  }
}
