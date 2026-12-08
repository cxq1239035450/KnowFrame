/**
 * @file 参考图片选择
 * @description 选择、预览与移除生成用的参考图片；大图在浏览器中压缩后再上传，压缩与校验由 usePreparedImage 负责。
 */
import { PictureOutlined } from '@ant-design/icons'
import { VIDEO_IMAGE_MIME_TYPES } from '@knowframe/shared'
import { Alert, Button, Flex, Image, Typography, Upload } from 'antd'
import { formatBytes } from '@/lib/format'
import type { PreparedImageState } from '../hooks/usePreparedImage'

export function ImagePicker({ state }: { state: PreparedImageState }): React.JSX.Element {
  const { image, error, preparing, select, clear } = state
  return (
    <Flex vertical gap={8}>
      <Flex gap={8}>
        <Upload
          accept={VIDEO_IMAGE_MIME_TYPES.join(',')}
          showUploadList={false}
          beforeUpload={file => {
            void select(file)
            return false
          }}
        >
          <Button icon={<PictureOutlined />} loading={preparing}>
            {image ? '更换图片' : '选择图片'}
          </Button>
        </Upload>
        {image && <Button onClick={clear}>移除图片</Button>}
      </Flex>
      {error && <Alert type="error" showIcon title={error} />}
      {image && (
        <Flex gap={12} align="center">
          <Image src={image.url} alt="参考图片预览" width={120} style={{ borderRadius: 8 }} />
          <Typography.Text type="secondary">
            {image.width}×{image.height} · {formatBytes(image.blob.size)}
            {image.compressed ? '（已压缩）' : ''}
          </Typography.Text>
        </Flex>
      )}
    </Flex>
  )
}
