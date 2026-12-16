/**
 * @file 修改素材弹窗
 * @description 修改图片的名称、真实性、标签与描述，或背景音乐的名称、授权说明、标签与描述。描述和标签可以清空；名称必填，背景音乐的授权说明必填。已添加到生成任务的参考图不受影响，审核时按最新的真实性说明。
 */
import { type Asset, AssetKind, type UpdateAssetRequest } from '@knowframe/shared'
import { App, Form, Modal } from 'antd'
import { useEffect } from 'react'
import { AssetInfoFields } from '@/components/AssetInfoFields'
import {
  type AssetInfoValues,
  type AudioInfoValues,
  toAssetInfoRequest,
  toAudioInfoRequest,
} from '@/lib/asset-library'
import { getErrorMessage } from '@/lib/request'
import { useUpdateAsset } from '../api/asset-library.api'
import { AudioInfoFields } from './AudioInfoFields'

type EditValues = AssetInfoValues & AudioInfoValues

function toUpdateBody(
  audio: boolean,
  values: EditValues,
): { ok: true; value: UpdateAssetRequest } | { ok: false; error: string } {
  const info = audio ? toAudioInfoRequest(values) : toAssetInfoRequest(values)
  if (!info.ok) return info
  return {
    ok: true,
    value: {
      ...info.value,
      description: info.value.description ?? '',
      tags: info.value.tags ?? [],
    },
  }
}

export function AssetEditModal({
  asset,
  onClose,
}: {
  asset: Asset | undefined
  onClose: () => void
}): React.JSX.Element {
  const { message } = App.useApp()
  const [form] = Form.useForm<EditValues>()
  const update = useUpdateAsset()
  const audio = asset?.kind === AssetKind.AUDIO

  // 表单实例跨次打开保留旧值，initialValues 不会覆盖，换一个素材时要显式填入
  useEffect(() => {
    if (asset)
      form.setFieldsValue({
        name: asset.name,
        description: asset.description,
        tags: asset.tags,
        authenticity: asset.authenticity,
        licenseNote: asset.licenseNote ?? undefined,
      })
  }, [asset, form])

  const submit = (values: EditValues): void => {
    if (!asset) return
    if (!values.name?.trim()) {
      void message.error('请填写名称')
      return
    }
    const body = toUpdateBody(audio, values)
    if (!body.ok) {
      void message.error(body.error)
      return
    }
    update.mutate(
      { id: asset.id, body: body.value },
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
      title={audio ? '修改背景音乐' : '修改素材'}
      okText="保存"
      cancelText="取消"
      confirmLoading={update.isPending}
      destroyOnHidden
      onOk={() => form.submit()}
      onCancel={onClose}
    >
      {asset && (
        <Form form={form} layout="vertical" onFinish={submit}>
          {audio ? <AudioInfoFields /> : <AssetInfoFields />}
        </Form>
      )}
    </Modal>
  )
}
