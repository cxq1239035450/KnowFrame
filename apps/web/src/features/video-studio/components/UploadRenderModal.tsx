/**
 * @file 上传视频弹窗
 * @description 选择本地视频文件（MP4/MOV/WebM，大小有上限）并填写可选的标题与主题，登记为成片；相同内容的文件会复用已有记录。
 */
import { InboxOutlined } from '@ant-design/icons'
import { VIDEO_MAX_RENDER_META, VIDEO_UPLOAD_MIME_TYPES } from '@knowframe/shared'
import { App, Form, Input, Modal, Upload, type UploadFile } from 'antd'
import { getErrorMessage } from '@/lib/request'
import { useUploadVideoRender } from '../api/video-studio.api'
import { buildUploadFormData, validateVideoFile } from '../video-render'

interface UploadValues {
  files: UploadFile[]
  title?: string
  topic?: string
}

interface UploadRenderModalProps {
  open: boolean
  onClose: () => void
}

export function UploadRenderModal({ open, onClose }: UploadRenderModalProps): React.JSX.Element {
  const [form] = Form.useForm<UploadValues>()
  const { message } = App.useApp()
  const upload = useUploadVideoRender()

  const handleOk = async (): Promise<void> => {
    const values = await form.validateFields().catch(() => undefined)
    if (!values) return
    const file = values.files[0]?.originFileObj
    if (!file) return
    try {
      const result = await upload.mutateAsync(
        buildUploadFormData(file, file.name, { title: values.title, topic: values.topic }),
      )
      message.success(result.created ? '视频已上传登记' : '相同内容的视频已登记过，已复用原记录')
      form.resetFields()
      onClose()
    } catch (error) {
      message.error(`上传失败：${getErrorMessage(error)}`)
    }
  }

  return (
    <Modal
      title="上传视频"
      open={open}
      okText="上传"
      confirmLoading={upload.isPending}
      onOk={handleOk}
      onCancel={onClose}
      destroyOnHidden
    >
      <Form form={form} layout="vertical" preserve={false}>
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
              const error = validateVideoFile(file)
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
          <Input maxLength={VIDEO_MAX_RENDER_META} />
        </Form.Item>
        <Form.Item name="topic" label="主题（可选）">
          <Input maxLength={VIDEO_MAX_RENDER_META} />
        </Form.Item>
      </Form>
    </Modal>
  )
}
