/**
 * @file 素材需求分析执行服务
 * @description 执行 video-material-proposals 队列任务：只处理分析版本号仍与生成任务一致的任务，把分镜（标出需实拍与含[待补充：…]占位的镜头）、产品说明、外贸预设的素材说明与已有参考图名称交给 Agent 建议画面参考图；建议结果再次按共享 schema 校验，去掉需实拍与不存在的目标镜头、去掉重名，替换未生成的 Agent 建议项（手动新增、失败与已生成的项保留）。失败时记录分析失败原因再把错误抛给队列。
 */
import { randomUUID } from 'crypto'
import { Inject, Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import {
  findVideoTradePreset,
  hasVideoMissingMark,
  isLiveFootageShot,
  VIDEO_MAX_MATERIAL_NEEDS,
  VideoMaterialNeedDraftSchema,
  VideoMaterialNeedOrigin,
  VideoMaterialNeedStatus,
  VideoReferenceRole,
} from '@knowframe/shared'
import type { Env } from '@configs/env.config'
import {
  AGENT_PORT,
  type AgentPort,
  type MaterialNeedShot,
  type ProposedMaterialNeed,
} from '@integrations/agent/agent.port'
import { VideoGenerationEntity } from '../entities/video-generation.entity'
import { VideoMaterialNeedEntity } from '../entities/video-material-need.entity'
import { VideoReferenceImageEntity } from '../entities/video-reference-image.entity'
import { toErrorMessage } from '../studio/video-studio.jobs'
import { productDescriptionOf } from '../views/product-view.jobs'
import { eligibleShotIndexes, type MaterialProposalJobData } from './material-need.jobs'

export interface MaterialProposalJobResult {
  generationId: string
  skipped: boolean
  count: number
}

@Injectable()
export class MaterialProposalJobService {
  private readonly logger = new Logger(MaterialProposalJobService.name)
  private readonly timeoutMs: number

  constructor(
    @InjectRepository(VideoGenerationEntity)
    private readonly generationRepository: Repository<VideoGenerationEntity>,
    @InjectRepository(VideoMaterialNeedEntity)
    private readonly needRepository: Repository<VideoMaterialNeedEntity>,
    @InjectRepository(VideoReferenceImageEntity)
    private readonly imageRepository: Repository<VideoReferenceImageEntity>,
    @Inject(AGENT_PORT) private readonly agent: AgentPort,
    config: ConfigService<Env, true>,
  ) {
    this.timeoutMs = config.get('MATERIAL_PROPOSAL_TIMEOUT_MS', { infer: true })
  }

  async run(data: MaterialProposalJobData, jobId: string): Promise<MaterialProposalJobResult> {
    const { generationId, round } = data
    const skipped: MaterialProposalJobResult = { generationId, skipped: true, count: 0 }
    const generation = await this.generationRepository.findOne({ where: { id: generationId } })
    if (!generation || generation.materialProposalRound !== round) {
      this.logger.warn({ msg: '跳过过期的素材需求分析任务', generationId, round })
      return skipped
    }
    try {
      const rows = await this.needRepository.find({ where: { generationId } })
      const kept = rows.filter(row => !isReplaceable(row))
      const unfinished = kept.filter(row => row.status !== VideoMaterialNeedStatus.COMPLETED)
      const maxItems = VIDEO_MAX_MATERIAL_NEEDS - unfinished.length
      if (maxItems <= 0) {
        await this.recordError(
          generationId,
          round,
          `清单中已有 ${VIDEO_MAX_MATERIAL_NEEDS} 项未完成的需求，请先生成或删除后再分析`,
        )
        return skipped
      }
      const references = await this.imageRepository.find({
        where: { generationId, role: VideoReferenceRole.REFERENCE },
      })
      const referenceNames = references.flatMap(row => (row.name ? [row.name] : []))
      const presetId = generation.tradeOptions?.presetId
      const result = await this.agent.proposeMaterialNeeds({
        idempotencyKey: jobId,
        productDescription: productDescriptionOf(generation),
        presetMaterials: presetId ? findVideoTradePreset(presetId)?.materials : undefined,
        shots: generation.shots.map((shot, index): MaterialNeedShot => ({
          index,
          visual: shot.visual,
          caption: shot.caption,
          resourceNames: (shot.resources ?? []).map(item => item.name),
          liveFootage: isLiveFootageShot(shot),
          missingFacts: hasVideoMissingMark(shot.visual) || hasVideoMissingMark(shot.caption),
        })),
        existingReferenceNames: referenceNames,
        maxItems,
        ...(data.note && { note: data.note }),
        timeoutMs: this.timeoutMs,
      })
      const items = acceptProposals(
        result.items,
        generation.shots,
        new Set([...referenceNames, ...unfinished.map(row => row.name)]),
        maxItems,
      )

      const fresh = await this.generationRepository.findOne({ where: { id: generationId } })
      if (fresh?.materialProposalRound !== round) return skipped
      await this.needRepository.delete({
        generationId,
        origin: VideoMaterialNeedOrigin.AGENT,
        status: VideoMaterialNeedStatus.DRAFT,
      })
      const base = kept.reduce((max, row) => Math.max(max, row.position + 1), 0)
      for (const [offset, item] of items.entries()) {
        await this.needRepository.insert({
          id: randomUUID(),
          generationId,
          position: base + offset,
          ...item,
          origin: VideoMaterialNeedOrigin.AGENT,
          status: VideoMaterialNeedStatus.DRAFT,
          attempt: 0,
          imageId: null,
          engine: null,
          error: null,
          note: null,
        })
      }
      await this.recordError(
        generationId,
        round,
        items.length ? null : 'Agent 没有找到需要补充 AI 画面参考图的镜头',
      )
      this.logger.log({
        msg: '素材需求分析完成',
        generationId,
        round,
        engine: result.engine,
        durationMs: result.durationMs,
        proposed: result.items.length,
        accepted: items.length,
      })
      return { generationId, skipped: false, count: items.length }
    } catch (error) {
      this.logger.error({
        msg: '素材需求分析失败',
        generationId,
        round,
        reason: toErrorMessage(error),
      })
      await this.recordError(generationId, round, toErrorMessage(error))
      throw error
    }
  }

  private async recordError(
    generationId: string,
    round: number,
    error: string | null,
  ): Promise<void> {
    try {
      await this.generationRepository.update(
        { id: generationId, materialProposalRound: round },
        { materialProposalError: error },
      )
    } catch (bookkeeping) {
      this.logger.error({
        msg: '记录素材需求分析结果时出错',
        generationId,
        reason: toErrorMessage(bookkeeping),
      })
    }
  }
}

/** 重新分析时被替换的项：Agent 建议且尚未提交生成 */
function isReplaceable(row: VideoMaterialNeedEntity): boolean {
  return (
    row.origin === VideoMaterialNeedOrigin.AGENT && row.status === VideoMaterialNeedStatus.DRAFT
  )
}

/** 按共享 schema 与业务规则过滤 Agent 建议：目标镜头只保留存在且非需实拍的，名称不能重复 */
export function acceptProposals(
  proposals: readonly ProposedMaterialNeed[],
  shots: VideoGenerationEntity['shots'],
  takenNames: ReadonlySet<string>,
  maxItems: number,
): ProposedMaterialNeed[] {
  const taken = new Set(takenNames)
  const accepted: ProposedMaterialNeed[] = []
  for (const proposal of proposals) {
    if (accepted.length >= maxItems) break
    const shotIndexes = eligibleShotIndexes(shots, proposal.shotIndexes)
    const parsed = VideoMaterialNeedDraftSchema.safeParse({ ...proposal, shotIndexes })
    if (!parsed.success || taken.has(parsed.data.name)) continue
    taken.add(parsed.data.name)
    const { shotIndexes: indexes, purpose, prompt, name } = parsed.data
    accepted.push({ shotIndexes: indexes, purpose, prompt, name })
  }
  return accepted
}
