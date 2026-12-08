/**
 * @file 视频分析上传卡片
 * @description 拖拽或选择参考/竞品视频（MP4/MOV/WebM，不超过 100 MB），填写可选的标题、来源链接与关注点，提交后创建分析任务并通知上层打开。
 */
import { InboxOutlined } from '@ant-design/icons'
import {
  VIDEO_ANALYSIS_MAX_NOTE,
  VIDEO_MAX_RENDER_META,
  VIDEO_UPLOAD_MIME_TYPES,
  type VideoAnalysis,
} from '@knowframe/shared'
import { App, Button, Card, Form, Input, Upload, type UploadFile } from 'antd'
import { getErrorMessage } from '@/lib/request'
import { buildAnalysisFormData, validateAnalysisFile } from '../analysis-status'
import { useCreateVideoAnalysis } from '../api/video-analysis.api'

interface UploadValues {
  files: UploadFile[]
  title?: string
  sourceUrl?: string
  note?: string
}

export function AnalysisUploadCard({
  onCreated,
}: {
  onCreated: (analysis: VideoAnalysis) => void
}): React.JSX.Element {
  const [form] = Form.useForm<UploadValues>()
  const { message } = App.useApp()
  const create = useCreateVideoAnalysis()

  const handleFinish = async (values: UploadValues): Promise<void> => {
    const file = values.files[0]?.originFileObj
    if (!file) return
    try {
      const analysis = await create.mutateAsync(
        buildAnalysisFormData(file, file.name, {
          title: values.title,
          sourceUrl: values.sourceUrl,
          note: values.note,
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
    <Card title="上传参考视频" size="small">
      <Form form={form} layout="vertical" onFinish={handleFinish} disabled={create.isPending}>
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
        <Button type="primary" htmlType="submit" loading={create.isPending}>
          上传并分析
        </Button>
      </Form>
    </Card>
  )
}
