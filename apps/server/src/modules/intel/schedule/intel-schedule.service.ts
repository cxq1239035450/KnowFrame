/**
 * @file 定时采集服务
 * @description 维护每分钟触发一次的全局检查器，按企业隔离读取启用中的行业采集配置，找出按各自频率、执行时刻（INTEL_SCHEDULE_TZ）已到期的时刻并派发热点资讯与爆款内容批次。批次按“本地日期-时刻-配置编号-类型”幂等；错过的时刻在补跑窗口内补跑，超过即放弃，配置创建前的时刻不补跑。单个企业失败不阻塞其余企业。
 */
import { InjectQueue } from '@nestjs/bullmq'
import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { InjectRepository } from '@nestjs/typeorm'
import type { Queue } from 'bullmq'
import { Repository } from 'typeorm'
import {
  INTEL_MAX_KEYWORDS,
  IntelCollectionKind,
  IntelCollectionStatus,
  type IntelSchedule,
  IntelScheduleFrequency,
  IntelTrigger,
  type OutputLanguage,
  type PublishMarket,
  type SocialPlacement,
  type SocialSearchStrategy,
  type VideoAnalysisAspect,
} from '@knowframe/shared'
import type { Env } from '@configs/env.config'
import { runInWorkspace } from '@common/workspace/workspace-context'
import { WorkspaceDirectoryService } from '@common/workspace/workspace-directory'
import { JobName, QueueName } from '@enums/queue.enum'
import { toErrorMessage } from '@utils/queue-job.util'
import {
  IntelCollectionService,
  NEWS_SOURCE_TYPES,
  type ScheduledCollectionInput,
} from '../collections/intel-collection.service'
import { IntelCollectionEntity } from '../entities/intel-collection.entity'
import { IntelTopicEntity } from '../entities/intel-topic.entity'
import type { IntelScheduleJobData, IntelScheduleJobResult } from '../intel.types'
import { dueSlots, nextSlotAt, type ScheduleSlot, type TopicScheduleRule } from './topic-schedule'

export const INTEL_SCHEDULER_ID = 'intel-schedule-tick'
/** 改为按配置定时之前的每日触发器，启动时移除 */
const LEGACY_SCHEDULER_IDS = ['intel-daily']
const TICK_PATTERN = '* * * * *'
/** 服务停止或任务排队导致错过的执行时刻，在这段时间内补跑 */
export const SCHEDULE_CATCH_UP_MS = 2 * 60 * 60 * 1000
/**
 * 每分钟一次的检查任务不保留成功记录：队列按数量保留已完成任务用于 jobId 去重，检查任务会挤掉采集任务。
 * 失败也不重试，下一分钟的检查会在补跑窗口内重新派发。
 */
export const TICK_JOB_OPTIONS = {
  attempts: 1,
  removeOnComplete: true,
  removeOnFail: { age: 24 * 60 * 60, count: 100 },
}

export interface ScheduleTopic extends TopicScheduleRule {
  id: string
  keywords: string[]
  hashtags: string[]
  placements: SocialPlacement[]
  analysisAspects: VideoAnalysisAspect[]
  searchStrategies: SocialSearchStrategy[]
  market: PublishMarket
  language: OutputLanguage | null
  collectNews: boolean
  collectSocial: boolean
}

/** 配置在定时总开关打开时是否参与定时采集 */
export function isScheduledTopic(topic: { enabled: boolean } & TopicScheduleRule): boolean {
  return topic.enabled && topic.scheduleFrequency !== IntelScheduleFrequency.MANUAL
}

/** 由一个到期的执行时刻组织批次：按配置勾选的采集内容，没有关键词时热点资讯用 Hashtag 正文，没有版位时不建爆款内容批次 */
export function buildScheduledCollections(
  slot: Pick<ScheduleSlot, 'dateKey' | 'time'>,
  topic: ScheduleTopic,
  profileId: string | null = null,
): ScheduledCollectionInput[] {
  const scope = {
    topicId: topic.id,
    profileId,
    market: topic.market,
    language: topic.language,
  }
  const keyOf = (kind: IntelCollectionKind): string =>
    `${slot.dateKey}-${slot.time.replace(':', '')}-${topic.id}-${kind}`
  const newsKeywords = (
    topic.keywords.length > 0 ? topic.keywords : topic.hashtags.map(tag => tag.replace(/^#/, ''))
  ).slice(0, INTEL_MAX_KEYWORDS)
  const inputs: ScheduledCollectionInput[] = []
  if (topic.collectNews && newsKeywords.length > 0) {
    inputs.push({
      ...scope,
      scheduleKey: keyOf(IntelCollectionKind.NEWS),
      kind: IntelCollectionKind.NEWS,
      keywords: newsKeywords,
      hashtags: [],
      sourceTypes: NEWS_SOURCE_TYPES,
      placements: [],
      analysisAspects: [],
      searchStrategies: [],
    })
  }
  if (
    topic.collectSocial &&
    topic.placements.length > 0 &&
    topic.keywords.length + topic.hashtags.length > 0
  ) {
    inputs.push({
      ...scope,
      scheduleKey: keyOf(IntelCollectionKind.SOCIAL),
      kind: IntelCollectionKind.SOCIAL,
      keywords: topic.keywords.slice(0, INTEL_MAX_KEYWORDS),
      hashtags: topic.hashtags,
      sourceTypes: [],
      placements: topic.placements,
      analysisAspects: topic.analysisAspects,
      searchStrategies: topic.searchStrategies,
    })
  }
  return inputs
}

/** 某个配置在 firedAt 这一轮检查中到期的执行时刻：补跑窗口内、配置创建之后 */
export function topicDueSlots(
  topic: TopicScheduleRule & { createdAt: Date },
  firedAt: Date,
  timeZone: string,
): ScheduleSlot[] {
  const windowStart = firedAt.getTime() - SCHEDULE_CATCH_UP_MS
  const since = new Date(Math.max(windowStart, topic.createdAt.getTime()))
  return dueSlots(topic, since, firedAt, timeZone)
}

@Injectable()
export class IntelScheduleService implements OnApplicationBootstrap {
  private readonly logger = new Logger(IntelScheduleService.name)
  private readonly enabled: boolean
  private readonly timeZone: string

  constructor(
    @InjectQueue(QueueName.INTEL)
    private readonly intelQueue: Queue<IntelScheduleJobData>,
    private readonly collectionService: IntelCollectionService,
    @InjectRepository(IntelTopicEntity)
    private readonly topicRepository: Repository<IntelTopicEntity>,
    @InjectRepository(IntelCollectionEntity)
    private readonly collectionRepository: Repository<IntelCollectionEntity>,
    config: ConfigService<Env, true>,
    private readonly workspaces: WorkspaceDirectoryService,
  ) {
    this.enabled = config.get('INTEL_SCHEDULE_ENABLED', { infer: true })
    this.timeZone = config.get('INTEL_SCHEDULE_TZ', { infer: true })
  }

  async onApplicationBootstrap(): Promise<void> {
    for (const id of LEGACY_SCHEDULER_IDS) await this.intelQueue.removeJobScheduler(id)
    if (!this.enabled) {
      await this.intelQueue.removeJobScheduler(INTEL_SCHEDULER_ID)
      return
    }
    await this.intelQueue.upsertJobScheduler(
      INTEL_SCHEDULER_ID,
      { pattern: TICK_PATTERN },
      { name: JobName.INTEL_SCHEDULE, data: {}, opts: TICK_JOB_OPTIONS },
    )
    this.logger.log({ msg: '已启用定时采集', timezone: this.timeZone })
  }

  /** 全局调度只枚举空间。配置读取和批次创建必须在同一企业内，单个企业失败仍继续其他企业。 */
  async run(firedAt: Date): Promise<IntelScheduleJobResult> {
    const collectionIds: string[] = []
    let firstError: unknown = null
    for (const id of await this.workspaces.listIds()) {
      try {
        collectionIds.push(...(await runInWorkspace(id, () => this.dispatch(firedAt, id))))
      } catch (error) {
        this.logger.error({
          msg: '工作空间定时采集失败',
          workspaceId: id,
          firedAt: firedAt.toISOString(),
          reason: toErrorMessage(error),
        })
        firstError ??= error
      }
    }
    if (firstError) throw firstError
    return { firedAt: firedAt.toISOString(), collectionIds }
  }

  private async dispatch(firedAt: Date, profileId: string): Promise<string[]> {
    const topics = await this.topicRepository.find({
      where: { enabled: true },
      order: { createdAt: 'ASC', id: 'ASC' },
    })
    const inputs = topics
      .filter(isScheduledTopic)
      .flatMap(topic =>
        topicDueSlots(topic, firedAt, this.timeZone).flatMap(slot =>
          buildScheduledCollections(slot, topic, profileId),
        ),
      )

    const collectionIds: string[] = []
    const created: string[] = []
    let firstError: unknown = null
    for (const input of inputs) {
      try {
        const existing = await this.collectionRepository.findOne({
          where: { scheduleKey: input.scheduleKey },
        })
        // 已结束的批次不再处理；仍在采集中的重新投递（按 jobId 去重），恢复上次投递失败
        if (existing && existing.status !== IntelCollectionStatus.COLLECTING) {
          collectionIds.push(existing.id)
          continue
        }
        const collection = await this.collectionService.startScheduled(input)
        collectionIds.push(collection.id)
        if (!existing) created.push(input.scheduleKey)
      } catch (error) {
        this.logger.error({
          msg: '创建定时采集批次失败',
          scheduleKey: input.scheduleKey,
          reason: toErrorMessage(error),
        })
        firstError ??= error
      }
    }
    if (created.length > 0) {
      this.logger.log({ msg: '定时采集已下发', profileId, scheduleKeys: created })
    }
    if (firstError) throw firstError
    return collectionIds
  }

  /** 配置的下一次定时执行时间；总开关关闭、停用或仅手动时为 null */
  nextRunOf(topic: { enabled: boolean } & TopicScheduleRule, now: Date = new Date()): Date | null {
    if (!this.enabled || !isScheduledTopic(topic)) return null
    return nextSlotAt(topic, now, this.timeZone)
  }

  async getStatus(now: Date = new Date()): Promise<IntelSchedule> {
    const [last, topics] = await Promise.all([
      this.collectionRepository.find({
        where: { trigger: IntelTrigger.SCHEDULE },
        order: { createdAt: 'DESC' },
        take: 1,
      }),
      this.topicRepository.find({ where: { enabled: true } }),
    ])
    const scheduled = topics.filter(isScheduledTopic)
    const nextRuns = scheduled
      .map(topic => this.nextRunOf(topic, now)?.getTime())
      .filter((value): value is number => value !== undefined)
    return {
      enabled: this.enabled,
      timezone: this.timeZone,
      nextRunAt: nextRuns.length > 0 ? new Date(Math.min(...nextRuns)).toISOString() : null,
      lastRunAt: last[0]?.createdAt.toISOString() ?? null,
      scheduledTopicCount: scheduled.length,
    }
  }
}
