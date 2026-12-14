/**
 * @file 存入素材库弹窗
 * @description 把生成任务里的一张参考图或三视图设定图存入素材库：可填写名称（留空时按来源命名）、真实性、标签与描述。Agent 生成的三视图固定标注为 AI 生成，不让用户选择。相同图片已在库中时不重复存入。
 */
import {
  AssetAuthenticity,
  type SaveAssetResult,
  type SaveToAssetLibraryRequest,
} from '@knowframe/shared'
import { App, Form, Modal } from 'antd'
import { useEffect } from 'react'
import { AssetInfoFields } from '@/components/AssetInfoFields'
import { type AssetInfoValues, toAssetInfoRequest } from '@/lib/asset-library'
import { getErrorMessage } from '@/lib/request'

interface SaveToLibraryModalProps {
  open: boolean
  title: string
  /** 名称输入框的提示，说明留空时的默认名称 */
  namePlaceholder: string
  fixedAuthenticity?: string
  submitting: boolean
  onSubmit: (body: SaveToAssetLibraryRequest) => Promise<SaveAssetResult>
  onClose: () => void
}

export function SaveToLibraryModal({
  open,
  title,
  namePlaceholder,
  fixedAuthenticity,
  submitting,
  onSubmit,
  onClose,
}: SaveToLibraryModalProps): React.JSX.Element {
  const { message } = App.useApp()
  const [form] = Form.useForm<AssetInfoValues>()

  // 表单实例跨次打开保留旧值；在打开时清空，不依赖关闭动画结束的回调
  useEffect(() => {
    if (open) form.resetFields()
  }, [open, form])

  const submit = async (values: AssetInfoValues): Promise<void> => {
    const info = toAssetInfoRequest(values)
    if (!info.ok) {
      void message.error(info.error)
      return
    }
    try {
      const result = await onSubmit(info.value)
      if (result.created) void message.success(`已存入素材库：${result.asset.name}`)
      else void message.info(`素材库里已有相同的图片“${result.asset.name}”，未重复存入`)
      onClose()
    } catch (error) {
      void message.error(getErrorMessage(error))
    }
  }

  return (
    <Modal
      open={open}
      title={title}
      okText="存入"
      cancelText="取消"
      confirmLoading={submitting}
      destroyOnHidden
      onOk={() => form.submit()}
      onCancel={onClose}
    >
      <Form
        form={form}
        layout="vertical"
        initialValues={{ authenticity: AssetAuthenticity.UNKNOWN, tags: [] }}
        onFinish={values => void submit(values)}
      >
        <AssetInfoFields namePlaceholder={namePlaceholder} fixedAuthenticity={fixedAuthenticity} />
      </Form>
    </Modal>
  )
}
