/**
 * @file 行业采集配置服务
 * @description 行业采集配置的列表、详情、新建与部分修改。名称不区分大小写唯一：先按 name_key 检查，再由唯一索引兜底并发写入，重复时返回 409；修改后仍需至少一个关键词或 Hashtag。停用通过 enabled=false，不提供删除，保证历史批次、内容与画像仍能找到所属配置。
 */
import { Injectable, Logger } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import type {
  CreateIntelTopicRequest,
  IntelTopic,
  IntelTopicListQuery,
  PageResult,
  UpdateIntelTopicRequest,
} from '@knowframe/shared'
import { BusinessException } from '@exceptions/business.exception'
import { isUniqueViolation } from '@utils/db-error.util'
import { toPageResult, toSkipTake } from '@utils/pagination.util'
import { IntelTopicEntity } from '../entities/intel-topic.entity'
import { toIntelTopicView } from '../intel.mapper'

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
  ) {}

  /** 按创建时间正序，与配置的录入顺序一致 */
  async list(query: IntelTopicListQuery): Promise<PageResult<IntelTopic>> {
    const [topics, total] = await this.topicRepository.findAndCount({
      where: { ...(query.enabled !== undefined && { enabled: query.enabled }) },
      order: { createdAt: 'ASC', id: 'ASC' },
      ...toSkipTake(query),
    })
    return toPageResult(topics.map(toIntelTopicView), total, query)
  }

  async get(id: string): Promise<IntelTopic> {
    return toIntelTopicView(await this.findOrFail(id))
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
    return toIntelTopicView(saved)
  }

  /** 只更新传入的字段 */
  async update(id: string, request: UpdateIntelTopicRequest): Promise<IntelTopic> {
    const topic = await this.findOrFail(id)
    const keywords = request.keywords ?? topic.keywords
    const hashtags = request.hashtags ?? topic.hashtags
    if (keywords.length + hashtags.length === 0) {
      throw BusinessException.invalidState('至少保留一个关键词或 Hashtag')
    }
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
}
