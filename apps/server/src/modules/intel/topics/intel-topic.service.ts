/**
 * @file 行业采集配置服务
 * @description 行业采集配置的列表、详情、新建与部分修改，以及由企业画像生成配置建议并创建配置。名称在企业内不区分大小写唯一：先按 name_key 检查，再由唯一索引兜底并发写入，重复时返回 409；修改后仍需至少一个关键词或 Hashtag，合并后的定时设置必须完整；返回的配置附带下一次定时执行时间。停用通过 enabled=false；删除为软删除：配置不再出现在列表、定时采集与新建采集中，历史批次、资讯、内容与画像保留并仍能显示原名称，同时解除企业画像上的关联，删除后可以同名重建。删除前可查询关联的历史数据数量。
 */
import { Injectable, Logger } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import {
  buildEnterpriseTopicSuggestion,
  type CreateIntelTopicRequest,
  type EnterpriseProfileContent,
  ErrorCode,
  type IntelTopic,
  type IntelTopicListQuery,
  type IntelTopicUsage,
  type PageResult,
  topicScheduleError,
  type UpdateIntelTopicRequest,
} from '@knowframe/shared'
import { BusinessException } from '@exceptions/business.exception'
import { EnterpriseProfileQueryService } from '@modules/enterprise/profiles/enterprise-profile-query.service'
import { isUniqueViolation } from '@utils/db-error.util'
import { toPageResult, toSkipTake } from '@utils/pagination.util'
import { IntelAudiencePersonaEntity } from '../entities/intel-audience-persona.entity'
import { IntelCollectionEntity } from '../entities/intel-collection.entity'
import { IntelItemEntity } from '../entities/intel-item.entity'
import { IntelSocialVideoEntity } from '../entities/intel-social-video.entity'
import { IntelTopicEntity } from '../entities/intel-topic.entity'
import { toIntelTopicView } from '../intel.mapper'
import { IntelScheduleService } from '../schedule/intel-schedule.service'

/** 规范化 Unicode、去掉首尾空白、合并连续空白并转小写，用于不区分大小写判断名称重复 */
export function intelTopicNameKey(name: string): string {
  return name.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase()
}

const duplicateName = (name: string): BusinessException =>
  BusinessException.invalidState(`行业采集配置名称已存在：${name}`)

@Injectable()
export class IntelTopicService {
  private readonly logger = new Logger(IntelTopicService.name)

  constructor(
    @InjectRepository(IntelTopicEntity)
    private readonly topicRepository: Repository<IntelTopicEntity>,
    private readonly enterpriseProfiles: EnterpriseProfileQueryService,
    private readonly schedule: IntelScheduleService,
    @InjectRepository(IntelCollectionEntity)
    private readonly collectionRepository: Repository<IntelCollectionEntity>,
    @InjectRepository(IntelItemEntity)
    private readonly itemRepository: Repository<IntelItemEntity>,
    @InjectRepository(IntelSocialVideoEntity)
    private readonly videoRepository: Repository<IntelSocialVideoEntity>,
    @InjectRepository(IntelAudiencePersonaEntity)
    private readonly personaRepository: Repository<IntelAudiencePersonaEntity>,
  ) {}

  private toView(topic: IntelTopicEntity): IntelTopic {
    return toIntelTopicView(topic, this.schedule.nextRunOf(topic))
  }

  /** 按创建时间正序，与配置的录入顺序一致 */
  async list(query: IntelTopicListQuery): Promise<PageResult<IntelTopic>> {
    const [topics, total] = await this.topicRepository.findAndCount({
      where: { ...(query.enabled !== undefined && { enabled: query.enabled }) },
      order: { createdAt: 'ASC', id: 'ASC' },
      ...toSkipTake(query),
    })
    return toPageResult(
      topics.map(topic => this.toView(topic)),
      total,
      query,
    )
  }

  async get(id: string): Promise<IntelTopic> {
    return this.toView(await this.findOrFail(id))
  }

  /** 供采集与画像使用的实体，不存在时返回 404 */
  async findOrFail(id: string): Promise<IntelTopicEntity> {
    const topic = await this.topicRepository.findOne({ where: { id } })
    if (!topic) throw BusinessException.notFound('行业采集配置', id)
    return topic
  }

  async create(request: CreateIntelTopicRequest): Promise<IntelTopic> {
    const nameKey = intelTopicNameKey(request.name)
    if (await this.topicRepository.exists({ where: { nameKey } })) {
      throw duplicateName(request.name)
    }
    const topic = this.topicRepository.create({ ...request, nameKey })
    try {
      await this.topicRepository.insert(topic)
    } catch (error) {
      if (isUniqueViolation(error)) throw duplicateName(request.name)
      throw error
    }
    const saved = await this.topicRepository.findOne({ where: { nameKey } })
    if (!saved) throw BusinessException.notFound('行业采集配置', request.name)
    this.logger.log({ msg: '已新建行业采集配置', topicId: saved.id })
    return this.toView(saved)
  }

  /** 由已完成的企业画像生成行业采集配置建议，用户确认（可修改）后再创建 */
  async topicSuggestionFromProfile(profileId: string): Promise<CreateIntelTopicRequest> {
    return buildEnterpriseTopicSuggestion(await this.profileContent(profileId))
  }

  /** 按确认的建议创建配置并关联画像；画像关联的配置仍存在时返回 409，已不存在时允许重建 */
  async createFromProfile(
    profileId: string,
    request: CreateIntelTopicRequest,
  ): Promise<IntelTopic> {
    await this.profileContent(profileId)
    const linkedTopicId = await this.enterpriseProfiles.getLinkedTopicId(profileId)
    if (linkedTopicId && (await this.topicExists(linkedTopicId))) {
      throw BusinessException.invalidState('该企业画像已创建过行业采集配置')
    }
    const topic = await this.create(request)
    await this.enterpriseProfiles.attachTopic(profileId, topic.id)
    this.logger.log({ msg: '已由企业画像创建行业采集配置', profileId, topicId: topic.id })
    return topic
  }

  /** 只更新传入的字段 */
  async update(id: string, request: UpdateIntelTopicRequest): Promise<IntelTopic> {
    const topic = await this.findOrFail(id)
    const keywords = request.keywords ?? topic.keywords
    const hashtags = request.hashtags ?? topic.hashtags
    if (keywords.length + hashtags.length === 0) {
      throw BusinessException.invalidState('至少保留一个关键词或 Hashtag')
    }
    const scheduleError = topicScheduleError({
      scheduleFrequency: request.scheduleFrequency ?? topic.scheduleFrequency,
      scheduleTimes: request.scheduleTimes ?? topic.scheduleTimes,
      scheduleWeekdays: request.scheduleWeekdays ?? topic.scheduleWeekdays,
      collectNews: request.collectNews ?? topic.collectNews,
      collectSocial: request.collectSocial ?? topic.collectSocial,
    })
    if (scheduleError) throw BusinessException.invalidState(scheduleError)
    const patch: Partial<IntelTopicEntity> = {
      ...(request.name !== undefined && {
        name: request.name,
        nameKey: intelTopicNameKey(request.name),
      }),
      ...(request.keywords !== undefined && { keywords: request.keywords }),
      ...(request.hashtags !== undefined && { hashtags: request.hashtags }),
      ...(request.placements !== undefined && { placements: request.placements }),
      ...(request.market !== undefined && { market: request.market }),
      ...(request.language !== undefined && { language: request.language }),
      ...(request.enabled !== undefined && { enabled: request.enabled }),
      ...(request.analysisAspects !== undefined && { analysisAspects: request.analysisAspects }),
      ...(request.searchStrategies !== undefined && {
        searchStrategies: request.searchStrategies,
      }),
      ...(request.scheduleFrequency !== undefined && {
        scheduleFrequency: request.scheduleFrequency,
      }),
      ...(request.scheduleTimes !== undefined && { scheduleTimes: request.scheduleTimes }),
      ...(request.scheduleWeekdays !== undefined && {
        scheduleWeekdays: request.scheduleWeekdays,
      }),
      ...(request.collectNews !== undefined && { collectNews: request.collectNews }),
      ...(request.collectSocial !== undefined && { collectSocial: request.collectSocial }),
    }
    if (patch.nameKey !== undefined && patch.nameKey !== topic.nameKey) {
      const existing = await this.topicRepository.findOne({ where: { nameKey: patch.nameKey } })
      if (existing && existing.id !== id) throw duplicateName(request.name ?? topic.name)
    }
    try {
      await this.topicRepository.update({ id }, patch)
    } catch (error) {
      if (isUniqueViolation(error)) throw duplicateName(request.name ?? topic.name)
      throw error
    }
    this.logger.log({ msg: '已修改行业采集配置', topicId: id, fields: Object.keys(request) })
    return this.get(id)
  }

  /** 关联该配置的历史数据数量，供删除前提示 */
  async usage(id: string): Promise<IntelTopicUsage> {
    await this.findOrFail(id)
    const where = { topicId: id }
    const [collectionCount, newsItemCount, socialVideoCount, personaCount] = await Promise.all([
      this.collectionRepository.count({ where }),
      this.itemRepository.count({ where }),
      this.videoRepository.count({ where }),
      this.personaRepository.count({ where }),
    ])
    return { collectionCount, newsItemCount, socialVideoCount, personaCount }
  }

  /** 软删除；已在执行的批次照常完成，之后不再定时触发，也不能再按它新建采集 */
  async remove(id: string): Promise<void> {
    await this.findOrFail(id)
    const { affected } = await this.topicRepository.softDelete({ id })
    if (!affected) throw BusinessException.notFound('行业采集配置', id)
    const detached = await this.enterpriseProfiles.detachTopic(id)
    this.logger.log({ msg: '已删除行业采集配置', topicId: id, detachedProfiles: detached })
  }

  private async profileContent(profileId: string): Promise<EnterpriseProfileContent> {
    const content = await this.enterpriseProfiles.resolveContentForPrompt(profileId)
    if (!content) throw BusinessException.invalidState('企业画像还没有生成成功')
    return content
  }

  private async topicExists(topicId: string): Promise<boolean> {
    try {
      await this.get(topicId)
      return true
    } catch (error) {
      if (error instanceof BusinessException && error.errorCode === ErrorCode.NOT_FOUND)
        return false
      throw error
    }
  }
}
