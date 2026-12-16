/**
 * @file 新建角色待添加图片区
 * @description 新建角色保存前直接多选上传本地角色照片或从素材库选图（最多 8 张），可显式标注上传图片真实性（默认实拍）、调整每张图用途、移除，并支持一键从已选图片识别角色外观与服装回填表单；卸载或移除时释放本地预览 URL。
 */
import {
  DeleteOutlined,
  EyeOutlined,
  PictureOutlined,
  UploadOutlined,
} from '@ant-design/icons'
import {
  type Asset,
  AssetAuthenticity,
  CHARACTER_MAX_EXTRACT_IMAGES,
  CHARACTER_MAX_IMAGES,
  type CharacterImageRole,
  VIDEO_IMAGE_MIME_TYPES,
} from '@knowframe/shared'
import {
  App,
  Button,
  Card,
  Col,
  Empty,
  Flex,
  Image,
  Row,
  Segmented,
  Select,
  Tag,
  Typography,
  Upload,
} from 'antd'
import { useState } from 'react'
import { AssetPickerModal, type UsePickableAssets } from '@/components/AssetPickerModal'
import {
  ASSET_AUTHENTICITY_LABELS,
  ASSET_AUTHENTICITY_OPTIONS,
  defaultAssetName,
  validateAssetImage,
} from '@/lib/asset-library'
import { assignNewCharacterImageRoles, CHARACTER_IMAGE_ROLE_OPTIONS } from '@/lib/characters'
import type { StagedCharacterImage } from './character-drawer.types'

interface CharacterStagedImagesSectionProps {
  items: readonly StagedCharacterImage[]
  disabled: boolean
  extracting: boolean
  usePickableAssets: UsePickableAssets
  onAddUploads: (files: File[], authenticity: AssetAuthenticity) => void
  onAddAsset: (asset: Asset) => void
  onRoleChange: (key: string, role: CharacterImageRole) => void
  onRemove: (key: string) => void
  onExtractTraits: () => void
}

export function CharacterStagedImagesSection({
  items,
  disabled,
  extracting,
  usePickableAssets,
  onAddUploads,
  onAddAsset,
  onRoleChange,
  onRemove,
  onExtractTraits,
}: CharacterStagedImagesSectionProps): React.JSX.Element {
  const { message } = App.useApp()
  const [picking, setPicking] = useState(false)
  const [authenticity, setAuthenticity] = useState<AssetAuthenticity>(AssetAuthenticity.REAL_PHOTO)
  const full = items.length >= CHARACTER_MAX_IMAGES

  const handleBeforeUpload = (file: File, fileList: File[]): false => {
    if (file !== fileList[0]) return false
    const valid: File[] = []
    for (const candidate of fileList) {
      const error = validateAssetImage(candidate)
      if (error) {
        void message.error(`${candidate.name}：${error}`)
      } else {
        valid.push(candidate)
      }
    }
    if (!valid.length) return false
    const roles = assignNewCharacterImageRoles(items.length, valid.length)
    if (roles.length < valid.length) {
      void message.warning(`最多添加 ${CHARACTER_MAX_IMAGES} 张图片，超出部分已忽略`)
    }
    if (roles.length > 0) onAddUploads(valid.slice(0, roles.length), authenticity)
    return false
  }

  return (
    <Flex vertical gap={12}>
      <Flex justify="space-between" align="center" wrap gap={8}>
        <Typography.Title level={5} style={{ margin: 0 }}>
          角色参考图（可选）{' '}
          <Typography.Text type="secondary">
            {items.length} / {CHARACTER_MAX_IMAGES}
          </Typography.Text>
        </Typography.Title>
        <Flex gap={8} wrap align="center">
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            上传标注：
          </Typography.Text>
          <Segmented<AssetAuthenticity>
            size="small"
            aria-label="上传图片真实性"
            options={ASSET_AUTHENTICITY_OPTIONS}
            value={authenticity}
            disabled={disabled}
            onChange={setAuthenticity}
          />
        </Flex>
      </Flex>
      <Flex gap={8} wrap>
        <Upload
          multiple
          accept={VIDEO_IMAGE_MIME_TYPES.join(',')}
          showUploadList={false}
          disabled={disabled || full}
          beforeUpload={handleBeforeUpload}
        >
          <Button htmlType="button" icon={<UploadOutlined />} disabled={disabled || full}>
            选择照片（可多选）
          </Button>
        </Upload>
        <Button
          htmlType="button"
          icon={<PictureOutlined />}
          disabled={disabled || full}
          onClick={() => setPicking(true)}
        >
          从素材库添加
        </Button>
        {items.length > 0 && (
          <Button
            htmlType="button"
            type="dashed"
            icon={<EyeOutlined />}
            loading={extracting}
            disabled={disabled}
            onClick={onExtractTraits}
          >
            从图片提取外观与服装
            {items.length > CHARACTER_MAX_EXTRACT_IMAGES
              ? `（取前 ${CHARACTER_MAX_EXTRACT_IMAGES} 张）`
              : ''}
          </Button>
        )}
      </Flex>
      {items.length === 0 ? (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description="可先选择 1–3 张人物照片，让 AI 自动提取外观与服装描述，创建角色时一并上传"
        />
      ) : (
        <Row gutter={[12, 12]}>
          {items.map((item, index) => {
            const label = defaultAssetName(item.name) || `图片 ${index + 1}`
            return (
              <Col key={item.key} xs={12} sm={8}>
                <Card
                  size="small"
                  actions={[
                    <Button
                      key="remove"
                      htmlType="button"
                      type="text"
                      size="small"
                      danger
                      aria-label={`移除 ${label}`}
                      icon={<DeleteOutlined />}
                      disabled={disabled}
                      onClick={() => onRemove(item.key)}
                    >
                      移除
                    </Button>,
                  ]}
                  cover={
                    <Flex
                      align="center"
                      justify="center"
                      style={{
                        aspectRatio: '1 / 1',
                        background: 'var(--ant-color-fill-quaternary)',
                      }}
                    >
                      <Image
                        src={item.previewUrl}
                        alt={label}
                        style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }}
                      />
                    </Flex>
                  }
                >
                  <Flex vertical gap={6}>
                    <Select
                      size="small"
                      aria-label={`${label} 图片用途`}
                      value={item.role}
                      options={CHARACTER_IMAGE_ROLE_OPTIONS}
                      disabled={disabled}
                      onChange={role => onRoleChange(item.key, role)}
                    />
                    <Flex gap={4} wrap>
                      <Tag bordered={false}>{item.kind === 'upload' ? '待上传' : '素材库'}</Tag>
                      {item.kind === 'upload' && (
                        <Tag color={ASSET_AUTHENTICITY_LABELS[item.authenticity].color}>
                          {ASSET_AUTHENTICITY_LABELS[item.authenticity].label}
                        </Tag>
                      )}
                    </Flex>
                  </Flex>
                </Card>
              </Col>
            )
          })}
        </Row>
      )}
      <AssetPickerModal
        open={picking}
        title="从素材库添加角色图片"
        submitting={false}
        usePickableAssets={usePickableAssets}
        onPick={asset => {
          onAddAsset(asset)
          setPicking(false)
        }}
        onClose={() => setPicking(false)}
      />
    </Flex>
  )
}
