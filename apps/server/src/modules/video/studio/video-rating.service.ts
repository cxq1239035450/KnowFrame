/**
 * @file 成片与评分服务
 * @description 视频工作室的成片列表、用户上传成片（multer 临时文件，按内容 sha256 在企业内去重后写入本企业的存储路径）、成片媒体定位（只确认存在与大小，内容由媒体交付服务流式写出），以及 5 维度评分的提交（同一评分人对同一成片 upsert）、查询与汇总。成片文件本体通过存储接口读写。自生成片的五维评分按成片编号归因，不传递评分人和评语。
 */
import { Inject, Injectable, Optional } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Between, type FindOperator, LessThanOrEqual, MoreThanOrEqual, Repository } from 'typeorm'
import { z } from 'zod'
import {
  AgentFeedbackKind,
  AgentOperation,
  type PageResult,
  type PaginationQuery,
  type UploadVideoRenderRequest,
  type UploadVideoRenderResult,
  type UpsertVideoRatingRequest,
  type UpsertVideoRatingResult,
  type VideoRating,
  type VideoRatingListQuery,
  type VideoRatingScores,
  type VideoRatingSummary,
  type VideoRatingSummaryQuery,
  type VideoRender,
  VideoRenderSource,
} from '@knowframe/shared'
import { AgentTraceService } from '@common/agent-trace/agent-trace.service'
import { currentWorkspaceId } from '@common/workspace/workspace-context'
import { BusinessException } from '@exceptions/business.exception'
import { STORAGE_PORT, type StoragePort } from '@integrations/storage/storage.port'
import { isUniqueViolation } from '@utils/db-error.util'
import { toPageResult, toSkipTake } from '@utils/pagination.util'
import { VideoRatingEntity } from '../entities/video-rating.entity'
import { VideoRenderEntity } from '../entities/video-render.entity'
import type { StoredMedia } from './media.util'
import { summarizeRatings } from './rating-summary'
import { inspectUploadedVideo, type UploadedVideoFile } from './video-upload'
import {
  EMPTY_RATING_STATS,
  type RenderRatingStats,
  toVideoRatingView,
  toVideoRenderView,
} from './video-studio.mapper'

const RatingStatsRowsSchema = z.array(
  z.object({
    renderId: z.string(),
    ratingCount: z.coerce.number().int(),
    lastRatedAt: z.coerce.date().nullable(),
  }),
)

// xmax = 0 只在本条语句新插入的行上成立，借此区分新建与覆盖
const UpsertRowsSchema = z.array(z.object({ id: z.string(), created: z.boolean() })).length(1)

const UPSERT_RATING_SQL = `
INSERT INTO video_ratings
  (render_id, rater_id, score_hook, score_script, score_visual, score_audio, score_pacing, tags, comment)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9)
ON CONFLICT (render_id, rater_id) DO UPDATE SET
  score_hook = EXCLUDED.score_hook,
  score_script = EXCLUDED.score_script,
  score_visual = EXCLUDED.score_visual,
  score_audio = EXCLUDED.score_audio,
  score_pacing = EXCLUDED.score_pacing,
  tags = EXCLUDED.tags,
  comment = EXCLUDED.comment,
  updated_at = now()
RETURNING id, (xmax = 0) AS created`

const RATING_STATS_SQL = `
SELECT render_id AS "renderId", COUNT(*) AS "ratingCount", MAX(updated_at) AS "lastRatedAt"
FROM video_ratings
WHERE render_id = ANY($1::uuid[])
GROUP BY render_id`

const scoresOf = (rating: VideoRatingEntity): VideoRatingScores => ({
  hook: rating.scoreHook,
  script: rating.scoreScript,
  visual: rating.scoreVisual,
  audio: rating.scoreAudio,
  pacing: rating.scorePacing,
})

function createdAtFilter(since?: string, until?: string): FindOperator<Date> | undefined {
  if (since && until) return Between(new Date(since), new Date(until))
  if (since) return MoreThanOrEqual(new Date(since))
  if (until) return LessThanOrEqual(new Date(until))
  return undefined
}

@Injectable()
export class VideoRatingService {
  constructor(
    @InjectRepository(VideoRenderEntity)
    private readonly renderRepository: Repository<VideoRenderEntity>,
    @InjectRepository(VideoRatingEntity)
    private readonly ratingRepository: Repository<VideoRatingEntity>,
    @Inject(STORAGE_PORT) private readonly storage: StoragePort,
    @Optional() private readonly trace?: AgentTraceService,
  ) {}

  async listRenders(query: PaginationQuery): Promise<PageResult<VideoRender>> {
    const [renders, total] = await this.renderRepository.findAndCount({
      order: { createdAt: 'DESC', id: 'DESC' },
      ...toSkipTake(query),
    })
    const stats = await this.ratingStats(renders.map(render => render.id))
    const items = renders.map(render =>
      toVideoRenderView(render, stats.get(render.id) ?? EMPTY_RATING_STATS),
    )
    return toPageResult(items, total, query)
  }

  async uploadRender(
    file: UploadedVideoFile | undefined,
    input: UploadVideoRenderRequest,
  ): Promise<UploadVideoRenderResult> {
    const { path, sniffed, sha256: digest, bytes } = await inspectUploadedVideo(file)
    const owner = currentWorkspaceId()
    if (!owner) throw BusinessException.invalidState('请先选择企业工作空间')
    const existing = await this.renderRepository.findOne({ where: { sha256: digest } })
    if (existing) return { render: await this.renderView(existing), created: false }

    // 相同文件在不同企业拥有独立的存储路径，旧成片仍按已保存的路径读取。
    const storageKey = `video-studio/uploads/${owner}/${digest}.${sniffed.extension}`
    await this.storage.putFile({
      key: storageKey,
      filePath: path,
      contentType: sniffed.contentType,
    })
    const render = this.renderRepository.create({
      source: VideoRenderSource.UPLOADED,
      generationId: null,
      title: input.title ?? null,
      topic: input.topic ?? null,
      storageKey,
      contentType: sniffed.contentType,
      bytes,
      sha256: digest,
      width: null,
      height: null,
      renderEngine: null,
    })
    try {
      const saved = await this.renderRepository.save(render)
      return { render: toVideoRenderView(saved, EMPTY_RATING_STATS), created: true }
    } catch (error) {
      if (!isUniqueViolation(error)) throw error
      const raced = await this.renderRepository.findOne({ where: { sha256: digest } })
      if (!raced) throw error
      return { render: await this.renderView(raced), created: false }
    }
  }

  async getRenderMedia(id: string): Promise<StoredMedia> {
    const render = await this.findRenderOrFail(id)
    const stat = await this.storage.stat(render.storageKey)
    if (!stat) throw BusinessException.notFound('成片文件', id)
    return { key: render.storageKey, contentType: render.contentType, size: stat.size }
  }

  async upsertRating(input: UpsertVideoRatingRequest): Promise<UpsertVideoRatingResult> {
    const render = await this.findRenderOrFail(input.renderId)
    const { scores } = input
    const raw: unknown = await this.ratingRepository.query(UPSERT_RATING_SQL, [
      input.renderId,
      input.raterId,
      scores.hook,
      scores.script,
      scores.visual,
      scores.audio,
      scores.pacing,
      JSON.stringify(input.tags),
      input.comment ?? null,
    ])
    const [row] = UpsertRowsSchema.parse(raw)
    if (!row) throw new Error('写入评分未返回结果')
    const rating = await this.ratingRepository.findOne({ where: { id: row.id } })
    if (!rating) throw BusinessException.notFound('评分', row.id)
    if (render.source === VideoRenderSource.GENERATED && render.generationId) {
      await this.trace?.feedback(
        { operation: AgentOperation.DRAFT_VIDEO_SCRIPT, artifactId: render.id },
        {
          kind: AgentFeedbackKind.RATING,
          eventKey: `rating-${rating.id}-${rating.updatedAt.getTime()}`,
          artifactId: render.id,
          metrics: scoresOf(rating),
        },
      )
    }
    return { rating: toVideoRatingView(rating), created: row.created }
  }

  async listRatings(query: VideoRatingListQuery): Promise<PageResult<VideoRating>> {
    const [ratings, total] = await this.ratingRepository.findAndCount({
      where: {
        ...(query.renderId && { renderId: query.renderId }),
        ...(query.raterId && { raterId: query.raterId }),
      },
      order: { createdAt: 'DESC', id: 'DESC' },
      ...toSkipTake(query),
    })
    return toPageResult(ratings.map(toVideoRatingView), total, query)
  }

  async summary(query: VideoRatingSummaryQuery): Promise<VideoRatingSummary> {
    let render: VideoRatingSummary['render'] = null
    if (query.renderId) {
      const entity = await this.findRenderOrFail(query.renderId)
      render = { id: entity.id, title: entity.title, topic: entity.topic }
    }
    const createdAt = createdAtFilter(query.since, query.until)
    const ratings = await this.ratingRepository.find({
      where: {
        ...(query.renderId && { renderId: query.renderId }),
        ...(createdAt && { createdAt }),
      },
      order: { createdAt: 'DESC', id: 'DESC' },
      take: query.limit,
    })
    const summary = summarizeRatings(
      ratings.map(rating => ({
        scores: scoresOf(rating),
        tags: rating.tags,
        comment: rating.comment,
        createdAt: rating.createdAt,
      })),
    )
    return { render, ...summary }
  }

  private async findRenderOrFail(id: string): Promise<VideoRenderEntity> {
    const render = await this.renderRepository.findOne({ where: { id } })
    if (!render) throw BusinessException.notFound('成片', id)
    return render
  }

  private async renderView(render: VideoRenderEntity): Promise<VideoRender> {
    const stats = await this.ratingStats([render.id])
    return toVideoRenderView(render, stats.get(render.id) ?? EMPTY_RATING_STATS)
  }

  private async ratingStats(renderIds: string[]): Promise<Map<string, RenderRatingStats>> {
    if (renderIds.length === 0) return new Map()
    const raw: unknown = await this.ratingRepository.query(RATING_STATS_SQL, [renderIds])
    return new Map(
      RatingStatsRowsSchema.parse(raw).map(row => [
        row.renderId,
        { ratingCount: row.ratingCount, lastRatedAt: row.lastRatedAt },
      ]),
    )
  }
}
