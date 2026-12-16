/**
 * @file 创作图片选择
 * @description 接受单张拖入或选择的图片，预处理后显示缩略图（完整显示，不裁剪）与压缩信息。默认用于产品原图（写脚本、生成三视图与素材拓展，不作为视频首帧），也可通过文案参数用于首帧图。更换失败时需重选或明确移除图片。
 */
import { PictureOutlined } from '@ant-design/icons'
import { VIDEO_IMAGE_MIME_TYPES } from '@knowframe/shared'
import { Alert, Button, Flex, Image, Typography, Upload } from 'antd'
import { formatBytes } from '@/lib/format'
import type { PreparedImageState } from '../hooks/usePreparedImage'

export interface ImagePickerCopy {
  /** 图片名称，如“产品原图”“首帧图” */
  name: string
  hint: string
}

const PRODUCT_IMAGE_COPY: ImagePickerCopy = {
  name: '产品原图',
  hint: '单张 JPG、PNG 或 WebP，大图自动压缩。用于写脚本和生成三视图，不作为视频首帧。',
}

export function ImagePicker({
  state,
  missing,
  disabled,
  copy = PRODUCT_IMAGE_COPY,
}: {
  state: PreparedImageState
  missing: boolean
  disabled: boolean
  copy?: ImagePickerCopy
}): React.JSX.Element {
  const { image, error, preparing, select, clear } = state
  const upload = {
    accept: VIDEO_IMAGE_MIME_TYPES.join(','),
    showUploadList: false,
    disabled: disabled || preparing,
    maxCount: 1,
    beforeUpload: (file: File, files: File[]) => {
      if (file === files[0] && !preparing && !disabled) void select(file)
      return Upload.LIST_IGNORE
    },
  }
  return (
    <Flex vertical gap={8} className="video-brief-image">
      {image ? (
        <Flex gap={12} align="center" wrap>
          <Image
            src={image.url}
            alt={`${copy.name}预览`}
            width={84}
            height={84}
            style={{ objectFit: 'contain', borderRadius: 6 }}
          />
          <Flex vertical gap={6}>
            <Typography.Text type="secondary">
              {copy.name} · {image.width}×{image.height} · {formatBytes(image.blob.size)}
              {image.compressed ? '（已压缩）' : ''}
            </Typography.Text>
            <Flex gap={8} wrap>
              <Upload {...upload}>
                <Button size="small" loading={preparing}>
                  更换图片
                </Button>
              </Upload>
              <Button size="small" disabled={preparing || disabled} onClick={clear}>
                移除图片
              </Button>
            </Flex>
          </Flex>
        </Flex>
      ) : (
        <Upload.Dragger {...upload}>
          <Flex align="center" justify="center" gap={12} wrap>
            <PictureOutlined className="video-brief-picture" />
            <Flex vertical align="start">
              <Typography.Text strong>
                {preparing ? '正在处理图片…' : `拖入${copy.name}或点击上传`}
              </Typography.Text>
              <Typography.Text type="secondary">{copy.hint}</Typography.Text>
            </Flex>
          </Flex>
        </Upload.Dragger>
      )}
      {(missing || error) && (
        <Alert
          type={error ? 'error' : 'warning'}
          showIcon
          title={error ?? `草稿不保存图片，请重新选择${copy.name}。`}
          action={
            <Button size="small" onClick={clear}>
              不使用图片
            </Button>
          }
        />
      )}
    </Flex>
  )
}
