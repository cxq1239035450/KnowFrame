/**
 * @file 对话创建脚本
 * @description 新建脚本的“对话创建”方式：左侧与助手对话，右侧是脚本要点卡片、创意方向与创建操作。确认创建后切换到新任务；“在表单中调整”把要点交给父级转入表单。
 */
import type { VideoBriefState, VideoGeneration } from '@knowframe/shared'
import { Flex } from 'antd'
import { useMemo } from 'react'
import { useWorkspaceReady } from '@/lib/workspace-context'
import { useSelectableCharacters } from '../api/characters.api'
import { useIndustryTopics } from '../api/video-studio.api'
import { useBriefChatCreate } from '../hooks/useBriefChatCreate'
import { type BriefLookups, NEW_DIRECTIONS_PROMPT } from '../video-brief-view'
import { BriefChatPanel } from './BriefChatPanel'
import { BriefCreateFooter } from './BriefCreateFooter'
import { BriefSummaryCard } from './BriefSummaryCard'
import { CreativeDirectionList } from './CreativeDirectionList'
import '../brief-chat.css'

interface Props {
  onCreated: (generation: VideoGeneration) => void
  onEditInForm: (brief: VideoBriefState) => void
}

export function BriefChatCreate({ onCreated, onEditInForm }: Props): React.JSX.Element {
  const chat = useBriefChatCreate(onCreated)
  const ready = useWorkspaceReady()
  const topics = useIndustryTopics().data?.items
  const characters = useSelectableCharacters().data?.items
  const lookups = useMemo<BriefLookups>(
    () => ({
      topicName: id => topics?.find(topic => topic.id === id)?.name,
      characterName: id => characters?.find(character => character.id === id)?.name,
    }),
    [topics, characters],
  )
  const issues = [
    ...(ready ? [] : ['请先完成当前企业画像']),
    ...(chat.busy ? ['请等待助手回答结束'] : []),
    ...(chat.image.preparing || chat.firstFrame.preparing ? ['图片处理中'] : []),
    ...(chat.validation.ok ? [] : chat.validation.issues),
  ]
  return (
    <div className="brief-chat-layout">
      <BriefChatPanel chat={chat} />
      <Flex vertical gap={12} className="brief-chat-side">
        <BriefSummaryCard
          brief={chat.brief}
          lookups={lookups}
          disabled={chat.busy || chat.creating}
          onChange={chat.change}
        />
        <CreativeDirectionList
          directions={chat.brief.directions}
          selectedId={chat.brief.selectedDirectionId}
          disabled={chat.busy || chat.creating}
          onSelect={chat.selectDirection}
          onRefresh={() => void chat.send(NEW_DIRECTIONS_PROMPT)}
        />
        <BriefCreateFooter
          issues={issues}
          creating={chat.creating}
          onEditInForm={() => onEditInForm(chat.brief)}
          onCreate={() => void chat.create()}
        />
      </Flex>
    </div>
  )
}
