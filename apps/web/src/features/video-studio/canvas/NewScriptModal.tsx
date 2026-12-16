/**
 * @file 工作台新建脚本弹窗
 * @description 在工作台内用脚本创作表单新建任务，创建成功后切换到新任务的工作台继续生成脚本、审核与生成视频，不离开工作台。
 */
import type { VideoGeneration } from '@knowframe/shared'
import { Modal } from 'antd'
import { GenerationForm } from '../components/GenerationForm'

interface Props {
  open: boolean
  onClose: () => void
  onCreated: (generation: VideoGeneration) => void
}

export function NewScriptModal({ open, onClose, onCreated }: Props): React.JSX.Element {
  return (
    <Modal
      open={open}
      title="新建脚本"
      width={960}
      footer={null}
      onCancel={onClose}
      destroyOnHidden
    >
      <GenerationForm
        onCreated={generation => {
          onClose()
          onCreated(generation)
        }}
      />
    </Modal>
  )
}
