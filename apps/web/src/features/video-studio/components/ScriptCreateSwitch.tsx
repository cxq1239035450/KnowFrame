/**
 * @file 新建脚本方式切换
 * @description 新建脚本的两种方式：“表单填写”使用脚本创作表单，“对话创建”与助手对话整理要点后创建。方式由父级受控并记住；从对话“在表单中调整”时把要点带入表单（图片需在表单中重新选择），手动切回表单时恢复表单自己的草稿。
 */
import type { VideoGeneration } from '@knowframe/shared'
import { App, Flex, Segmented } from 'antd'
import { useState } from 'react'
import type { GenerationDraft } from '../generation-draft'
import {
  briefToFormDraft,
  SCRIPT_CREATE_MODE_OPTIONS,
  type ScriptCreateMode,
} from '../video-brief-view'
import { BriefChatCreate } from './BriefChatCreate'
import { GenerationForm } from './GenerationForm'

interface Props {
  mode: ScriptCreateMode
  onModeChange: (mode: ScriptCreateMode) => void
  onCreated: (generation: VideoGeneration) => void
}

export function ScriptCreateSwitch({ mode, onModeChange, onCreated }: Props): React.JSX.Element {
  const { message } = App.useApp()
  const [prefill, setPrefill] = useState<{ draft: GenerationDraft; id: number }>()
  return (
    <Flex vertical gap={12}>
      <Segmented<ScriptCreateMode>
        aria-label="新建方式"
        options={SCRIPT_CREATE_MODE_OPTIONS}
        value={mode}
        style={{ alignSelf: 'flex-start' }}
        onChange={next => {
          setPrefill(undefined)
          onModeChange(next)
        }}
      />
      {mode === 'chat' ? (
        <BriefChatCreate
          onCreated={onCreated}
          onEditInForm={brief => {
            const { draft, lostImages } = briefToFormDraft(brief)
            setPrefill(current => ({ draft, id: (current?.id ?? 0) + 1 }))
            onModeChange('form')
            if (lostImages.length) {
              message.info(`图片不会带入表单，请在表单中重新选择${lostImages.join('和')}。`)
            }
          }}
        />
      ) : (
        <GenerationForm key={prefill?.id ?? 0} prefill={prefill?.draft} onCreated={onCreated} />
      )}
    </Flex>
  )
}
