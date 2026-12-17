/**
 * @file 工作台新建脚本弹窗
 * @description 在工作台内新建任务：可用脚本创作表单填写，或与助手对话整理要点后创建（方式记在浏览器中，下次打开沿用）。创建成功后切换到新任务的工作台继续生成脚本、审核与生成视频，不离开工作台。
 */
import type { VideoGeneration } from '@knowframe/shared'
import { Modal } from 'antd'
import { useState } from 'react'
import { ScriptCreateSwitch } from '../components/ScriptCreateSwitch'
import { loadCreateMode, saveCreateMode, type ScriptCreateMode } from '../video-brief-view'

interface Props {
  open: boolean
  onClose: () => void
  onCreated: (generation: VideoGeneration) => void
}

export function NewScriptModal({ open, onClose, onCreated }: Props): React.JSX.Element {
  const [mode, setMode] = useState<ScriptCreateMode>(loadCreateMode)
  return (
    <Modal
      open={open}
      title="新建脚本"
      width={mode === 'chat' ? 1100 : 960}
      footer={null}
      onCancel={onClose}
      destroyOnHidden
    >
      <ScriptCreateSwitch
        mode={mode}
        onModeChange={next => {
          setMode(next)
          saveCreateMode(next)
        }}
        onCreated={generation => {
          onClose()
          onCreated(generation)
        }}
      />
    </Modal>
  )
}
