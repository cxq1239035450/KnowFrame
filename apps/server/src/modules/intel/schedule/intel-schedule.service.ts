/**
 * @file 每日定时采集服务
 * @description 启动时按 INTEL_SCHEDULE_ENABLED 注册或移除 intel 队列的每日定时任务（cron + 时区）；定时任务触发时为每个启用中的行业采集配置创建当天的热点资讯批次（只采集行业动态，关键词为配置的关键词，没有关键词时用 Hashtag 正文）与爆款内容批次（配置的关键词、Hashtag 与版位），批次沿用配置的市场与语言，schedule_key 为 <日期>-<配置 id>-news / <日期>-<配置 id>-social，日期按配置时区计算，重复触发或重试复用当天已有的批次。没有启用中的配置时跳过。并提供定时采集的状态查询。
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
  type IntelSchedule,
  IntelTrigger,
  type OutputLanguage,
  type PublishMarket,
  type SocialPlacement,
} from '@knowframe/shared'
import type { Env } from '@configs/env.config'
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

export const INTEL_SCHEDULER_ID = 'intel-daily'

/** 某一时刻在指定时区的日期，格式 YYYY-MM-DD */
export function dateKeyInTimeZone(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const part = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find(item => item.type === type)?.value ?? ''
  return `${part('year')}-${part('month')}-${part('day')}`
}

export interface ScheduleTopic {
  id: string
  keywords: string[]
  hashtags: string[]
  placements: SocialPlacement[]
  market: PublishMarket
  language: OutputLanguage | null
}

/** 由一个启用中的行业采集配置组织当天的两个批次；没有版位时不创建爆款内容批次 */
export function buildScheduledCollections(
  dateKey: string,
  topic: ScheduleTopic,
): ScheduledCollectionInput[] {
  const scope = {
    topicId: topic.id,
    market: topic.market,
    language: topic.language,
  }
  const newsKeywords = (
    topic.keywords.length > 0 ? topic.keywords : topic.hashtags.map(tag => tag.replace(/^#/, ''))
  ).slice(0, INTEL_MAX_KEYWORDS)
  const inputs: ScheduledCollectionInput[] = []
  if (newsKeywords.length > 0) {
    inputs.push({
      ...scope,
      scheduleKey: `${dateKey}-${topic.id}-${IntelCollectionKind.NEWS}`,
      kind: IntelCollectionKind.NEWS,
      keywords: newsKeywords,
      hashtags: [],
      sourceTypes: NEWS_SOURCE_TYPES,
      placements: [],
    })
  }
  if (topic.placements.length > 0 && topic.keywords.length + topic.hashtags.length > 0) {
    inputs.push({
      ...scope,
      scheduleKey: `${dateKey}-${topic.id}-${IntelCollectionKind.SOCIAL}`,
      kind: IntelCollectionKind.SOCIAL,
      keywords: topic.keywords.slice(0, INTEL_MAX_KEYWORDS),
      hashtags: topic.hashtags,
      sourceTypes: [],
      placements: topic.placements,
    })
  }
  return inputs
}

@Injectable()
export class IntelScheduleService implements OnApplicationBootstrap {
  private readonly logger = new Logger(IntelScheduleService.name)
  private readonly enabled: boolean
  private readonly cron: string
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
  ) {
    this.enabled = config.get('INTEL_SCHEDULE_ENABLED', { infer: true })
    this.cron = config.get('INTEL_SCHEDULE_CRON', { infer: true })
    this.timeZone = config.get('INTEL_SCHEDULE_TZ', { infer: true })
  }

  async onApplicationBootstrap(): Promise<void> {
    if (!this.enabled) {
      await this.intelQueue.removeJobScheduler(INTEL_SCHEDULER_ID)
      return
    }
    await this.intelQueue.upsertJobScheduler(
      INTEL_SCHEDULER_ID,
      { pattern: this.cron, tz: this.timeZone },
      { name: JobName.INTEL_SCHEDULE, data: {} },
    )
    this.logger.log({ msg: '已启用每日定时采集', cron: this.cron, timezone: this.timeZone })
  }

  /** 各批次分别创建，一个失败不影响其他批次；有失败时抛出交给队列重试，重试复用已创建的批次 */
  async run(firedAt: Date): Promise<IntelScheduleJobResult> {
    const dateKey = dateKeyInTimeZone(firedAt, this.timeZone)
    const topics = await this.topicRepository.find({
      where: { enabled: true },
      order: { createdAt: 'ASC', id: 'ASC' },
    })
    const inputs = topics.flatMap(topic => buildScheduledCollections(dateKey, topic))
    if (inputs.length === 0) {
      this.logger.warn({ msg: '没有启用中的行业采集配置，跳过每日定时采集', dateKey })
      return { dateKey, collectionIds: [] }
    }

    const collectionIds: string[] = []
    let firstError: unknown = null
    for (const input of inputs) {
      try {
        collectionIds.push((await this.collectionService.startScheduled(input)).id)
      } catch (error) {
        this.logger.error({
          msg: '创建定时采集批次失败',
          scheduleKey: input.scheduleKey,
          reason: toErrorMessage(error),
        })
        firstError ??= error
      }
    }
    if (firstError) throw firstError
    this.logger.log({ msg: '每日定时采集已下发', dateKey, collectionIds })
    return { dateKey, collectionIds }
  }

  async getStatus(): Promise<IntelSchedule> {
    const [scheduler, last, enabledTopicCount] = await Promise.all([
      this.enabled ? this.intelQueue.getJobScheduler(INTEL_SCHEDULER_ID) : Promise.resolve(null),
      this.collectionRepository.find({
        where: { trigger: IntelTrigger.SCHEDULE },
        order: { createdAt: 'DESC' },
        take: 1,
      }),
      this.topicRepository.count({ where: { enabled: true } }),
    ])
    return {
      enabled: this.enabled,
      cron: this.cron,
      timezone: this.timeZone,
      nextRunAt: scheduler?.next ? new Date(scheduler.next).toISOString() : null,
      lastRunAt: last[0]?.createdAt.toISOString() ?? null,
      enabledTopicCount,
    }
  }
}
