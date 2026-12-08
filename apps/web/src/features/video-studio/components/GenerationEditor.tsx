/**
 * @file 脚本与提示词编辑
 * @description 编辑生成任务的标题、脚本、分段字幕、文生视频提示词与负面提示词，提交渲染；或附带修改意见重新生成脚本。编辑内容只在本地保留，任务数据更新后按新数据重新填充。
 */
import {
  VIDEO_MAX_NEGATIVE_PROMPT,
  VIDEO_MAX_PROMPT,
  VIDEO_MAX_REVISION_NOTE,
  VIDEO_MAX_SCRIPT,
  VIDEO_MAX_TITLE,
  type VideoGeneration,
} from '@knowframe/shared'
import { App, Button, Flex, Form, Input } from 'antd'
import { useState } from 'react'
import { getErrorMessage } from '@/lib/request'
import { useRegenerateVideoScript, useRenderVideo } from '../api/video-studio.api'
import type { GenerationActions } from '../generation-status'
import {
  buildRegenerateRequest,
  buildRenderRequest,
  type ScriptDraft,
  toShotDrafts,
} from '../shots'
import { ShotTable } from './ShotTable'

type EditorValues = ScriptDraft & { revisionNote: string }

interface GenerationEditorProps {
  generation: VideoGeneration
  actions: GenerationActions
}

export function GenerationEditor({
  generation,
  actions,
}: GenerationEditorProps): React.JSX.Element {
  const [form] = Form.useForm<EditorValues>()
  const [shots, setShots] = useState(() => toShotDrafts(generation.shots, generation.durationSec))
  const { message } = App.useApp()
  const regenerate = useRegenerateVideoScript()
  const render = useRenderVideo()
  const disabled = actions.disabled || regenerate.isPending || render.isPending

  const handleRender = async (): Promise<void> => {
    const result = buildRenderRequest(form.getFieldsValue(), shots, generation.durationSec)
    if (!result.ok) {
      message.error(result.error)
      return
    }
    try {
      await render.mutateAsync({ id: generation.id, body: result.value })
      message.success('已开始生成视频')
    } catch (error) {
      message.error(`提交失败：${getErrorMessage(error)}`)
    }
  }

  const handleRegenerate = async (): Promise<void> => {
    const body = buildRegenerateRequest(form.getFieldValue('revisionNote'), actions.editable)
    try {
      await regenerate.mutateAsync({ id: generation.id, body })
      message.success('已开始重新生成脚本')
    } catch (error) {
      message.error(`提交失败：${getErrorMessage(error)}`)
    }
  }

  return (
    <Form
      form={form}
      layout="vertical"
      disabled={disabled}
      initialValues={{
        title: generation.title ?? '',
        script: generation.script ?? '',
        videoPrompt: generation.videoPrompt ?? '',
        negativePrompt: generation.negativePrompt ?? '',
        revisionNote: '',
      }}
    >
      {actions.editable && (
        <>
          <Form.Item name="title" label="标题">
            <Input maxLength={VIDEO_MAX_TITLE} showCount />
          </Form.Item>
          <Form.Item name="script" label="脚本">
            <Input.TextArea rows={8} maxLength={VIDEO_MAX_SCRIPT} />
          </Form.Item>
          <Form.Item label="分段字幕（时间轴自动首尾相接，最后一段固定到视频结尾）">
            <ShotTable
              shots={shots}
              durationSec={generation.durationSec}
              disabled={disabled}
              onChange={setShots}
            />
          </Form.Item>
          <Form.Item name="videoPrompt" label="文生视频提示词">
            <Input.TextArea rows={5} maxLength={VIDEO_MAX_PROMPT} />
          </Form.Item>
          <Form.Item name="negativePrompt" label="负面提示词">
            <Input.TextArea rows={2} maxLength={VIDEO_MAX_NEGATIVE_PROMPT} />
          </Form.Item>
          <Form.Item name="revisionNote" label="修改意见（重新生成脚本时使用，可选）">
            <Input
              maxLength={VIDEO_MAX_REVISION_NOTE}
              placeholder="例如：开头更抓人，字幕更口语化"
            />
          </Form.Item>
        </>
      )}
      <Flex gap={8} wrap>
        {actions.editable && (
          <Button type="primary" loading={render.isPending} onClick={handleRender}>
            {actions.renderLabel}
          </Button>
        )}
        <Button loading={regenerate.isPending} onClick={handleRegenerate}>
          {actions.rescriptLabel}
        </Button>
      </Flex>
    </Form>
  )
}
