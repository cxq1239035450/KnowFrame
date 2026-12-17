/**
 * @file 采集执行服务
 * @description 执行 intel 队列中的采集任务：热点资讯批次走 采集（结合批次所属工作空间已完成的企业画像优化 Agent 结果）→ 管线处理 → 保存新资料（记录批次 id、关联的行业采集配置、市场与语言）→ 条件更新批次（有新资料进入 bot 校验，没有新资料直接完成）；爆款内容批次交给 SocialCollectService（重试耗尽时已边采边写入内容的批次按已有内容结束，不标记失败）。随后下发校验任务（爆款内容批次同时下发爆款规律总结任务）。不直接写入知识库，资料经校验与人工审批后才入库。整个过程幂等，可被队列安全重试：已离开采集中的批次不再重新采集，只补发校验任务。采集完成后记录 Agent 的批次产出。
 */
import { InjectQueue } from '@nestjs/bullmq'
import { Injectable, Logger, Optional } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import type { Queue } from 'bullmq'
import { In, Repository } from 'typeorm'
import {
  AgentFeedbackKind,
  AgentOperation,
  BotReviewStatus,
  buildEnterpriseProfileDigest,
  IntelCollectionKind,
  IntelCollectionStatus,
  IntelCollector,
  TrendSummaryStatus,
} from '@knowframe/shared'
import { AgentTraceService } from '@common/agent-trace/agent-trace.service'
import { workspaceJob } from '@common/workspace/workspace-job'
import { JobName, QueueName } from '@enums/queue.enum'
import { EnterpriseProfileQueryService } from '@modules/enterprise/profiles/enterprise-profile-query.service'
import { toErrorMessage } from '@utils/queue-job.util'
import { IntelCollectorService } from './collectors/intel-collector.service'
import { IntelCollectionEntity } from './entities/intel-collection.entity'
import { IntelItemEntity } from './entities/intel-item.entity'
import {
  collectJobId,
  type IntelCollectJobData,
  type IntelCollectJobResult,
  type IntelReviewJobData,
  reviewJobId,
} from './intel.types'
import { type PreparedIntelItem, runIntelPipeline } from './pipeline/intel-pipeline'
import { SocialCollectService } from './social/social-collect.service'
import { TrendSummaryService } from './summaries/trend-summary.service'

@Injectable()
export class IntelCollectService {
  private readonly logger = new Logger(IntelCollectService.name)

  constructor(
    private readonly collector: IntelCollectorService,
    @InjectRepository(IntelItemEntity)
    private readonly intelRepository: Repository<IntelItemEntity>,
    @InjectRepository(IntelCollectionEntity)
    private readonly collectionRepository: Repository<IntelCollectionEntity>,
    @InjectQueue(QueueName.INTEL)
    private readonly intelQueue: Queue<IntelReviewJobData>,
    private readonly socialCollect: SocialCollectService,
    private readonly trendSummary: TrendSummaryService,
    private readonly enterpriseProfiles: EnterpriseProfileQueryService,
    @Optional() private readonly trace?: AgentTraceService,
  ) {}

  async collect(job: IntelCollectJobData): Promise<IntelCollectJobResult> {
    let collection = await this.collectionRepository.findOne({ where: { id: job.collectionId } })
    if (!collection || collection.status === IntelCollectionStatus.FAILED) {
      this.logger.warn({
        msg: '跳过已失败或不存在的采集批次',
        collectionId: job.collectionId,
      })
      return { collectionId: job.collectionId, itemCount: 0, newItemCount: 0, skipped: true }
    }

    const skipped = collection.status !== IntelCollectionStatus.COLLECTING
    if (!skipped) {
      collection =
        collection.kind === IntelCollectionKind.SOCIAL
          ? await this.socialCollect.run(collection)
          : await this.runCollect(collection)
    }
    await this.dispatchFollowUps(collection)

    return {
      collectionId: collection.id,
      itemCount: collection.itemCount,
      newItemCount: collection.newItemCount,
      skipped,
    }
  }

  /** 只标记仍在采集中的批次；爆款内容批次已边采边写入内容时按已有内容结束采集，不标记失败 */
  async markFailed(job: IntelCollectJobData, error: unknown): Promise<void> {
    const message = toErrorMessage(error)
    const collection = await this.collectionRepository.findOne({ where: { id: job.collectionId } })
    if (collection?.kind === IntelCollectionKind.SOCIAL) {
      const completed = await this.socialCollect.completeWithPartial(collection, message)
      if (completed) {
        await this.dispatchFollowUps(completed)
        return
      }
    }
    this.logger.error({
      msg: '采集失败',
      collectionId: job.collectionId,
      reason: message,
    })
    await this.collectionRepository.update(
      { id: job.collectionId, status: IntelCollectionStatus.COLLECTING },
      { status: IntelCollectionStatus.FAILED, error: message },
    )
  }

  /** 状态已提交，再下发校验；重试时按 jobId 去重 */
  private async dispatchFollowUps(collection: IntelCollectionEntity): Promise<void> {
    if (
      collection.status === IntelCollectionStatus.REVIEWING &&
      (collection.reviewStatus === BotReviewStatus.PENDING ||
        collection.reviewStatus === BotReviewStatus.RUNNING)
    ) {
      await this.intelQueue.add(
        JobName.INTEL_REVIEW,
        workspaceJob({ collectionId: collection.id, attempt: collection.reviewAttempt }),
        { jobId: reviewJobId(collection.id, collection.reviewAttempt) },
      )
    }
    // 爆款规律总结只依据采集到的内容，不等 bot 校验结果
    if (
      collection.kind === IntelCollectionKind.SOCIAL &&
      collection.summaryStatus === TrendSummaryStatus.GENERATING
    ) {
      await this.trendSummary.enqueue(collection.id, collection.summaryAttempt)
    }
  }

  private async runCollect(collection: IntelCollectionEntity): Promise<IntelCollectionEntity> {
    const profile = await this.enterpriseProfiles.resolveContentOrNull(collection.profileId)
    const { documents, engine } = await this.collector.collect({
      collectionId: collection.id,
      collector: collection.collector,
      keywords: collection.keywords,
      sourceTypes: collection.sourceTypes,
      profileDigest: profile ? buildEnterpriseProfileDigest(profile) : null,
    })
    const items = runIntelPipeline(documents, new Date().toISOString())
    await this.saveNew(collection, items)
    // 按批次 id 计数而不是用本次插入数：重试时上一次已保存的资料仍属于本批次
    const newItemCount = await this.intelRepository.count({
      where: { collectionId: collection.id },
    })

    const now = new Date()
    const changes: Partial<IntelCollectionEntity> =
      newItemCount > 0
        ? {
            status: IntelCollectionStatus.REVIEWING,
            reviewStatus: BotReviewStatus.PENDING,
            reviewAttempt: 1,
            reviewUpdatedAt: now,
          }
        : { status: IntelCollectionStatus.COMPLETED }
    const update = await this.collectionRepository.update(
      { id: collection.id, status: IntelCollectionStatus.COLLECTING },
      { ...changes, engine, itemCount: items.length, newItemCount, error: null },
    )
    if (update.affected && collection.collector === IntelCollector.AGENT) {
      await this.trace?.feedback(
        { operation: AgentOperation.COLLECT_INTEL, key: collectJobId(collection) },
        {
          kind: AgentFeedbackKind.OUTPUT,
          eventKey: `output-${collection.id}`,
          metrics: { itemCount: items.length, newItemCount, partial: 0 },
        },
      )
    }
    this.logger.log({
      msg: '采集完成',
      collectionId: collection.id,
      engine,
      collected: documents.length,
      itemCount: items.length,
      newItemCount,
      applied: Boolean(update.affected),
    })
    return (await this.collectionRepository.findOne({ where: { id: collection.id } })) ?? collection
  }

  private async saveNew(
    collection: IntelCollectionEntity,
    items: PreparedIntelItem[],
  ): Promise<void> {
    if (items.length === 0) return
    const existing = await this.intelRepository.find({
      where: { contentHash: In(items.map(item => item.contentHash)) },
      select: { contentHash: true },
    })
    const known = new Set(existing.map(item => item.contentHash))
    const fresh = items.filter(item => !known.has(item.contentHash))
    if (fresh.length === 0) return

    await this.intelRepository
      .createQueryBuilder()
      .insert()
      .into(IntelItemEntity)
      .values(
        fresh.map(item => ({
          collectionId: collection.id,
          topicId: collection.topicId,
          market: collection.market,
          language: collection.language,
          title: item.title,
          content: item.content,
          contentHash: item.contentHash,
          sourceType: item.provenance.sourceType,
          sourceUrl: item.provenance.sourceUrl,
          sourceName: item.provenance.sourceName,
          fetchedAt: new Date(item.provenance.fetchedAt),
          publishedAt: item.provenance.publishedAt ? new Date(item.provenance.publishedAt) : null,
        })),
      )
      // 并发采集到同一内容时由唯一索引兜底
      .orIgnore()
      .execute()
  }
}
