/**
 * @file 修改素材弹窗
 * @description 修改素材的名称、真实性、标签与描述。描述和标签可以清空；名称必填。已添加到生成任务的参考图不受影响，审核时按最新的真实性说明。
 */
import type { Asset } from '@knowframe/shared'
import { App, Form, Modal } from 'antd'
import { useEffect } from 'react'
import { AssetInfoFields } from '@/components/AssetInfoFields'
import { type AssetInfoValues, toAssetInfoRequest } from '@/lib/asset-library'
import { getErrorMessage } from '@/lib/request'
import { useUpdateAsset } from '../api/asset-library.api'

export function AssetEditModal({
  asset,
  onClose,
}: {
  asset: Asset | undefined
  onClose: () => void
}): React.JSX.Element {
  const { message } = App.useApp()
  const [form] = Form.useForm<AssetInfoValues>()
  const update = useUpdateAsset()

  // 表单实例跨次打开保留旧值，initialValues 不会覆盖，换一张素材时要显式填入
  useEffect(() => {
    if (asset)
      form.setFieldsValue({
        name: asset.name,
        description: asset.description,
        tags: asset.tags,
        authenticity: asset.authenticity,
      })
  }, [asset, form])

  const submit = (values: AssetInfoValues): void => {
    if (!asset) return
    if (!values.name?.trim()) {
      void message.error('请填写名称')
      return
    }
    const info = toAssetInfoRequest(values)
    if (!info.ok) {
      void message.error(info.error)
      return
    }
    update.mutate(
      {
        id: asset.id,
        body: {
          ...info.value,
          description: info.value.description ?? '',
          tags: info.value.tags ?? [],
        },
      },
      {
        onSuccess: () => {
          void message.success('已保存')
          onClose()
        },
        onError: error => void message.error(getErrorMessage(error)),
      },
    )
  }

  return (
    <Modal
      open={Boolean(asset)}
      title="修改素材"
      okText="保存"
      cancelText="取消"
      confirmLoading={update.isPending}
      destroyOnHidden
      onOk={() => form.submit()}
      onCancel={onClose}
    >
      {asset && (
        <Form form={form} layout="vertical" onFinish={submit}>
          <AssetInfoFields />
        </Form>
      )}
    </Modal>
  )
}
