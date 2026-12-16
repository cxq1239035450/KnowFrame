/**
 * @file 素材拓展需求服务
 * @description 生成任务下素材拓展需求清单的查询、请 Agent 按脚本分析需求（提交分析版本号后投递 video-material-proposals 队列）、保存用户编辑的待确认需求、确认生成（逐项条件推进为排队并投递 video-material-images 队列）与删除。目标镜头必须存在且不能是需实拍分镜，服务端在保存与确认时都会校验；任务执行中不能确认生成，排队与生成中的项不能修改或删除。查询时附上各项的图片版本，并把队列任务已结束但仍停在排队或生成中的项与版本标记失败，供用户重试；另向生成前审核提供“素材拓展是否仍在进行”的判断。继续优化与采用版本见素材图版本服务。
 */
import { randomUUID } from 'crypto'
import { InjectQueue } from '@nestjs/bullmq'
import { HttpStatus, Injectable, Logger } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import type { Queue } from 'bullmq'
import { In, Repository } from 'typeorm'
import {
  ErrorCode,
  type GenerateVideoMaterialNeedsRequest,
  type ProposeVideoMaterialNeedsRequest,
  type SaveVideoMaterialNeedsRequest,
  VIDEO_MAX_MATERIAL_NEEDS,
  VIDEO_MAX_REFERENCE_IMAGES,
  VideoGenerationStatus,
  VideoMaterialNeedOrigin,
  VideoMaterialNeedStatus,
  type VideoMaterialNeedSet,
  VideoReferenceRole,
} from '@knowframe/shared'
import { workspaceJob } from '@common/workspace/workspace-job'
import { DEFAULT_JOB_OPTIONS } from '@configs/queue.config'
import { JobName, QueueName } from '@enums/queue.enum'
import { BusinessException } from '@exceptions/business.exception'
import { VideoGenerationEntity } from '../entities/video-generation.entity'
import { VideoMaterialNeedEntity } from '../entities/video-material-need.entity'
import { VideoMaterialVersionEntity } from '../entities/video-material-version.entity'
import { VideoReferenceImageEntity } from '../entities/video-reference-image.entity'
import { VideoStudioActivityService } from '../studio/video-studio-activity.service'
import { LIVE_JOB_STATES, toErrorMessage } from '../studio/video-studio.jobs'
import {
  type MaterialImageJobData,
  materialImageJobId,
  type MaterialProposalJobData,
  materialProposalJobId,
  materialRefineJobId,
  shotIndexesIssue,
} from './material-need.jobs'
import { toMaterialNeedSet } from './material-need.mapper'

const validationFailed = (message: string): BusinessException =>
  new BusinessException(ErrorCode.VALIDATION_FAILED, message, HttpStatus.BAD_REQUEST)

const CONFLICT_MESSAGE = '素材需求已被其他请求修改，请刷新后重试'
const EDITABLE: readonly VideoMaterialNeedStatus[] = [
  VideoMaterialNeedStatus.DRAFT,
  VideoMaterialNeedStatus.FAILED,
]
const IN_FLIGHT: readonly VideoMaterialNeedStatus[] = [
  VideoMaterialNeedStatus.QUEUED,
  VideoMaterialNeedStatus.GENERATING,
]
const INTERRUPT_GRACE_MS = 60_000
const ORDER = { position: 'ASC', createdAt: 'ASC', id: 'ASC' } as const

@Injectable()
export class MaterialNeedService {
  private readonly logger = new Logger(MaterialNeedService.name)

  constructor(
    @InjectRepository(VideoGenerationEntity)
    private readonly generationRepository: Repository<VideoGenerationEntity>,
    @InjectRepository(VideoMaterialNeedEntity)
    private readonly needRepository: Repository<VideoMaterialNeedEntity>,
    @InjectRepository(VideoReferenceImageEntity)
    private readonly imageRepository: Repository<VideoReferenceImageEntity>,
    @InjectRepository(VideoMaterialVersionEntity)
    private readonly versionRepository: Repository<VideoMaterialVersionEntity>,
    @InjectQueue(QueueName.VIDEO_MATERIAL_PROPOSALS)
    private readonly proposalQueue: Queue<MaterialProposalJobData>,
    @InjectQueue(QueueName.VIDEO_MATERIAL_IMAGES)
    private readonly imageQueue: Queue<MaterialImageJobData>,
    private readonly activity: VideoStudioActivityService,
  ) {}

  async getSet(id: string): Promise<VideoMaterialNeedSet> {
    const generation = await this.findOrFail(id)
    const rows = await this.listRows(id)
    await this.failInterrupted(rows)
    const versions = await this.versionRepository.find({
      where: { generationId: id },
      order: { version: 'ASC' },
    })
    await this.failInterruptedVersions(versions)
    const images = await this.imageRepository.find({ where: { generationId: id } })
    return toMaterialNeedSet(
      id,
      rows,
      new Map(images.map(image => [image.id, image])),
      versions,
      await this.isProposing(generation),
      generation.materialProposalError,
    )
  }

  /** 请 Agent 按当前脚本分析需求；完成后替换未生成的 Agent 建议项 */
  async propose(
    id: string,
    input: ProposeVideoMaterialNeedsRequest,
  ): Promise<VideoMaterialNeedSet> {
    const generation = await this.findOrFail(id)
    if (
      generation.status === VideoGenerationStatus.PENDING ||
      generation.status === VideoGenerationStatus.SCRIPTING
    )
      throw BusinessException.invalidState('脚本生成中，请等脚本完成后再分析素材需求')
    if (!generation.shots.length) throw BusinessException.invalidState('请先生成脚本与分镜')
    if (await this.isProposing(generation))
      throw BusinessException.invalidState('正在分析素材需求，请稍后再试')

    const round = generation.materialProposalRound + 1
    const result = await this.generationRepository.update(
      { id, materialProposalRound: generation.materialProposalRound },
      { materialProposalRound: round, materialProposalError: null },
    )
    if (!result.affected) throw BusinessException.invalidState(CONFLICT_MESSAGE)
    const jobId = materialProposalJobId(id, round)
    try {
      // 本机 Agent 分析耗时长，失败后由用户决定是否重新分析，不自动重试
      await this.proposalQueue.add(
        JobName.MATERIAL_NEEDS_PROPOSE,
        workspaceJob({ generationId: id, round, ...(input.note && { note: input.note }) }),
        { ...DEFAULT_JOB_OPTIONS, attempts: 1, jobId },
      )
    } catch (error) {
      await this.generationRepository.update(
        { id, materialProposalRound: round },
        { materialProposalError: toErrorMessage(error, '下发任务失败：') },
      )
      throw error
    }
    this.logger.log({ msg: '已提交素材需求分析', generationId: id, round, jobId })
    return this.getSet(id)
  }

  /** 整体替换待确认与失败项：列出的修改或新增，未列出的删除；排队、生成中与已完成的项不受影响 */
  async save(id: string, input: SaveVideoMaterialNeedsRequest): Promise<VideoMaterialNeedSet> {
    const generation = await this.findOrFail(id)
    const rows = await this.listRows(id)
    const editable = new Map(
      rows.filter(row => EDITABLE.includes(row.status)).map(row => [row.id, row]),
    )
    const inFlight = rows.filter(row => IN_FLIGHT.includes(row.status))
    if (input.items.length + inFlight.length > VIDEO_MAX_MATERIAL_NEEDS)
      throw validationFailed(`未完成的素材需求最多 ${VIDEO_MAX_MATERIAL_NEEDS} 项`)
    const inFlightNames = new Set(inFlight.map(row => row.name))
    for (const item of input.items) {
      if (item.id && !editable.has(item.id))
        throw BusinessException.invalidState('有素材需求已开始生成或已被删除，请刷新后重试')
      if (inFlightNames.has(item.name))
        throw validationFailed(`素材名称“${item.name}”与正在生成的项重复`)
      const issue = shotIndexesIssue(generation.shots, item.shotIndexes)
      if (issue) throw validationFailed(issue)
    }

    const kept = new Set(input.items.flatMap(item => (item.id ? [item.id] : [])))
    for (const row of editable.values()) {
      if (kept.has(row.id)) continue
      await this.needRepository.delete({ id: row.id, generationId: id, status: In(EDITABLE) })
    }
    const base = rows.reduce((max, row) => Math.max(max, row.position + 1), 0)
    for (const [offset, item] of input.items.entries()) {
      const fields = {
        shotIndexes: item.shotIndexes,
        purpose: item.purpose,
        prompt: item.prompt,
        name: item.name,
        position: base + offset,
      }
      const row = item.id ? editable.get(item.id) : undefined
      if (!row) {
        await this.needRepository.insert({
          id: randomUUID(),
          generationId: id,
          ...fields,
          origin: VideoMaterialNeedOrigin.MANUAL,
          status: VideoMaterialNeedStatus.DRAFT,
          attempt: 0,
          imageId: null,
          engine: null,
          error: null,
          note: null,
        })
        continue
      }
      const result = await this.needRepository.update(
        { id: row.id, generationId: id, status: row.status, attempt: row.attempt },
        changedContent(row, item)
          ? { ...fields, status: VideoMaterialNeedStatus.DRAFT, error: null }
          : fields,
      )
      if (!result.affected) throw BusinessException.invalidState(CONFLICT_MESSAGE)
    }
    this.logger.log({ msg: '已保存素材需求', generationId: id, count: input.items.length })
    return this.getSet(id)
  }

  /** 确认生成选中的待确认或失败项；参考图加上排队中的项不能超过上限 */
  async generate(
    id: string,
    input: GenerateVideoMaterialNeedsRequest,
  ): Promise<VideoMaterialNeedSet> {
    const generation = await this.findOrFail(id)
    await this.activity.assertIdle(generation)
    const rows = await this.listRows(id)
    const selected = input.ids.map(needId => rows.find(row => row.id === needId))
    const targets: VideoMaterialNeedEntity[] = []
    for (const row of selected) {
      if (!row || !EDITABLE.includes(row.status))
        throw BusinessException.invalidState('只能生成待确认或失败的素材需求，请刷新后重试')
      const issue = shotIndexesIssue(generation.shots, row.shotIndexes)
      if (issue) throw BusinessException.invalidState(`“${row.name}”：${issue}`)
      targets.push(row)
    }
    const references = await this.imageRepository.count({
      where: { generationId: id, role: VideoReferenceRole.REFERENCE },
    })
    const inFlight = rows.filter(row => IN_FLIGHT.includes(row.status)).length
    if (references + inFlight + targets.length > VIDEO_MAX_REFERENCE_IMAGES)
      throw BusinessException.invalidState(
        `参考图最多 ${VIDEO_MAX_REFERENCE_IMAGES} 张，当前已有 ${references} 张、排队 ${inFlight} 张，请先删除不需要的参考图或减少选择`,
      )

    for (const row of targets) {
      const attempt = row.attempt + 1
      const result = await this.needRepository.update(
        { id: row.id, generationId: id, status: row.status, attempt: row.attempt },
        { status: VideoMaterialNeedStatus.QUEUED, attempt, error: null, note: null },
      )
      if (!result.affected) throw BusinessException.invalidState(CONFLICT_MESSAGE)
      const jobId = materialImageJobId(row.id, attempt)
      try {
        // 本机生图耗时长，失败后由用户决定是否重新生成，不自动重试
        await this.imageQueue.add(
          JobName.MATERIAL_IMAGE_GENERATE,
          workspaceJob({ generationId: id, needId: row.id, attempt }),
          { ...DEFAULT_JOB_OPTIONS, attempts: 1, jobId },
        )
      } catch (error) {
        await this.needRepository.update(
          { id: row.id, attempt, status: VideoMaterialNeedStatus.QUEUED },
          {
            status: VideoMaterialNeedStatus.FAILED,
            error: toErrorMessage(error, '下发任务失败：'),
          },
        )
        throw error
      }
      this.logger.log({ msg: '已提交素材图生成', generationId: id, needId: row.id, jobId })
    }
    return this.getSet(id)
  }

  /** 删除一项；已加入的参考图与分镜绑定保留 */
  async remove(id: string, needId: string): Promise<VideoMaterialNeedSet> {
    await this.findOrFail(id)
    const row = await this.needRepository.findOne({ where: { id: needId, generationId: id } })
    if (!row) throw BusinessException.notFound('素材需求', needId)
    if (IN_FLIGHT.includes(row.status))
      throw BusinessException.invalidState('该项正在生成，请等待完成后再删除')
    const refining = await this.versionRepository.count({
      where: { needId, generationId: id, status: In([...IN_FLIGHT]) },
    })
    if (refining) throw BusinessException.invalidState('该项正在生成新版本，请等待完成后再删除')
    const result = await this.needRepository.delete({
      id: needId,
      generationId: id,
      status: row.status,
    })
    if (!result.affected) throw BusinessException.invalidState(CONFLICT_MESSAGE)
    this.logger.log({ msg: '已删除素材需求', generationId: id, needId })
    return this.getSet(id)
  }

  /**
   * 需求分析或素材图生成仍在进行：完成后会新增参考图并改写分镜绑定，送审前必须等它们结束。
   * 已中断的生成项先标记失败，避免永远挡住送审；继续优化只生成候选版本、不改分镜，不计入。
   */
  async isExpanding(generation: VideoGenerationEntity): Promise<boolean> {
    if (await this.isProposing(generation)) return true
    const rows = await this.needRepository.find({
      where: { generationId: generation.id, status: In([...IN_FLIGHT]) },
    })
    await this.failInterrupted(rows)
    return rows.some(row => IN_FLIGHT.includes(row.status))
  }

  async isProposing(generation: VideoGenerationEntity): Promise<boolean> {
    if (!generation.materialProposalRound) return false
    const state = await this.proposalQueue.getJobState(
      materialProposalJobId(generation.id, generation.materialProposalRound),
    )
    return LIVE_JOB_STATES.has(state)
  }

  /** 进程退出等原因导致队列任务已结束但记录仍停在排队或生成中时标记失败，允许重新生成 */
  private async failInterrupted(rows: VideoMaterialNeedEntity[]): Promise<void> {
    for (const row of rows) {
      if (!IN_FLIGHT.includes(row.status)) continue
      // 刚推进为排队、尚未投递完成的项也查不到队列任务，留出宽限时间避免误判
      if (Date.now() - row.updatedAt.getTime() < INTERRUPT_GRACE_MS) continue
      const state = await this.imageQueue.getJobState(materialImageJobId(row.id, row.attempt))
      if (LIVE_JOB_STATES.has(state)) continue
      const error = '生成任务已中断，请重新生成'
      const result = await this.needRepository.update(
        { id: row.id, attempt: row.attempt, status: row.status },
        { status: VideoMaterialNeedStatus.FAILED, error },
      )
      if (result.affected) Object.assign(row, { status: VideoMaterialNeedStatus.FAILED, error })
    }
  }

  private async failInterruptedVersions(versions: VideoMaterialVersionEntity[]): Promise<void> {
    for (const row of versions) {
      if (!IN_FLIGHT.includes(row.status)) continue
      if (Date.now() - row.updatedAt.getTime() < INTERRUPT_GRACE_MS) continue
      const state = await this.imageQueue.getJobState(materialRefineJobId(row.needId, row.version))
      if (LIVE_JOB_STATES.has(state)) continue
      const error = '优化任务已中断，请重新提交'
      const result = await this.versionRepository.update(
        { id: row.id, status: row.status },
        { status: VideoMaterialNeedStatus.FAILED, error },
      )
      if (result.affected) Object.assign(row, { status: VideoMaterialNeedStatus.FAILED, error })
    }
  }

  private listRows(generationId: string): Promise<VideoMaterialNeedEntity[]> {
    return this.needRepository.find({ where: { generationId }, order: ORDER })
  }

  private async findOrFail(id: string): Promise<VideoGenerationEntity> {
    const generation = await this.generationRepository.findOne({ where: { id } })
    if (!generation) throw BusinessException.notFound('生成任务', id)
    return generation
  }
}

function changedContent(
  row: VideoMaterialNeedEntity,
  item: SaveVideoMaterialNeedsRequest['items'][number],
): boolean {
  return (
    row.prompt !== item.prompt ||
    row.name !== item.name ||
    row.purpose !== item.purpose ||
    row.shotIndexes.join(',') !== item.shotIndexes.join(',')
  )
}
