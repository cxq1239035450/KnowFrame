/**
 * @file 首帧与参考图双栏网格
 * @description 渲染首帧图卡片与参考图网格（含名称编辑、删除、上传与从素材库选择/存入素材库操作）；素材拓展生成的参考图带“AI 生成”标记。
 */
import { PictureOutlined } from '@ant-design/icons'
import {
  VIDEO_MAX_REFERENCE_IMAGES,
  type VideoReferenceImageSet,
  VideoReferenceOrigin,
  VideoReferenceRole,
} from '@knowframe/shared'
import { Button, Col, Flex, Row, Tag, Tooltip, Typography } from 'antd'
import type React from 'react'
import { remainingReferenceSlots } from '../reference-images'
import { ReferenceImageName } from './ReferenceImageName'
import { SaveToLibraryButton, type SavingReference } from './ReferenceLibraryActions'
import { ReferenceImageTile, UploadButton, UploadTile } from './ReferenceImageTile'

const REFERENCE_COL = { xs: 12, sm: 8, lg: 6, xl: 12, xxl: 8 }

interface Props {
  set: VideoReferenceImageSet
  disabled: boolean
  uploadingRole: VideoReferenceRole | undefined
  deletingId: string | undefined
  onSelectImage: (role: VideoReferenceRole, file: File) => void
  onDelete: (imageId: string) => void
  onPickFromLibrary: (role: VideoReferenceRole) => void
  onSaveToLibrary: (target: SavingReference) => void
}

export function ReferenceImageGrid({
  set,
  disabled,
  uploadingRole,
  deletingId,
  onSelectImage,
  onDelete,
  onPickFromLibrary,
  onSaveToLibrary,
}: Props): React.JSX.Element {
  const remaining = remainingReferenceSlots(set)
  const { firstFrame } = set
  const firstFrameUpload = {
    disabled,
    uploading: uploadingRole === VideoReferenceRole.FIRST_FRAME,
    onSelect: (file: File) => onSelectImage(VideoReferenceRole.FIRST_FRAME, file),
  }

  const pickButton = (role: VideoReferenceRole, label: string): React.JSX.Element => (
    <Button
      size="small"
      type="text"
      icon={<PictureOutlined />}
      disabled={disabled}
      onClick={() => onPickFromLibrary(role)}
    >
      {label}
    </Button>
  )

  const hint = (text: string): React.JSX.Element => (
    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
      {text}
    </Typography.Text>
  )

  return (
    <Row gutter={[24, 16]}>
      <Col xs={24} sm={8} lg={6} xl={9} xxl={7}>
        <Flex vertical gap={8}>
          <Typography.Text strong>首帧图（可选）</Typography.Text>
          {hint('仅在首帧优先时用作开头。再次上传会替换。')}
          {firstFrame ? (
            <ReferenceImageTile
              imageUrl={firstFrame.imageUrl}
              alt="首帧图"
              disabled={disabled}
              deleting={deletingId === firstFrame.id}
              onDelete={() => onDelete(firstFrame.id)}
              extra={
                <>
                  <UploadButton label="替换" {...firstFrameUpload} />
                  {pickButton(VideoReferenceRole.FIRST_FRAME, '素材库替换')}
                  <SaveToLibraryButton
                    image={firstFrame}
                    onSave={() => onSaveToLibrary({ image: firstFrame, label: '首帧图' })}
                  />
                </>
              }
            />
          ) : (
            <>
              <UploadTile label="上传首帧图" {...firstFrameUpload} />
              <div>{pickButton(VideoReferenceRole.FIRST_FRAME, '从素材库选择')}</div>
            </>
          )}
        </Flex>
      </Col>
      <Col xs={24} sm={16} lg={18} xl={15} xxl={17}>
        <Flex vertical gap={8}>
          <Flex justify="space-between" align="center" gap={8} wrap>
            <Typography.Text strong>
              参考图（{set.references.length}/{VIDEO_MAX_REFERENCE_IMAGES}）
            </Typography.Text>
            {remaining > 0 && pickButton(VideoReferenceRole.REFERENCE, '从素材库添加')}
          </Flex>
          {hint(
            '最多 24 张。绑定分镜资源时只发送每段正文中提及的参考图（每段最多 6 张），未绑定时在 6 张内作为全局参考图。',
          )}
          <Row gutter={[12, 12]}>
            {set.references.map((image, index) => (
              <Col key={image.id} {...REFERENCE_COL}>
                <ReferenceImageTile
                  imageUrl={image.imageUrl}
                  alt={`参考图 ${index + 1}`}
                  disabled={disabled}
                  deleting={deletingId === image.id}
                  onDelete={() => onDelete(image.id)}
                  extra={
                    <SaveToLibraryButton
                      image={image}
                      onSave={() => onSaveToLibrary({ image, label: `参考图 ${index + 1}` })}
                    />
                  }
                  name={
                    <Flex gap={4} align="center">
                      {image.origin === VideoReferenceOrigin.AI_GENERATED && (
                        <Tooltip title="由素材拓展 AI 生成，只能参考构图、场景与外观，不能作为实拍或事实依据">
                          <Tag color="purple" style={{ marginInlineEnd: 0 }}>
                            AI 生成
                          </Tag>
                        </Tooltip>
                      )}
                      <ReferenceImageName
                        image={image}
                        index={index}
                        disabled={deletingId === image.id}
                      />
                    </Flex>
                  }
                />
              </Col>
            ))}
            {remaining > 0 && (
              <Col {...REFERENCE_COL}>
                <UploadTile
                  label="添加参考图"
                  disabled={disabled}
                  uploading={uploadingRole === VideoReferenceRole.REFERENCE}
                  onSelect={file => onSelectImage(VideoReferenceRole.REFERENCE, file)}
                />
              </Col>
            )}
          </Row>
        </Flex>
      </Col>
    </Row>
  )
}
