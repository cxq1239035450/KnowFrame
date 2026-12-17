/**
 * @file 对话创建的图片附件
 * @description 对话输入框上方的产品原图与首帧图按钮：选择后预处理并显示缩略图，可更换或移除。文件只留在浏览器中，创建任务时随表单上传；首帧图只在引导方式为首帧起拍时使用。
 */
import { CloseOutlined, PictureOutlined } from '@ant-design/icons'
import { VIDEO_IMAGE_MIME_TYPES } from '@knowframe/shared'
import { Button, Flex, Image, Tooltip, Typography, Upload } from 'antd'
import type { PreparedImageState } from '../hooks/usePreparedImage'

interface AttachmentProps {
  name: string
  hint: string
  state: PreparedImageState
  disabled: boolean
}

function Attachment({ name, hint, state, disabled }: AttachmentProps): React.JSX.Element {
  const { image, error, preparing, select, clear } = state
  const upload = (
    <Upload
      accept={VIDEO_IMAGE_MIME_TYPES.join(',')}
      showUploadList={false}
      maxCount={1}
      disabled={disabled || preparing}
      beforeUpload={(file, files) => {
        if (file === files[0] && !preparing && !disabled) void select(file)
        return Upload.LIST_IGNORE
      }}
    >
      <Tooltip title={hint}>
        <Button size="small" icon={<PictureOutlined />} loading={preparing} disabled={disabled}>
          {image ? `更换${name}` : name}
        </Button>
      </Tooltip>
    </Upload>
  )
  return (
    <Flex vertical gap={2}>
      <Flex align="center" gap={6}>
        {image && (
          <Image
            src={image.url}
            alt={`${name}预览`}
            width={36}
            height={36}
            style={{ objectFit: 'cover', borderRadius: 4 }}
          />
        )}
        {upload}
        {image && (
          <Button
            size="small"
            type="text"
            icon={<CloseOutlined />}
            aria-label={`移除${name}`}
            disabled={disabled}
            onClick={clear}
          />
        )}
      </Flex>
      {error && (
        <Typography.Text type="danger" style={{ fontSize: 12 }}>
          {error}
        </Typography.Text>
      )}
    </Flex>
  )
}

interface Props {
  image: PreparedImageState
  firstFrame: PreparedImageState
  disabled: boolean
}

export function BriefAttachments({ image, firstFrame, disabled }: Props): React.JSX.Element {
  return (
    <Flex gap={12} wrap align="flex-start">
      <Attachment
        name="产品原图"
        hint="用于写脚本和生成三视图，不作为视频首帧。单张 JPG、PNG 或 WebP，大图自动压缩。"
        state={image}
        disabled={disabled}
      />
      <Attachment
        name="首帧图"
        hint="视频的第一帧画面，只在引导方式为首帧起拍时使用。"
        state={firstFrame}
        disabled={disabled}
      />
    </Flex>
  )
}
