/**
 * @file 上传背景音乐弹窗
 * @description 选择一个音频文件并填写名称、授权说明、标签与描述后上传到素材库的背景音乐；名称默认取文件名，可先试听。素材库已有相同内容时不重复存入，提示用户已保留原有音乐。
 */
import { InboxOutlined } from '@ant-design/icons'
import { App, Form, Modal, Typography, Upload } from 'antd'
import { useEffect, useState } from 'react'
import {
  ASSET_AUDIO_ACCEPT,
  type AudioInfoValues,
  buildAudioUploadForm,
  defaultAssetName,
  toAudioInfoRequest,
  validateAssetAudio,
} from '@/lib/asset-library'
import { formatBytes } from '@/lib/format'
import { getErrorMessage } from '@/lib/request'
import { useUploadAudioAsset } from '../api/asset-library.api'
import { AudioInfoFields } from './AudioInfoFields'

export function AudioUploadModal({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}): React.JSX.Element {
  const { message } = App.useApp()
  const [form] = Form.useForm<AudioInfoValues>()
  const upload = useUploadAudioAsset()
  const [picked, setPicked] = useState<{ file: File; url: string }>()

  // 换文件或关闭后释放试听地址占用的内存
  useEffect(() => () => picked && URL.revokeObjectURL(picked.url), [picked])

  useEffect(() => {
    if (open) form.resetFields()
  }, [open, form])

  const close = (): void => {
    setPicked(undefined)
    onClose()
  }

  const submit = (values: AudioInfoValues): void => {
    const file = picked?.file
    if (!file) {
      void message.error('请选择音频文件')
      return
    }
    const info = toAudioInfoRequest(values)
    if (!info.ok) {
      void message.error(info.error)
      return
    }
    upload.mutate(buildAudioUploadForm(file, info.value), {
      onSuccess: result => {
        if (result.created) void message.success('已存入音乐库')
        else void message.info(`音乐库里已有相同的音乐“${result.asset.name}”，未重复存入`)
        close()
      },
      onError: error => void message.error(getErrorMessage(error)),
    })
  }

  return (
    <Modal
      open={open}
      title="上传背景音乐"
      okText="上传"
      cancelText="取消"
      confirmLoading={upload.isPending}
      destroyOnHidden
      onOk={() => form.submit()}
      onCancel={close}
    >
      <Form form={form} layout="vertical" initialValues={{ tags: [] }} onFinish={submit}>
        <Form.Item label="音频" required>
          <Upload.Dragger
            accept={ASSET_AUDIO_ACCEPT}
            showUploadList={false}
            beforeUpload={selected => {
              const invalid = validateAssetAudio(selected)
              if (invalid) void message.error(invalid)
              else {
                setPicked({ file: selected, url: URL.createObjectURL(selected) })
                if (!form.getFieldValue('name'))
                  form.setFieldValue('name', defaultAssetName(selected.name))
              }
              return false
            }}
          >
            <p className="ant-upload-drag-icon">
              <InboxOutlined />
            </p>
            <p className="ant-upload-text">
              {picked
                ? `${picked.file.name}（${formatBytes(picked.file.size)}），点击可更换`
                : '点击或拖入音频（MP3、M4A、WAV、OGG，不超过 30 MB）'}
            </p>
          </Upload.Dragger>
          {picked && (
            <audio controls src={picked.url} style={{ width: '100%', marginTop: 8 }}>
              <Typography.Text type="secondary">当前浏览器不支持试听</Typography.Text>
            </audio>
          )}
        </Form.Item>
        <AudioInfoFields />
      </Form>
    </Modal>
  )
}
