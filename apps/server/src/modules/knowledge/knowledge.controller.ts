/**
 * @file 知识库控制器
 * @description 提供当前企业的知识条目列表、图谱、版本历史与语义检索接口，只做参数接收与结果返回。
 */
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common'
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger'
import type {
  KnowledgeEntry,
  KnowledgeGraph,
  KnowledgeSearchHit,
  KnowledgeVersion,
  PageResult,
} from '@knowframe/shared'
import { IdParamDto } from '@dtos/id-param.dto'
import {
  KnowledgeEntryPageDto,
  KnowledgeGraphDto,
  KnowledgeGraphQueryDto,
  KnowledgeListQueryDto,
  KnowledgeSearchHitDto,
  KnowledgeSearchRequestDto,
  KnowledgeVersionDto,
} from './dto/knowledge.dto'
import { KnowledgeService } from './knowledge.service'
import { KnowledgeSearchService } from './search/knowledge-search.service'

@ApiTags('知识库')
@Controller()
export class KnowledgeController {
  constructor(
    private readonly knowledgeService: KnowledgeService,
    private readonly searchService: KnowledgeSearchService,
  ) {}

  @ApiOperation({ summary: '当前企业的知识条目列表，省略 profileId 时范围不变' })
  @ApiOkResponse({ type: KnowledgeEntryPageDto })
  @Get('knowledge-entries')
  list(@Query() query: KnowledgeListQueryDto): Promise<PageResult<KnowledgeEntry>> {
    return this.knowledgeService.list(query)
  }

  @ApiOperation({
    summary: '当前企业的知识图谱，返回最近更新的最多 160 个条目及当前版本的图内引用',
  })
  @ApiOkResponse({ type: KnowledgeGraphDto })
  @Get('knowledge-graph')
  graph(@Query() query: KnowledgeGraphQueryDto): Promise<KnowledgeGraph> {
    return this.knowledgeService.graph(query)
  }

  @ApiOperation({ summary: '知识条目版本历史' })
  @ApiOkResponse({ type: [KnowledgeVersionDto] })
  @Get('knowledge-entries/:id/versions')
  listVersions(@Param() params: IdParamDto): Promise<KnowledgeVersion[]> {
    return this.knowledgeService.listVersions(params.id)
  }

  @ApiOperation({ summary: '仅检索当前企业的知识，返回结果与引用依据' })
  @ApiOkResponse({ type: [KnowledgeSearchHitDto] })
  @HttpCode(HttpStatus.OK)
  @Post('knowledge/search')
  search(@Body() body: KnowledgeSearchRequestDto): Promise<KnowledgeSearchHit[]> {
    return this.searchService.search(body)
  }
}
