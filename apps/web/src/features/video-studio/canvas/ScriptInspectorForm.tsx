/**
 * @file 右侧上下文检视器 · 脚本锚点原地编辑表单
 * @description 在无限画布检视器中非阻塞编辑当前任务的标题、脚本正文、全局画面提示词与负面提示词，支持保存为新草稿版本或一键交给创作助手优化。
 */
import { RobotOutlined } from '@ant-design/icons'
import type { VideoGeneration } from '@knowframe/shared'
import { Alert, Button, Flex, Input, Typography } from 'antd'
import { useState } from 'react'
import type { ScriptDraft } from '../shots'
import { canvasEditBlock, scriptDraftOf } from './canvas-draft'
import { useCanvasPanel } from './canvas-panel'
import { useCanvasDraftSave } from './useCanvasDraftSave'

interface Props {
  generation: VideoGeneration
  onAskCopilot: (seed: string) => void
}

export function ScriptInspectorForm({ generation: g, onAskCopilot }: Props): React.JSX.Element {
  const openPanel = useCanvasPanel()
  const [value, setValue] = useState<ScriptDraft>(() => scriptDraftOf(g))

  const { saving, save } = useCanvasDraftSave(g)
  const blocked = canvasEditBlock(g)
  const changed = JSON.stringify(value) !== JSON.stringify(scriptDraftOf(g))
  const patch = (next: Partial<ScriptDraft>): void => setValue(prev => ({ ...prev, ...next }))

  const ask = async (): Promise<void> => {
    if (changed && !blocked && !(await save({ script: value }))) return
    onAskCopilot('请帮我检查并优化这份脚本的标题、正文和画面提示词。')
  }

  return (
    <Flex vertical gap={10}>
      {blocked ? (
        <Alert type="info" showIcon title={blocked} />
      ) : (
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          边看画布分镜边调整脚本锚点；保存后生成新草稿版本。
        </Typography.Text>
      )}
      <Flex vertical gap={4}>
        <Typography.Text strong>任务标题</Typography.Text>
        <Input
          aria-label="脚本标题"
          value={value.title}
          disabled={Boolean(blocked) || saving}
          onChange={e => patch({ title: e.target.value })}
        />
      </Flex>
      <Flex vertical gap={4}>
        <Typography.Text strong>脚本正文</Typography.Text>
        <Input.TextArea
          aria-label="脚本正文"
          value={value.script}
          disabled={Boolean(blocked) || saving}
          autoSize={{ minRows: 5, maxRows: 10 }}
          onChange={e => patch({ script: e.target.value })}
        />
      </Flex>
      <Flex vertical gap={4}>
        <Typography.Text strong>全局画面提示词</Typography.Text>
        <Input.TextArea
          aria-label="全局画面提示词"
          value={value.videoPrompt}
          disabled={Boolean(blocked) || saving}
          autoSize={{ minRows: 3, maxRows: 6 }}
          onChange={e => patch({ videoPrompt: e.target.value })}
        />
      </Flex>
      <Flex vertical gap={4}>
        <Typography.Text strong>负面提示词</Typography.Text>
        <Input.TextArea
          aria-label="负面提示词"
          value={value.negativePrompt}
          disabled={Boolean(blocked) || saving}
          autoSize={{ minRows: 2, maxRows: 4 }}
          onChange={e => patch({ negativePrompt: e.target.value })}
        />
      </Flex>
      <Flex justify="space-between" align="center" gap={8} wrap>
        <Flex gap={6}>
          <Button
            size="small"
            icon={<RobotOutlined />}
            disabled={saving}
            onClick={() => void ask()}
          >
            让助手优化
          </Button>
          <Button
            size="small"
            type="link"
            disabled={saving || changed}
            onClick={() => openPanel({ view: 'script' })}
          >
            完整脚本页
          </Button>
        </Flex>
        <Button
          size="small"
          type="primary"
          loading={saving}
          disabled={!changed || Boolean(blocked)}
          onClick={() => void save({ script: value })}
        >
          保存草稿
        </Button>
      </Flex>
    </Flex>
  )
}
