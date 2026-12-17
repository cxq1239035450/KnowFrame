/**
 * @file 生成前审核建议处理状态服务
 * @description 保存用户对当前一轮生成前审核各条建议的处理标记（已处理 / 忽略），整体替换。只接受与当前评分表审核完成时间一致、且指向评分表中实际存在的问题、维度或总结的标记；审核已更新或重新提交后返回 409。标记只记录用户判断，不改稿、不改变审核结论；忽略的问题在整理审核经验时视为误报。
 */
import { Injectable } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import {
  BotReviewStatus,
  type Scorecard,
  type UpdateVideoReviewSuggestions,
  type VideoReviewSuggestionStates,
} from '@knowframe/shared'
import { BusinessException } from '@exceptions/business.exception'
import { VideoGenerationEntity } from '../entities/video-generation.entity'

/** 评分表中可以标记的建议键，与页面列出建议的规则一致 */
export function suggestionKeysOf(scorecard: Scorecard): Set<string> {
  if (scorecard.issues.length > 0) {
    return new Set(scorecard.issues.map((_, index) => `issue-${index}`))
  }
  return new Set(['summary', ...scorecard.dimensions.map(dimension => `dim-${dimension.key}`)])
}

@Injectable()
export class VideoReviewSuggestionService {
  constructor(
    @InjectRepository(VideoGenerationEntity)
    private readonly generationRepository: Repository<VideoGenerationEntity>,
  ) {}

  async update(
    generationId: string,
    input: UpdateVideoReviewSuggestions,
  ): Promise<VideoReviewSuggestionStates> {
    const generation = await this.generationRepository.findOne({ where: { id: generationId } })
    if (!generation) throw BusinessException.notFound('生成任务', generationId)
    const scorecard = generation.scriptReviewScorecard
    if (
      generation.scriptReviewStatus !== BotReviewStatus.COMPLETED ||
      scorecard?.reviewedAt !== input.reviewedAt
    ) {
      throw BusinessException.invalidState('审核结果已更新，请刷新后重新标记')
    }
    const allowed = suggestionKeysOf(scorecard)
    const unknown = Object.keys(input.statuses).find(key => !allowed.has(key))
    if (unknown) throw BusinessException.invalidState(`审核建议不存在：${unknown}`)
    const states: VideoReviewSuggestionStates = {
      reviewedAt: input.reviewedAt,
      statuses: input.statuses,
    }
    const result = await this.generationRepository.update(
      {
        id: generationId,
        scriptReviewAttempt: generation.scriptReviewAttempt,
        scriptReviewStatus: BotReviewStatus.COMPLETED,
      },
      { scriptReviewSuggestions: states },
    )
    if (!result.affected) throw BusinessException.invalidState('审核结果已更新，请刷新后重新标记')
    return states
  }
}
