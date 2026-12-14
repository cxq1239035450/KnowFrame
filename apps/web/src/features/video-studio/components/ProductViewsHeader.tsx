/**
 * @file 产品三视图卡片顶栏与上传按钮
 * @description 渲染产品三视图卡片右上角的状态标签或确认按钮，以及校验图片格式与大小的复用上传按钮。
 */
import { CheckOutlined, UploadOutlined } from '@ant-design/icons'
import { type ProductViewSet, VIDEO_IMAGE_MIME_TYPES } from '@knowframe/shared'
import { Button, Tag, Tooltip, Upload } from 'antd'
import type React from 'react'
import { formatDateTime } from '@/lib/format'
import { checkConfirmable, validateViewImage } from '../product-views'

export function ProductViewUploadButton({
  label,
  busy,
  uploading,
  onInvalid,
  onUploadFile,
}: {
  label: string
  busy: boolean
  uploading: boolean
  onInvalid: (reason: string) => void
  onUploadFile: (file: File) => void
}): React.JSX.Element {
  return (
    <Upload
      accept={VIDEO_IMAGE_MIME_TYPES.join(',')}
      showUploadList={false}
      disabled={busy}
      beforeUpload={file => {
        const invalid = validateViewImage(file)
        if (invalid) onInvalid(invalid)
        else onUploadFile(file)
        return false
      }}
    >
      <Button icon={<UploadOutlined />} disabled={busy} loading={uploading}>
        {label}
      </Button>
    </Upload>
  )
}

export function ProductViewsStatusExtra({
  set,
  busy,
  confirming,
  onConfirm,
}: {
  set: ProductViewSet
  busy: boolean
  confirming: boolean
  onConfirm: (viewId: string) => void
}): React.JSX.Element | null {
  if (set.running) return <Tag color="processing">生成中</Tag>
  if (set.confirmed) {
    return (
      <Tag color="success" icon={<CheckOutlined />}>
        <Tooltip title={set.confirmedAt ? formatDateTime(set.confirmedAt) : undefined}>
          {set.skipped ? '已跳过' : '已确认'}
        </Tooltip>
      </Tag>
    )
  }
  const viewId = set.current?.id
  if (checkConfirmable(set).ok && viewId) {
    return (
      <Button
        type="primary"
        icon={<CheckOutlined />}
        disabled={busy}
        loading={confirming}
        onClick={() => onConfirm(viewId)}
      >
        确认三视图，下一步
      </Button>
    )
  }
  return null
}
