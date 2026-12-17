/**
 * @file 审核经验整理服务
 * @description 把同一企业近期生成前审核的中、高严重度问题交给 Agent 归纳为写稿经验，并逐条提交入库审批（来源 video-review，条目类型 review-lesson，幂等键 video-review-lesson:<记录 id>-<序号>）。整理有两种触发：生成前审核完成后，上次完成整理以来新增的问题达到阈值时自动整理；用户手动整理（问题数不少于下限）。同一企业同时只有一条排队或整理中的记录，超过宽限期仍没有存活队列任务的记录视为丢失并标记失败。任务首次执行时快照问题（重试复用同一批问题），Agent 以 jobId 为幂等键；结果保存为 completed 后再提交候选，已完成但尚未提交时重试只补做提交。只统计当前评分规则版本的审核，用户忽略的问题不参与。重试耗尽后由处理器调用 markFailed。
 */
import { randomUUID } from 'crypto'
import { InjectQueue } from '@nestjs/bullmq'
import { Inject, Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { InjectRepository } from '@nestjs/typeorm'
import { type Queue, UnrecoverableError } from 'bullmq'
import { In, IsNull, MoreThan, Repository } from 'typeorm'
import type { QueryDeepPartialEntity } from 'typeorm/query-builder/QueryPartialEntity'
import {
  BotReviewStatus,
  KNOWLEDGE_PROFILE_REQUIRED_HINT,
  KnowledgeCandidateSource,
  KnowledgeEntryKind,
  SCRIPT_REVIEW_RUBRIC_VERSION,
  VIDEO_REVIEW_LESSON_AUTO_THRESHOLD,
  VIDEO_REVIEW_LESSON_MAX_ISSUES,
  VIDEO_REVIEW_LESSON_MIN_ISSUES,
  type VideoReviewLessonOverview,
  type VideoReviewLessonRun,
  type VideoReviewLessonRunPage,
  type VideoReviewLessonRunQuery,
  VideoReviewLessonRunStatus,
  VideoReviewLessonTrigger,
} from '@knowframe/shared'
import { workspaceJob } from '@common/workspace/workspace-job'
import type { Env } from '@configs/env.config'
import { JobName, QueueName } from '@enums/queue.enum'
import { BusinessException } from '@exceptions/business.exception'
import { AGENT_PORT, type AgentPort } from '@integrations/agent/agent.port'
import { EnterpriseProfileQueryService } from '@modules/enterprise/profiles/enterprise-profile-query.service'
import {
  KnowledgeCandidateService,
  type SubmitKnowledgeCandidateInput,
} from '@modules/knowledge/candidates/knowledge-candidate.service'
import { VideoGenerationEntity } from '../entities/video-generation.entity'
import { VideoReviewLessonRunEntity } from '../entities/video-review-lesson-run.entity'
import {
  REVIEW_JOB_OPTIONS,
  type ReviewLessonJobData,
  reviewLessonJobId,
  type VideoReviewJobResult,
} from '../review/video-review.jobs'
import { LIVE_JOB_STATES, toErrorMessage } from '../studio/video-studio.jobs'
import { collectLessonIssues, type ReviewLessonIssue } from './review-lesson-issues'
import {
  buildReviewLessonContent,
  REVIEW_LESSON_KNOWLEDGE_CATEGORY,
  reviewLessonTitle,
  sourceKeyOfReviewLesson,
} from './review-lesson-knowledge'
import {
  type NormalizedReviewLesson,
  normalizeReviewLessons,
  ReviewLessonError,
} from './review-lesson-normalize'
import { buildReviewLessonPrompt, reviewLessonJsonSchema } from './review-lesson-prompt'
import { toVideoReviewLessonRunView } from './video-review-lesson.mapper'

const ACTIVE_STATUSES: readonly VideoReviewLessonRunStatus[] = [
  VideoReviewLessonRunStatus.PENDING,
  VideoReviewLessonRunStatus.RUNNING,
]
/** 新建记录到投递队列任务之间的宽限期，期间没有队列任务不算丢失 */
export const REVIEW_LESSON_LOST_GRACE_MS = 60_000

@Injectable()
export class VideoReviewLessonService {
  private readonly logger = new Logger(VideoReviewLessonService.name)
  private readonly timeoutMs: number

  constructor(
    @InjectRepository(VideoReviewLessonRunEntity)
    private readonly runRepository: Repository<VideoReviewLessonRunEntity>,
    @InjectRepository(VideoGenerationEntity)
    private readonly generationRepository: Repository<VideoGenerationEntity>,
    @InjectQueue(QueueName.VIDEO_REVIEW)
    private readonly reviewQueue: Queue<ReviewLessonJobData>,
    @Inject(AGENT_PORT) private readonly agent: AgentPort,
    private readonly candidates: KnowledgeCandidateService,
    private readonly enterpriseProfiles: EnterpriseProfileQueryService,
    config: ConfigService<Env, true>,
  ) {
    this.timeoutMs = config.get('VIDEO_REVIEW_LESSON_TIMEOUT_MS', { infer: true })
  }

  async overview(): Promise<VideoReviewLessonOverview> {
    const [latest] = await this.runRepository.find({ order: { createdAt: 'DESC' }, take: 1 })
    const issues = await this.newIssues(new Date())
    return {
      rubricVersion: SCRIPT_REVIEW_RUBRIC_VERSION,
      newIssueCount: issues.length,
      threshold: VIDEO_REVIEW_LESSON_AUTO_THRESHOLD,
      minIssues: VIDEO_REVIEW_LESSON_MIN_ISSUES,
      latestRun: latest ? toVideoReviewLessonRunView(latest) : null,
    }
  }

  async list(query: VideoReviewLessonRunQuery): Promise<VideoReviewLessonRunPage> {
    const [rows, total] = await this.runRepository.findAndCount({
      order: { createdAt: 'DESC' },
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    })
    return {
      items: rows.map(toVideoReviewLessonRunView),
      total,
      page: query.page,
      pageSize: query.pageSize,
    }
  }

  /** 用户手动整理：已有整理进行中或新增问题不足时返回 409 */
  async createManual(): Promise<VideoReviewLessonRun> {
    if (await this.activeRun()) throw BusinessException.invalidState('已有审核经验整理在进行中')
    const now = new Date()
    const count = (await this.newIssues(now)).length
    if (count < VIDEO_REVIEW_LESSON_MIN_ISSUES) {
      throw BusinessException.invalidState(
        `上次整理后新增的中、高严重度问题只有 ${count} 条，至少需要 ${VIDEO_REVIEW_LESSON_MIN_ISSUES} 条`,
      )
    }
    const run = await this.start(VideoReviewLessonTrigger.MANUAL, now)
    if (!run) throw BusinessException.invalidState('已有审核经验整理在进行中')
    return toVideoReviewLessonRunView(run)
  }

  /** 生成前审核完成后调用；新增问题达到阈值时自动整理，出错只记录日志，不影响审核结果 */
  async triggerIfDue(): Promise<void> {
    try {
      if (await this.activeRun()) return
      const now = new Date()
      const count = (await this.newIssues(now)).length
      if (count < VIDEO_REVIEW_LESSON_AUTO_THRESHOLD) return
      const run = await this.start(VideoReviewLessonTrigger.AUTO, now)
      if (run)
        this.logger.log({ msg: '新增审核问题达到阈值，已自动整理审核经验', runId: run.id, count })
    } catch (error) {
      this.logger.warn({ msg: '检查审核经验自动整理失败', reason: toErrorMessage(error) })
    }
  }

  async run(data: ReviewLessonJobData, jobId: string): Promise<VideoReviewJobResult> {
    const run = await this.runRepository.findOne({ where: { id: data.runId } })
    if (run?.status === VideoReviewLessonRunStatus.COMPLETED && run.candidateIds === null) {
      return this.submitCandidates(run)
    }
    if (!run || !ACTIVE_STATUSES.includes(run.status)) {
      this.logger.warn({ msg: '跳过已结束的审核经验整理', runId: data.runId, status: run?.status })
      return { id: data.runId, skipped: true }
    }
    const started = await this.runRepository.update(
      { id: run.id, status: In(ACTIVE_STATUSES) },
      { status: VideoReviewLessonRunStatus.RUNNING },
    )
    if (!started.affected) return { id: run.id, skipped: true }

    const issues = run.issues ?? (await this.snapshot(run))
    const refs = issues.map(issue => issue.ref)
    const result = await this.agent.summarizeReviewLessons({
      idempotencyKey: jobId,
      prompt: buildReviewLessonPrompt(issues),
      outputSchema: reviewLessonJsonSchema(refs),
      timeoutMs: this.timeoutMs,
    })
    const lessons = this.normalize(result.output, new Set(refs), run.id)
    const update = await this.runRepository.update(
      { id: run.id, status: VideoReviewLessonRunStatus.RUNNING },
      {
        status: VideoReviewLessonRunStatus.COMPLETED,
        // jsonb 列的嵌套类型无法满足 TypeORM 的深层 Partial 类型
        lessons: lessons as QueryDeepPartialEntity<VideoReviewLessonRunEntity>['lessons'],
        candidateIds: null,
        error: null,
        completedAt: new Date(),
      },
    )
    this.logger.log({
      msg: '审核经验整理完成',
      runId: run.id,
      engine: result.engine,
      issueCount: issues.length,
      lessonCount: lessons.length,
      applied: Boolean(update.affected),
    })
    if (!update.affected) return { id: run.id, skipped: true }
    const saved = await this.runRepository.findOne({ where: { id: run.id } })
    if (!saved) return { id: run.id, skipped: true }
    return this.submitCandidates(saved)
  }

  /** 只标记仍在排队或整理中的记录 */
  async markFailed(data: ReviewLessonJobData, error: unknown): Promise<void> {
    const message = toErrorMessage(error)
    this.logger.error({ msg: '审核经验整理失败', runId: data.runId, reason: message })
    await this.runRepository.update(
      { id: data.runId, status: In(ACTIVE_STATUSES) },
      { status: VideoReviewLessonRunStatus.FAILED, error: message },
    )
  }

  /** 进行中的记录；超过宽限期仍没有存活队列任务的记录标记为失败，不再阻塞新的整理 */
  private async activeRun(): Promise<VideoReviewLessonRunEntity | null> {
    const run = await this.runRepository.findOne({ where: { status: In(ACTIVE_STATUSES) } })
    if (!run) return null
    if (Date.now() - run.createdAt.getTime() < REVIEW_LESSON_LOST_GRACE_MS) return run
    const state = await this.reviewQueue.getJobState(reviewLessonJobId(run.id))
    if (LIVE_JOB_STATES.has(state)) return run
    await this.runRepository.update(
      { id: run.id, status: In(ACTIVE_STATUSES) },
      { status: VideoReviewLessonRunStatus.FAILED, error: '整理任务已丢失，请重新整理' },
    )
    this.logger.warn({ msg: '审核经验整理任务已丢失，标记为失败', runId: run.id, state })
    return null
  }

  /** 新建记录并投递任务；并发新建时由部分唯一索引兜底，未插入时返回 null */
  private async start(
    trigger: VideoReviewLessonTrigger,
    cutoffAt: Date,
  ): Promise<VideoReviewLessonRunEntity | null> {
    const id = randomUUID()
    const inserted = await this.runRepository
      .createQueryBuilder()
      .insert()
      .into(VideoReviewLessonRunEntity)
      .values({ id, trigger, status: VideoReviewLessonRunStatus.PENDING, cutoffAt })
      .orIgnore()
      .returning(['id'])
      .execute()
    if ((inserted.raw as Array<{ id: string }>).length === 0) return null
    const jobId = reviewLessonJobId(id)
    try {
      await this.reviewQueue.add(JobName.REVIEW_LESSONS_SUMMARIZE, workspaceJob({ runId: id }), {
        ...REVIEW_JOB_OPTIONS,
        jobId,
      })
    } catch (error) {
      await this.runRepository.update(
        { id, status: VideoReviewLessonRunStatus.PENDING },
        {
          status: VideoReviewLessonRunStatus.FAILED,
          error: toErrorMessage(error, '下发整理任务失败：'),
        },
      )
      throw error
    }
    this.logger.log({ msg: '已提交审核经验整理', runId: id, trigger, jobId })
    return this.runRepository.findOne({ where: { id } })
  }

  /** 最近一次完成整理的截止时间；失败的整理不推进统计起点 */
  private async lastCutoff(): Promise<Date | null> {
    const [last] = await this.runRepository.find({
      where: { status: VideoReviewLessonRunStatus.COMPLETED },
      order: { cutoffAt: 'DESC' },
      take: 1,
    })
    return last?.cutoffAt ?? null
  }

  private async newIssues(until: Date, max?: number): Promise<ReviewLessonIssue[]> {
    const after = await this.lastCutoff()
    // 审核完成时间与 scriptReviewUpdatedAt 同时写入，先按它粗筛，再按评分表精确筛选
    const generations = await this.generationRepository.find({
      where: {
        scriptReviewStatus: BotReviewStatus.COMPLETED,
        ...(after && { scriptReviewUpdatedAt: MoreThan(after) }),
      },
      select: {
        id: true,
        scriptReviewScorecard: true,
        scriptReviewSuggestions: true,
        contentTemplate: true,
        placement: true,
      },
    })
    return collectLessonIssues(
      generations.map(generation => ({
        id: generation.id,
        scorecard: generation.scriptReviewScorecard,
        suggestions: generation.scriptReviewSuggestions,
        contentTemplate: generation.contentTemplate,
        placement: generation.placement,
      })),
      { rubricVersion: SCRIPT_REVIEW_RUBRIC_VERSION, after, until },
      max,
    )
  }

  /** 首次执行时固定交给 Agent 的问题；问题不足时不推进统计起点，直接判定失败 */
  private async snapshot(run: VideoReviewLessonRunEntity): Promise<ReviewLessonIssue[]> {
    const issues = await this.newIssues(run.cutoffAt, VIDEO_REVIEW_LESSON_MAX_ISSUES)
    if (issues.length < VIDEO_REVIEW_LESSON_MIN_ISSUES) {
      throw new UnrecoverableError(
        `上次整理后新增的中、高严重度问题只有 ${issues.length} 条，至少需要 ${VIDEO_REVIEW_LESSON_MIN_ISSUES} 条`,
      )
    }
    const saved = await this.runRepository.update(
      { id: run.id, status: VideoReviewLessonRunStatus.RUNNING, issues: IsNull() },
      {
        issues: issues as QueryDeepPartialEntity<VideoReviewLessonRunEntity>['issues'],
        issueCount: issues.length,
      },
    )
    if (saved.affected) return issues
    const current = await this.runRepository.findOne({ where: { id: run.id } })
    return current?.issues ?? issues
  }

  private normalize(
    output: Record<string, unknown>,
    refs: ReadonlySet<string>,
    runId: string,
  ): NormalizedReviewLesson[] {
    try {
      return normalizeReviewLessons(output, refs)
    } catch (error) {
      // 同一批问题重试大概率得到同样不可用的结果
      if (error instanceof ReviewLessonError) {
        this.logger.warn({ msg: '审核经验不可用', runId, reason: error.message })
        throw new UnrecoverableError(error.message)
      }
      throw error
    }
  }

  /** 逐条提交入库审批；记录候选 id 后不再重复提交 */
  private async submitCandidates(run: VideoReviewLessonRunEntity): Promise<VideoReviewJobResult> {
    const inputs = await this.candidateInputs(run)
    const submitted = inputs.length > 0 ? await this.candidates.submit(inputs) : null
    const candidateIds = inputs
      .map(input => submitted?.candidateIds.get(input.sourceKey))
      .filter((id): id is string => Boolean(id))
    await this.runRepository.update({ id: run.id, candidateIds: IsNull() }, { candidateIds })
    this.logger.log({
      msg: '审核经验已提交入库审批',
      runId: run.id,
      lessonCount: run.lessons.length,
      candidateCount: candidateIds.length,
      created: submitted?.created ?? 0,
    })
    return { id: run.id, skipped: false, candidateId: candidateIds[0] ?? null }
  }

  private async candidateInputs(
    run: VideoReviewLessonRunEntity,
  ): Promise<SubmitKnowledgeCandidateInput[]> {
    if (run.lessons.length === 0) return []
    const profileId = await this.enterpriseProfiles.resolveKnowledgeOwner(null)
    if (!profileId) {
      this.logger.warn({
        msg: '没有企业画像，跳过审核经验入库提交',
        runId: run.id,
        reason: KNOWLEDGE_PROFILE_REQUIRED_HINT,
      })
      return []
    }
    const byRef = new Map((run.issues ?? []).map(issue => [issue.ref, issue]))
    return run.lessons.map((lesson, index) => {
      const support = lesson.issueRefs
        .map(ref => byRef.get(ref))
        .filter((issue): issue is ReviewLessonIssue => Boolean(issue))
      return {
        source: KnowledgeCandidateSource.VIDEO_REVIEW,
        sourceRef: run.id,
        sourceKey: sourceKeyOfReviewLesson(run.id, index),
        kind: KnowledgeEntryKind.REVIEW_LESSON,
        title: reviewLessonTitle(lesson),
        content: buildReviewLessonContent(lesson, support),
        sourceUrl: null,
        category: REVIEW_LESSON_KNOWLEDGE_CATEGORY,
        profileId,
        metadata: {
          runId: run.id,
          group: lesson.group,
          rule: lesson.rule,
          occurrences: lesson.occurrences,
          rubricVersion: SCRIPT_REVIEW_RUBRIC_VERSION,
          generationIds: [...new Set(support.map(issue => issue.generationId))],
          cutoffAt: run.cutoffAt.toISOString(),
          inferred: true,
        },
        scorecard: null,
      }
    })
  }
}
