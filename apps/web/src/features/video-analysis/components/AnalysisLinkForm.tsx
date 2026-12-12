/**
 * @file 按链接新建视频分析表单
 * @description 填写视频链接（TikTok、YouTube、Instagram、Facebook 等公开视频页）、当前工作空间的企业画像、标题与关注点，勾选补充维度（默认全部），由服务端下载视频后分析；下载失败会在分析详情中显示原因。
 */
import {
  ALL_VIDEO_ANALYSIS_ASPECTS,
  VIDEO_ANALYSIS_MAX_NOTE,
  VIDEO_MAX_RENDER_META,
  type VideoAnalysis,
} from '@knowframe/shared'
import { App, Button, Form, Input } from 'antd'
import {
  ANALYSIS_ASPECTS_HINT,
  AnalysisAspectsCheckbox,
} from '@/components/video-analysis/AnalysisAspectsCheckbox'
import { WorkspaceProfileField } from '@/components/WorkspaceProfileField'
import { useWorkspaceReady } from '@/lib/workspace-context'
import { getErrorMessage } from '@/lib/request'
import { type AnalysisLinkValues, buildAnalysisLinkRequest } from '../analysis-upload'
import { useCreateVideoAnalysisLink } from '../api/video-analysis.api'

export function AnalysisLinkForm({
  onCreated,
}: {
  onCreated: (analysis: VideoAnalysis) => void
}): React.JSX.Element {
  const [form] = Form.useForm<AnalysisLinkValues>()
  const { message } = App.useApp()
  const ready = useWorkspaceReady()
  const create = useCreateVideoAnalysisLink()

  const handleFinish = async (values: AnalysisLinkValues): Promise<void> => {
    const body = buildAnalysisLinkRequest(values)
    if (!body.ok) {
      message.error(body.error)
      return
    }
    try {
      const analysis = await create.mutateAsync(body.value)
      message.success('已提交，下载完成后开始分析')
      form.resetFields()
      onCreated(analysis)
    } catch (error) {
      message.error(`提交失败：${getErrorMessage(error)}`)
    }
  }

  return (
    <Form
      form={form}
      name="analysis-link"
      layout="vertical"
      initialValues={{ aspects: [...ALL_VIDEO_ANALYSIS_ASPECTS] }}
      onFinish={handleFinish}
      disabled={create.isPending}
    >
      <Form.Item
        name="url"
        label="视频链接"
        extra="公开的视频页地址，服务端下载后分析"
        rules={[
          { required: true, whitespace: true, message: '请填写视频链接' },
          { type: 'url', message: '请输入完整的链接，如 https://…' },
        ]}
      >
        <Input maxLength={2000} placeholder="https://www.tiktok.com/@…/video/…" />
      </Form.Item>
      <Form.Item name="title" label="标题（可选）">
        <Input maxLength={VIDEO_MAX_RENDER_META} placeholder="默认为“参考视频 + 日期”" />
      </Form.Item>
      <Form.Item name="note" label="关注点（可选）">
        <Input.TextArea
          rows={2}
          maxLength={VIDEO_ANALYSIS_MAX_NOTE}
          placeholder="例如：重点看开头 3 秒和字幕"
        />
      </Form.Item>
      <WorkspaceProfileField />
      <Form.Item name="aspects" label="补充维度" extra={ANALYSIS_ASPECTS_HINT}>
        <AnalysisAspectsCheckbox />
      </Form.Item>
      <Button
        type="primary"
        htmlType="submit"
        loading={create.isPending}
        disabled={!ready || create.isPending}
      >
        下载并分析
      </Button>
    </Form>
  )
}
