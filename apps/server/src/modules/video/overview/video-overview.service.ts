/**
 * @file 视频概览服务
 * @description 为首页看板统计视频模块的数据：视频生成、成片、已发布（含累计播放）与视频分析数量，失败与待渲染数，脚本与分析的 Bot 评分表健康度，最近的生成 / 分析 / 发布记录，用户时区下近几天新建生成与成功发布的趋势，以及顶部通知铃铛的脚本 / 渲染 / 分析 / 发布任务动态。只读，由 VideoModule 导出给首页模块。
 */
import { Injectable } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { In, IsNull, MoreThanOrEqual, Not, Repository } from 'typeorm'
import {
  BotReviewStatus,
  type DashboardOverview,
  type TaskActivityGroup,
  VideoAnalysisStatus,
  VideoGenerationStatus,
  VideoPublicationStatus,
} from '@knowframe/shared'
import { countByDay, type DayRange } from '@utils/day-range.util'
import { groupTaskActivities } from '@utils/task-activity.util'
import { VideoAnalysisEntity } from '../entities/video-analysis.entity'
import { VideoGenerationEntity } from '../entities/video-generation.entity'
import { VideoPublicationEntity } from '../entities/video-publication.entity'
import { VideoRenderEntity } from '../entities/video-render.entity'
import { toVideoOverview } from './video-overview'
import { analysisTask, generationTask, publicationTask } from './video-task-activities'

/** 一次发布最多同时投放的位置数，按成片合并动态前多取这么多倍的发布记录 */
const PUBLICATIONS_PER_ACTIVITY = 8

@Injectable()
export class VideoOverviewService {
  constructor(
    @InjectRepository(VideoGenerationEntity)
    private readonly generationRepository: Repository<VideoGenerationEntity>,
    @InjectRepository(VideoRenderEntity)
    private readonly renderRepository: Repository<VideoRenderEntity>,
    @InjectRepository(VideoAnalysisEntity)
    private readonly analysisRepository: Repository<VideoAnalysisEntity>,
    @InjectRepository(VideoPublicationEntity)
    private readonly publicationRepository: Repository<VideoPublicationEntity>,
  ) {}

  async overview(range: DayRange, activityLimit: number): Promise<DashboardOverview> {
    const published = { status: VideoPublicationStatus.PUBLISHED }
    const [
      generationCount,
      renderCount,
      publishedCount,
      publishedViews,
      analysisCount,
      failedGenerationCount,
      scriptedCount,
      failedAnalysisCount,
      failedPublicationCount,
      recentGenerations,
      recentAnalyses,
      recentPublications,
      reviewedGenerations,
      reviewedAnalyses,
      generationTrend,
      publicationTrend,
    ] = await Promise.all([
      this.generationRepository.count(),
      this.renderRepository.count(),
      this.publicationRepository.count({ where: published }),
      this.sumPublishedViews(),
      this.analysisRepository.count(),
      this.generationRepository.count({ where: { status: VideoGenerationStatus.FAILED } }),
      this.generationRepository.count({ where: { status: VideoGenerationStatus.SCRIPTED } }),
      this.analysisRepository.count({ where: { status: VideoAnalysisStatus.FAILED } }),
      this.publicationRepository.count({ where: { status: VideoPublicationStatus.FAILED } }),
      this.generationRepository.find({
        select: { id: true, title: true, inputText: true, status: true, createdAt: true },
        order: { createdAt: 'DESC', id: 'DESC' },
        take: activityLimit,
      }),
      this.analysisRepository.find({
        select: { id: true, title: true, status: true, createdAt: true },
        order: { createdAt: 'DESC', id: 'DESC' },
        take: activityLimit,
      }),
      this.publicationRepository.find({
        select: {
          id: true,
          renderId: true,
          title: true,
          placement: true,
          status: true,
          publishedAt: true,
          createdAt: true,
        },
        order: { createdAt: 'DESC', id: 'DESC' },
        take: activityLimit * PUBLICATIONS_PER_ACTIVITY,
      }),
      this.generationRepository.find({
        select: { id: true, scriptReviewScorecard: true },
        where: { scriptReviewScorecard: Not(IsNull()) },
      }),
      this.analysisRepository.find({
        select: { id: true, reviewScorecard: true },
        where: { reviewScorecard: Not(IsNull()) },
      }),
      countByDay(this.generationRepository.createQueryBuilder('t'), 't.createdAt', range),
      countByDay(
        this.publicationRepository
          .createQueryBuilder('t')
          .where('t.status = :status', { status: VideoPublicationStatus.PUBLISHED }),
        't.publishedAt',
        range,
      ),
    ])
    return toVideoOverview({
      generationCount,
      renderCount,
      publishedCount,
      publishedViews,
      analysisCount,
      failedGenerationCount,
      scriptedCount,
      failedAnalysisCount,
      failedPublicationCount,
      recentGenerations,
      recentAnalyses,
      recentPublications,
      scorecards: [
        ...reviewedGenerations.map(item => item.scriptReviewScorecard),
        ...reviewedAnalyses.map(item => item.reviewScorecard),
      ],
      generationTrend,
      publicationTrend,
    })
  }

  /** 只读：运行中与 since 之后结束的脚本 / 渲染、视频分析与发布，供顶部通知铃铛 */
  async taskActivities(since: Date, limit: number): Promise<TaskActivityGroup> {
    const recent = MoreThanOrEqual(since)
    const order = { updatedAt: 'DESC', id: 'DESC' } as const
    const activeReview = In([BotReviewStatus.PENDING, BotReviewStatus.RUNNING])
    const [generations, analyses, publications] = await Promise.all([
      this.generationRepository.find({
        select: {
          id: true,
          title: true,
          inputText: true,
          status: true,
          failedStage: true,
          error: true,
          attempt: true,
          scriptReviewStatus: true,
          createdAt: true,
          updatedAt: true,
        },
        where: [
          {
            status: In([
              VideoGenerationStatus.PENDING,
              VideoGenerationStatus.SCRIPTING,
              VideoGenerationStatus.RENDERING,
              VideoGenerationStatus.COMPOSING,
            ]),
          },
          { status: VideoGenerationStatus.SCRIPTED, scriptReviewStatus: activeReview },
          {
            status: In([
              VideoGenerationStatus.SCRIPTED,
              VideoGenerationStatus.CLIPS_READY,
              VideoGenerationStatus.RENDERED,
              VideoGenerationStatus.FAILED,
            ]),
            updatedAt: recent,
          },
        ],
        order,
        take: limit * 2,
      }),
      this.analysisRepository.find({
        select: {
          id: true,
          title: true,
          status: true,
          error: true,
          attempt: true,
          reviewStatus: true,
          createdAt: true,
          updatedAt: true,
        },
        where: [
          { status: In([VideoAnalysisStatus.PENDING, VideoAnalysisStatus.ANALYZING]) },
          { status: VideoAnalysisStatus.ANALYZED, reviewStatus: activeReview },
          {
            status: In([VideoAnalysisStatus.ANALYZED, VideoAnalysisStatus.FAILED]),
            updatedAt: recent,
          },
        ],
        order,
        take: limit * 2,
      }),
      this.publicationRepository.find({
        select: {
          id: true,
          renderId: true,
          title: true,
          placement: true,
          status: true,
          error: true,
          attempt: true,
          publishedAt: true,
          createdAt: true,
          updatedAt: true,
        },
        // 数据同步会刷新已发布记录的 updatedAt，已发布的按发布时间回看
        where: [
          { status: VideoPublicationStatus.PUBLISHING },
          { status: VideoPublicationStatus.PUBLISHED, publishedAt: recent },
          { status: VideoPublicationStatus.FAILED, updatedAt: recent },
        ],
        order,
        take: limit * 2,
      }),
    ])
    return groupTaskActivities(
      [
        ...generations.map(generationTask),
        ...analyses.map(analysisTask),
        ...publications.map(publicationTask),
      ],
      limit,
    )
  }

  private async sumPublishedViews(): Promise<number> {
    const row = await this.publicationRepository
      .createQueryBuilder('t')
      .select('COALESCE(SUM(t.views), 0)', 'views')
      .where('t.status = :status', { status: VideoPublicationStatus.PUBLISHED })
      .getRawOne<{ views: string | number }>()
    return Number(row?.views ?? 0)
  }
}
