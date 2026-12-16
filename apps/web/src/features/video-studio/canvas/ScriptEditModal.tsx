/**
 * @file 工作台脚本编辑弹窗
 * @description 在工作台内直接修改标题、脚本正文、画面提示词与负面提示词，保存为新的草稿版本（不送审、不生成）；也可以先保存修改再带着问题打开创作助手，或进入操作面板的脚本区做重写、定向优化等精细操作。任务执行或审核中只读。
 */
import { RobotOutlined } from '@ant-design/icons'
import type { VideoGeneration } from '@knowframe/shared'
import { Alert, Button, Flex, Form, Input, Modal, Typography } from 'antd'
import { useState } from 'react'
import type { ScriptDraft } from '../shots'
import { canvasEditBlock, scriptDraftOf } from './canvas-draft'
import { useCanvasDraftSave } from './useCanvasDraftSave'

interface Props {
  generation: VideoGeneration
  onClose: () => void
  onAskCopilot: (seed: string) => void
  onDetail: () => void
}

export function ScriptEditModal({
  generation: g,
  onClose,
  onAskCopilot,
  onDetail,
}: Props): React.JSX.Element {
  const [value, setValue] = useState<ScriptDraft>(() => scriptDraftOf(g))
  const { saving, save } = useCanvasDraftSave(g)
  const blocked = canvasEditBlock(g)
  const changed = JSON.stringify(value) !== JSON.stringify(scriptDraftOf(g))
  const change = (patch: Partial<ScriptDraft>): void => setValue(prev => ({ ...prev, ...patch }))

  const submit = async (): Promise<void> => {
    if (await save({ script: value })) onClose()
  }
  // 助手只读取已保存的草稿，先保存本次修改
  const ask = async (): Promise<void> => {
    if (changed && !blocked && !(await save({ script: value }))) return
    onClose()
    onAskCopilot('请帮我检查并优化这份脚本的标题、正文和画面提示词。')
  }

  return (
    <Modal
      open
      title="编辑脚本"
      width={760}
      onCancel={saving ? undefined : onClose}
      closable={!saving}
      footer={
        <Flex justify="space-between" gap={8}>
          <Flex gap={8}>
            <Button icon={<RobotOutlined />} disabled={saving} onClick={() => void ask()}>
              创作助手
            </Button>
            <Button type="link" disabled={saving || changed} onClick={onDetail}>
              精细操作
            </Button>
          </Flex>
          <Flex gap={8}>
            <Button disabled={saving} onClick={onClose}>
              取消
            </Button>
            <Button
              type="primary"
              loading={saving}
              disabled={!changed || Boolean(blocked)}
              onClick={() => void submit()}
            >
              保存草稿
            </Button>
          </Flex>
        </Flex>
      }
    >
      <Flex vertical gap={12}>
        {blocked ? (
          <Alert type="info" showIcon title={blocked} />
        ) : (
          <Typography.Text type="secondary">
            保存后成为新的草稿版本，生成镜头前需要重新审核。
          </Typography.Text>
        )}
        <Form layout="vertical" disabled={Boolean(blocked) || saving}>
          <Form.Item label="标题" required>
            <Input value={value.title} onChange={e => change({ title: e.target.value })} />
          </Form.Item>
          <Form.Item label="脚本正文">
            <Input.TextArea
              value={value.script}
              autoSize={{ minRows: 6, maxRows: 14 }}
              onChange={e => change({ script: e.target.value })}
            />
          </Form.Item>
          <Form.Item label="画面提示词" required>
            <Input.TextArea
              value={value.videoPrompt}
              autoSize={{ minRows: 3, maxRows: 8 }}
              onChange={e => change({ videoPrompt: e.target.value })}
            />
          </Form.Item>
          <Form.Item label="负面提示词" style={{ marginBottom: 0 }}>
            <Input.TextArea
              value={value.negativePrompt}
              autoSize={{ minRows: 2, maxRows: 5 }}
              onChange={e => change({ negativePrompt: e.target.value })}
            />
          </Form.Item>
        </Form>
      </Flex>
    </Modal>
  )
}
