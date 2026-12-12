/**
 * @file 入库审批控制器
 * @description 提供入库候选的列表、状态统计、详情、人工审批与重新评估接口；评估异步执行，重新评估接口立即返回候选，客户端轮询状态。只做参数接收与结果返回。
 */
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common'
import { ApiAcceptedResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger'
import type { KnowledgeCandidate, KnowledgeCandidateStats, PageResult } from '@knowframe/shared'
import { IdParamDto } from '@dtos/id-param.dto'
import { KnowledgeCandidateReviewService } from './candidates/knowledge-candidate-review.service'
import {
  DecideKnowledgeCandidateRequestDto,
  KnowledgeCandidateDto,
  KnowledgeCandidateListQueryDto,
  KnowledgeCandidatePageDto,
  KnowledgeCandidateStatsDto,
} from './dto/knowledge.dto'

@ApiTags('入库审批')
@Controller('knowledge-candidates')
export class KnowledgeCandidatesController {
  constructor(private readonly reviewService: KnowledgeCandidateReviewService) {}

  @ApiOperation({
    summary:
      '当前企业的入库候选列表（status、source、分页）；待审批按提交先后排列，其他按创建时间倒序',
  })
  @ApiOkResponse({ type: KnowledgeCandidatePageDto })
  @Get()
  list(@Query() query: KnowledgeCandidateListQueryDto): Promise<PageResult<KnowledgeCandidate>> {
    return this.reviewService.list(query)
  }

  @ApiOperation({ summary: '当前企业各状态的候选数量' })
  @ApiOkResponse({ type: KnowledgeCandidateStatsDto })
  @Get('stats')
  stats(): Promise<KnowledgeCandidateStats> {
    return this.reviewService.stats()
  }

  @ApiOperation({ summary: '入库候选详情（含 Agent 评估、bot 评分表与审批记录）' })
  @ApiOkResponse({ type: KnowledgeCandidateDto })
  @Get(':id')
  get(@Param() params: IdParamDto): Promise<KnowledgeCandidate> {
    return this.reviewService.get(params.id)
  }

  @ApiOperation({
    summary:
      '人工审批：approve 写入知识库，reject 驳回；只能审批 pending 候选，重复提交相同结论幂等返回，其他状态返回 409',
  })
  @ApiOkResponse({ type: KnowledgeCandidateDto })
  @HttpCode(HttpStatus.OK)
  @Post(':id/decision')
  decide(
    @Param() params: IdParamDto,
    @Body() body: DecideKnowledgeCandidateRequestDto,
  ): Promise<KnowledgeCandidate> {
    return this.reviewService.decide(params.id, body)
  }

  @ApiOperation({
    summary: '重新评估：只允许评估失败或中断的候选，评估中返回 409；轮询候选直到离开 assessing',
  })
  @ApiAcceptedResponse({ type: KnowledgeCandidateDto })
  @HttpCode(HttpStatus.ACCEPTED)
  @Post(':id/assessments')
  retryAssessment(@Param() params: IdParamDto): Promise<KnowledgeCandidate> {
    return this.reviewService.retryAssessment(params.id)
  }
}
