/**
 * @file 企业画像查询服务
 * @description 为情报、视频解析当前空间的企业画像及知识归属，同时维护与行业采集配置的关联（配置删除时解除关联，画像可重新创建配置）。删除、失败或缺失的画像不转交给其他企业。
 */
import { Injectable, Logger } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import { type EnterpriseProfileContent, EnterpriseProfileStatus } from '@knowframe/shared'
import { assertWorkspaceReference, workspaceProfileId } from '@common/workspace/workspace-owner'
import { BusinessException } from '@exceptions/business.exception'
import { EnterpriseProfileEntity } from '../entities/enterprise-profile.entity'

@Injectable()
export class EnterpriseProfileQueryService {
  private readonly logger = new Logger(EnterpriseProfileQueryService.name)

  constructor(
    @InjectRepository(EnterpriseProfileEntity)
    private readonly profileRepository: Repository<EnterpriseProfileEntity>,
  ) {}

  async resolveContentForPrompt(
    profileId?: string | null,
  ): Promise<EnterpriseProfileContent | null> {
    const owner = workspaceProfileId(profileId)
    if (!owner) return null
    const profile = await this.findOrFail(owner)
    if (profile.status === EnterpriseProfileStatus.GENERATING) {
      throw BusinessException.invalidState('企业画像正在生成中，请稍后再试')
    }
    if (profile.status !== EnterpriseProfileStatus.COMPLETED || !profile.content) {
      throw BusinessException.invalidState('企业画像还没有生成成功')
    }
    return profile.content
  }

  /** 队列任务执行时解析画像：画像在任务创建后被删除或生成失败时记告警并返回 null，任务按不结合画像执行 */
  async resolveContentOrNull(profileId: string | null): Promise<EnterpriseProfileContent | null> {
    const owner = workspaceProfileId(profileId)
    try {
      return await this.resolveContentForPrompt(owner)
    } catch (error) {
      this.logger.warn({
        msg: '企业画像不可用，按不结合画像执行',
        profileId,
        reason: error instanceof Error ? error.message : String(error),
      })
      return null
    }
  }

  /** 入库归属只依赖原企业是否存在，画像缺失时跳过提交，不能把资料转交最近更新的企业。 */
  async resolveKnowledgeOwner(profileId: string | null): Promise<string | null> {
    const owner = workspaceProfileId(profileId)
    return owner && (await this.profileRepository.exists({ where: { id: owner } })) ? owner : null
  }

  /** 返回画像已关联的配置 id，供创建方保留“配置仍存在时不重复创建”的约束 */
  async getLinkedTopicId(profileId: string): Promise<string | null> {
    return (await this.findOrFail(profileId)).topicId
  }

  async attachTopic(profileId: string, topicId: string): Promise<void> {
    workspaceProfileId(profileId)
    await assertWorkspaceReference(this.profileRepository.manager, 'topic', topicId)
    const update = await this.profileRepository.update({ id: profileId }, { topicId })
    if (!update.affected) throw BusinessException.notFound('企业画像', profileId)
  }

  /** 行业采集配置删除后解除画像上的关联，画像页回到“创建配置”；返回解除的画像数 */
  async detachTopic(topicId: string): Promise<number> {
    const update = await this.profileRepository.update({ topicId }, { topicId: null })
    return update.affected ?? 0
  }

  private async findOrFail(profileId: string): Promise<EnterpriseProfileEntity> {
    workspaceProfileId(profileId)
    const profile = await this.profileRepository.findOne({ where: { id: profileId } })
    if (!profile) throw BusinessException.notFound('企业画像', profileId)
    return profile
  }
}
