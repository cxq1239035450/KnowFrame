/**
 * @file 视频分析新建表单
 * @description 视频分析页“新建分析”抽屉的内容，两种方式新建分析任务：上传参考/竞品视频（拖拽或选择 MP4/MOV/WebM，不超过 100 MB，可填标题、来源链接与关注点），或填写视频链接由服务端下载后分析；两种方式都使用当前工作空间的企业画像并勾选补充维度（默认全部）。提交后创建分析任务并通知上层打开。
 */
import { InboxOutlined } from '@ant-design/icons'
import {
  ALL_VIDEO_ANALYSIS_ASPECTS,
  VIDEO_ANALYSIS_MAX_NOTE,
  VIDEO_MAX_RENDER_META,
  VIDEO_UPLOAD_MIME_TYPES,
  type VideoAnalysis,
  type VideoAnalysisAspect,
} from '@knowframe/shared'
import { App, Button, Form, Input, Tabs, Upload, type UploadFile } from 'antd'
import {
  ANALYSIS_ASPECTS_HINT,
  AnalysisAspectsCheckbox,
} from '@/components/video-analysis/AnalysisAspectsCheckbox'
import { WorkspaceProfileField } from '@/components/WorkspaceProfileField'
import { useWorkspaceReady } from '@/lib/workspace-context'
import { getErrorMessage } from '@/lib/request'
import { buildAnalysisFormData, validateAnalysisFile } from '../analysis-upload'
import { useCreateVideoAnalysis } from '../api/video-analysis.api'
import { AnalysisLinkForm } from './AnalysisLinkForm'

interface UploadValues {
  files: UploadFile[]
  profileId?: string
  title?: string
  sourceUrl?: string
  note?: string
  aspects: VideoAnalysisAspect[]
}

interface CreatedProps {
  onCreated: (analysis: VideoAnalysis) => void
}

function UploadForm({ onCreated }: CreatedProps): React.JSX.Element {
  const [form] = Form.useForm<UploadValues>()
  const { message } = App.useApp()
  const ready = useWorkspaceReady()
  const create = useCreateVideoAnalysis()

  const handleFinish = async (values: UploadValues): Promise<void> => {
    const file = values.files[0]?.originFileObj
    if (!file) return
    try {
      const analysis = await create.mutateAsync(
        buildAnalysisFormData(file, file.name, {
          profileId: values.profileId,
          title: values.title,
          sourceUrl: values.sourceUrl,
          note: values.note,
          aspects: values.aspects,
        }),
      )
      message.success('已上传，开始分析')
      form.resetFields()
      onCreated(analysis)
    } catch (error) {
      message.error(`上传失败：${getErrorMessage(error)}`)
    }
  }

  return (
    <Form
      form={form}
      name="analysis-upload"
      layout="vertical"
      initialValues={{ aspects: [...ALL_VIDEO_ANALYSIS_ASPECTS] }}
      onFinish={handleFinish}
      disabled={create.isPending}
    >
      <Form.Item
        name="files"
        label="视频文件"
        valuePropName="fileList"
        getValueFromEvent={(event: { fileList: UploadFile[] }) => event.fileList.slice(-1)}
        rules={[{ required: true, type: 'array', min: 1, message: '请选择一个视频文件' }]}
      >
        <Upload.Dragger
          accept={VIDEO_UPLOAD_MIME_TYPES.join(',')}
          maxCount={1}
          beforeUpload={file => {
            const error = validateAnalysisFile(file)
            if (error) {
              message.error(error)
              return Upload.LIST_IGNORE
            }
            return false
          }}
        >
          <p className="ant-upload-drag-icon">
            <InboxOutlined />
          </p>
          <p className="ant-upload-text">点击或拖拽视频到这里</p>
          <p className="ant-upload-hint">支持 MP4、MOV、WebM，不超过 100 MB</p>
        </Upload.Dragger>
      </Form.Item>
      <Form.Item name="title" label="标题（可选）">
        <Input maxLength={VIDEO_MAX_RENDER_META} placeholder="默认使用文件名" />
      </Form.Item>
      <Form.Item
        name="sourceUrl"
        label="来源链接（可选）"
        rules={[{ type: 'url', message: '请输入完整的链接，如 https://…' }]}
      >
        <Input maxLength={2000} placeholder="视频的原始发布地址" />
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
        上传并分析
      </Button>
    </Form>
  )
}

export function AnalysisCreateForms({ onCreated }: CreatedProps): React.JSX.Element {
  return (
    <Tabs
      items={[
        { key: 'upload', label: '上传视频', children: <UploadForm onCreated={onCreated} /> },
        { key: 'link', label: '视频链接', children: <AnalysisLinkForm onCreated={onCreated} /> },
      ]}
    />
  )
}
