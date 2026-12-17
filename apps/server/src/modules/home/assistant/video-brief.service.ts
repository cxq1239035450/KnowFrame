/**
 * @file 新建脚本会话要点服务
 * @description 读取与保存新建脚本会话（video_brief）上的脚本要点，供会话接口与对话工具共用。保存是带作用范围的条件更新：会话已转为任务会话后不能再修改要点，正在执行的回答中的工具写入也会被拒绝。
 */
import { Injectable } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import { AssistantConversationScope, type VideoBriefState } from '@knowframe/shared'
import { BusinessException } from '@exceptions/business.exception'
import { AssistantConversationEntity } from '../entities/assistant-conversation.entity'
import { parseVideoBrief } from './assistant.mapper'

const NOT_BRIEF = '只有新建脚本会话可以修改脚本要点'

@Injectable()
export class AssistantVideoBriefService {
  constructor(
    @InjectRepository(AssistantConversationEntity)
    private readonly conversationRepository: Repository<AssistantConversationEntity>,
  ) {}

  async load(conversationId: string): Promise<VideoBriefState> {
    const conversation = await this.conversationRepository.findOne({
      where: { id: conversationId },
    })
    if (!conversation) throw BusinessException.notFound('助手会话', conversationId)
    if (conversation.scopeKind !== AssistantConversationScope.VIDEO_BRIEF)
      throw BusinessException.invalidState(NOT_BRIEF)
    return parseVideoBrief(conversation.brief)
  }

  async save(conversationId: string, brief: VideoBriefState): Promise<void> {
    const result = await this.conversationRepository.update(
      { id: conversationId, scopeKind: AssistantConversationScope.VIDEO_BRIEF },
      { brief },
    )
    if (!result.affected) throw BusinessException.invalidState(NOT_BRIEF)
  }
}
