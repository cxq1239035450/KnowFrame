/**
 * @file 成片与评分服务
 * @description 视频工作室的成片列表、用户上传成片（按内容 sha256 去重）、成片媒体读取，以及 5 维度评分的提交（同一评分人对同一成片 upsert）、查询与汇总。成片文件本体通过存储接口读写。
 */
import { HttpStatus, Inject, Injectable } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Between, type FindOperator, LessThanOrEqual, MoreThanOrEqual, Repository } from 'typeorm'
import { z } from 'zod'
import {
  ErrorCode,
  type PageResult,
  type PaginationQuery,
  type UploadVideoRenderRequest,
  type UploadVideoRenderResult,
  type UpsertVideoRatingRequest,
  type UpsertVideoRatingResult,
  VIDEO_MAX_UPLOAD_BYTES,
  type VideoRating,
  type VideoRatingListQuery,
  type VideoRatingScores,
  type VideoRatingSummary,
  type VideoRatingSummaryQuery,
  type VideoRender,
  VideoRenderSource,
} from '@knowframe/shared'
import { BusinessException } from '@exceptions/business.exception'
import { STORAGE_PORT, type StoragePort } from '@integrations/storage/storage.port'
import { isUniqueViolation } from '@utils/db-error.util'
import { sha256 } from '@utils/hash.util'
import { toPageResult, toSkipTake } from '@utils/pagination.util'
import { VideoRatingEntity } from '../entities/video-rating.entity'
import { VideoRenderEntity } from '../entities/video-render.entity'
import { sniffVideo, type StoredObject } from './media.util'
import { summarizeRatings } from './rating-summary'
import {
  EMPTY_RATING_STATS,
  type RenderRatingStats,
  toVideoRatingView,
  toVideoRenderView,
} from './video-studio.mapper'

/** multer 解析出的上传文件中本服务用到的部分 */
export interface UploadedVideo {
  buffer: Buffer
  size: number
}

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

const validationFailed = (message: string): BusinessException =>
  new BusinessException(ErrorCode.VALIDATION_FAILED, message, HttpStatus.BAD_REQUEST)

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
    file: UploadedVideo | undefined,
    input: UploadVideoRenderRequest,
  ): Promise<UploadVideoRenderResult> {
    if (!file || file.buffer.length === 0) throw validationFailed('请上传视频文件')
    if (file.size > VIDEO_MAX_UPLOAD_BYTES || file.buffer.length > VIDEO_MAX_UPLOAD_BYTES) {
      throw validationFailed(`视频不能超过 ${VIDEO_MAX_UPLOAD_BYTES / 1024 / 1024} MB`)
    }
    const sniffed = sniffVideo(file.buffer)
    if (!sniffed) throw validationFailed('只支持 MP4、MOV、WebM 视频')

    const digest = sha256(file.buffer)
    const existing = await this.renderRepository.findOne({ where: { sha256: digest } })
    if (existing) return { render: await this.renderView(existing), created: false }

    // key 由内容哈希决定，重复上传只会覆盖为相同内容
    const storageKey = `video-studio/uploads/${digest}.${sniffed.extension}`
    await this.storage.put({ key: storageKey, body: file.buffer, contentType: sniffed.contentType })
    const render = this.renderRepository.create({
      source: VideoRenderSource.UPLOADED,
      generationId: null,
      title: input.title ?? null,
      topic: input.topic ?? null,
      storageKey,
      contentType: sniffed.contentType,
      bytes: file.buffer.length,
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

  async getRenderMedia(id: string): Promise<StoredObject> {
    const render = await this.findRenderOrFail(id)
    const body = await this.storage.get(render.storageKey)
    if (!body) throw BusinessException.notFound('成片文件', id)
    return { body, contentType: render.contentType }
  }

  async upsertRating(input: UpsertVideoRatingRequest): Promise<UpsertVideoRatingResult> {
    await this.findRenderOrFail(input.renderId)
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
