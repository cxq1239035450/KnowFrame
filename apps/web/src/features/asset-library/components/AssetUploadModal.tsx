/**
 * @file 上传素材弹窗
 * @description 选择一张图片并填写名称、真实性、标签与描述后上传到素材库；名称默认取文件名。素材库已有相同内容时不重复存入，提示用户已保留原有素材。
 */
import { InboxOutlined } from '@ant-design/icons'
import { AssetAuthenticity, VIDEO_IMAGE_MIME_TYPES } from '@knowframe/shared'
import { App, Form, Image, Modal, Upload } from 'antd'
import { useEffect, useState } from 'react'
import { AssetInfoFields } from '@/components/AssetInfoFields'
import {
  type AssetInfoValues,
  buildAssetUploadForm,
  defaultAssetName,
  toAssetInfoRequest,
  validateAssetImage,
} from '@/lib/asset-library'
import { getErrorMessage } from '@/lib/request'
import { useUploadAsset } from '../api/asset-library.api'

export function AssetUploadModal({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}): React.JSX.Element {
  const { message } = App.useApp()
  const [form] = Form.useForm<AssetInfoValues>()
  const upload = useUploadAsset()
  const [picked, setPicked] = useState<{ file: File; url: string }>()

  // 换图或关闭后释放上一张预览图占用的内存
  useEffect(() => () => picked && URL.revokeObjectURL(picked.url), [picked])

  // 表单实例跨次打开保留旧值；在打开时清空，不依赖关闭动画结束的回调
  useEffect(() => {
    if (open) form.resetFields()
  }, [open, form])

  const close = (): void => {
    setPicked(undefined)
    onClose()
  }

  const submit = (values: AssetInfoValues): void => {
    const file = picked?.file
    if (!file) {
      void message.error('请选择图片')
      return
    }
    const info = toAssetInfoRequest(values)
    if (!info.ok) {
      void message.error(info.error)
      return
    }
    upload.mutate(buildAssetUploadForm(file, info.value), {
      onSuccess: result => {
        if (result.created) void message.success('已存入素材库')
        else void message.info(`素材库里已有相同的图片“${result.asset.name}”，未重复存入`)
        close()
      },
      onError: error => void message.error(getErrorMessage(error)),
    })
  }

  return (
    <Modal
      open={open}
      title="上传素材"
      okText="上传"
      cancelText="取消"
      confirmLoading={upload.isPending}
      destroyOnHidden
      onOk={() => form.submit()}
      onCancel={close}
    >
      <Form
        form={form}
        layout="vertical"
        initialValues={{ authenticity: AssetAuthenticity.UNKNOWN, tags: [] }}
        onFinish={submit}
      >
        <Form.Item label="图片" required>
          <Upload.Dragger
            accept={VIDEO_IMAGE_MIME_TYPES.join(',')}
            showUploadList={false}
            beforeUpload={selected => {
              const invalid = validateAssetImage(selected)
              if (invalid) void message.error(invalid)
              else {
                setPicked({ file: selected, url: URL.createObjectURL(selected) })
                if (!form.getFieldValue('name'))
                  form.setFieldValue('name', defaultAssetName(selected.name))
              }
              return false
            }}
          >
            {picked ? (
              <Image
                src={picked.url}
                alt="待上传的图片"
                preview={false}
                style={{ maxHeight: 180, objectFit: 'contain' }}
              />
            ) : (
              <>
                <p className="ant-upload-drag-icon">
                  <InboxOutlined />
                </p>
                <p className="ant-upload-text">点击或拖入图片（PNG、JPEG、WebP，不超过 4 MB）</p>
              </>
            )}
          </Upload.Dragger>
        </Form.Item>
        <AssetInfoFields />
      </Form>
    </Modal>
  )
}
