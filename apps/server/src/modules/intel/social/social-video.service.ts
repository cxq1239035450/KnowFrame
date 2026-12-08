/**
 * @file 爆款内容查询服务
 * @description 爆款内容的分页列表（可按版位、平台、行业采集配置、内容标签或 Hashtag、市场、语言、采集批次与时间过滤，按最近发布或播放量排序）与详情，并附带所属行业采集配置的名称。按批次过滤使用批次记录的内容 id（含之前已采集过、本批次再次采集到的内容）；标签过滤不区分大小写地匹配中文内容标签或原帖 Hashtag；时间过滤与最近排序在发布时间未知时按最近采集时间。只读，不负责采集。
 */
import { Injectable } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { In, Repository, type SelectQueryBuilder } from 'typeorm'
import {
  normalizeHashtag,
  type PageResult,
  type SocialVideo,
  type SocialVideoListQuery,
  SocialVideoSort,
} from '@knowframe/shared'
import { BusinessException } from '@exceptions/business.exception'
import { toPageResult, toSkipTake } from '@utils/pagination.util'
import { IntelCollectionEntity } from '../entities/intel-collection.entity'
import { IntelSocialVideoEntity } from '../entities/intel-social-video.entity'
import { IntelTopicEntity } from '../entities/intel-topic.entity'
import { toSocialVideoView } from '../intel.mapper'
import { loadTopicNames, topicNameOf } from '../topics/topic-names'

const RECENT_AT = 'COALESCE(video.published_at, video.last_seen_at)'

const TAG_MATCH = `EXISTS (
  SELECT 1 FROM jsonb_array_elements_text(video.content_tags || video.hashtags) AS tag(value)
  WHERE lower(tag.value) IN (lower(:tag), lower(:hashtag))
)`

@Injectable()
export class SocialVideoService {
  constructor(
    @InjectRepository(IntelSocialVideoEntity)
    private readonly videoRepository: Repository<IntelSocialVideoEntity>,
    @InjectRepository(IntelTopicEntity)
    private readonly topicRepository: Repository<IntelTopicEntity>,
    @InjectRepository(IntelCollectionEntity)
    private readonly collectionRepository: Repository<IntelCollectionEntity>,
  ) {}

  async list(query: SocialVideoListQuery): Promise<PageResult<SocialVideo>> {
    const builder = this.videoRepository.createQueryBuilder('video')
    if (!(await this.applyFilters(builder, query))) return toPageResult([], 0, query)

    if (query.sort === SocialVideoSort.VIEWS) {
      builder.orderBy('video.views', 'DESC', 'NULLS LAST').addOrderBy(RECENT_AT, 'DESC')
    } else {
      builder.orderBy(RECENT_AT, 'DESC')
    }
    const { skip, take } = toSkipTake(query)
    const [videos, total] = await builder
      .addOrderBy('video.id', 'DESC')
      .offset(skip)
      .limit(take)
      .getManyAndCount()
    const names = await loadTopicNames(
      this.topicRepository,
      videos.map(video => video.topicId),
    )
    return toPageResult(
      videos.map(video => toSocialVideoView(video, topicNameOf(names, video.topicId))),
      total,
      query,
    )
  }

  async get(id: string): Promise<SocialVideo> {
    const video = await this.videoRepository.findOne({ where: { id } })
    if (!video) throw BusinessException.notFound('爆款内容', id)
    const names = await loadTopicNames(this.topicRepository, [video.topicId])
    return toSocialVideoView(video, topicNameOf(names, video.topicId))
  }

  /** 返回 false 表示过滤条件不可能有结果（如批次不存在或没有内容） */
  private async applyFilters(
    builder: SelectQueryBuilder<IntelSocialVideoEntity>,
    query: SocialVideoListQuery,
  ): Promise<boolean> {
    if (query.placement) {
      builder.andWhere('video.placement = :placement', { placement: query.placement })
    }
    if (query.platform) builder.andWhere('video.platform = :platform', { platform: query.platform })
    if (query.topicId) builder.andWhere('video.topic_id = :topicId', { topicId: query.topicId })
    if (query.market) builder.andWhere('video.market = :market', { market: query.market })
    if (query.language) {
      builder.andWhere('video.language = :language', { language: query.language })
    }
    if (query.tag) {
      builder.andWhere(TAG_MATCH, {
        tag: query.tag,
        hashtag: normalizeHashtag(query.tag) ?? query.tag,
      })
    }
    if (query.collectionId) {
      const collection = await this.collectionRepository.findOne({
        where: { id: query.collectionId },
        select: { id: true, videoIds: true },
      })
      if (!collection || collection.videoIds.length === 0) return false
      builder.andWhere({ id: In(collection.videoIds) })
    }
    if (query.since) builder.andWhere(`${RECENT_AT} >= :since`, { since: query.since })
    return true
  }
}
