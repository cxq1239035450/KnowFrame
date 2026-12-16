/**
 * @file 角色图片管理区
 * @description 管理已有角色的可用图片（最多 8 张）：支持多选上传本地图片并显式透传真实性标注（默认实拍，存入素材库）、从素材库添加、一键从现有图片提取外观与服装、修改用途、调整顺序、确认或取消设定图、从角色中移除。
 */
import { EyeOutlined, PictureOutlined, UploadOutlined } from '@ant-design/icons'
import {
  type Asset,
  AssetAuthenticity,
  CHARACTER_MAX_IMAGES,
  type Character,
  CharacterImageRole,
  VIDEO_IMAGE_MIME_TYPES,
} from '@knowframe/shared'
import { App, Button, Col, Empty, Flex, Row, Segmented, Typography, Upload } from 'antd'
import { useState } from 'react'
import { AssetPickerModal } from '@/components/AssetPickerModal'
import { ASSET_AUTHENTICITY_OPTIONS, validateAssetImage } from '@/lib/asset-library'
import { assignNewCharacterImageRoles, buildCharacterImageForm } from '@/lib/characters'
import { getErrorMessage } from '@/lib/request'
import type { CharacterDrawerApi } from './character-drawer.types'
import { CharacterImageCard } from './CharacterImageCard'

interface CharacterImagesSectionProps {
  character: Character
  disabled: boolean
  extracting?: boolean
  api: Pick<
    CharacterDrawerApi,
    | 'useUploadCharacterImage'
    | 'useAddCharacterImageFromAsset'
    | 'useUpdateCharacterImage'
    | 'useRemoveCharacterImage'
    | 'useConfirmCharacterSheet'
    | 'usePickableCharacterAssets'
  >
  onExtractTraits?: () => void
}

export function CharacterImagesSection({
  character,
  disabled,
  extracting = false,
  api,
  onExtractTraits,
}: CharacterImagesSectionProps): React.JSX.Element {
  const { message } = App.useApp()
  const [picking, setPicking] = useState(false)
  const [batchUploading, setBatchUploading] = useState(false)
  const [authenticity, setAuthenticity] = useState<AssetAuthenticity>(AssetAuthenticity.REAL_PHOTO)
  const upload = api.useUploadCharacterImage()
  const addFromAsset = api.useAddCharacterImageFromAsset()
  const updateImage = api.useUpdateCharacterImage()
  const removeImage = api.useRemoveCharacterImage()
  const confirm = api.useConfirmCharacterSheet()
  const { id, images } = character
  const full = images.length >= CHARACTER_MAX_IMAGES
  const newRole = images.length ? CharacterImageRole.EXTRA : CharacterImageRole.FRONT
  const busy =
    batchUploading ||
    upload.isPending ||
    updateImage.isPending ||
    removeImage.isPending ||
    confirm.isPending
  const onError = (error: Error): void => void message.error(getErrorMessage(error))

  const pick = (asset: Asset): void =>
    addFromAsset.mutate(
      { id, body: { assetId: asset.id, role: newRole } },
      {
        onSuccess: () => {
          void message.success('已添加图片')
          setPicking(false)
        },
        onError,
      },
    )

  const uploadBatch = async (files: File[]): Promise<void> => {
    const valid: File[] = []
    for (const candidate of files) {
      const invalid = validateAssetImage(candidate)
      if (invalid) void message.error(`${candidate.name}：${invalid}`)
      else valid.push(candidate)
    }
    if (!valid.length) return
    const roles = assignNewCharacterImageRoles(images.length, valid.length)
    if (roles.length < valid.length) {
      void message.warning(`每个角色最多 ${CHARACTER_MAX_IMAGES} 张图片，超出部分已忽略`)
    }
    if (!roles.length) return
    setBatchUploading(true)
    let succeeded = 0
    try {
      for (const [index, role] of roles.entries()) {
        const target = valid[index]
        if (!target) continue
        await upload.mutateAsync({
          id,
          form: buildCharacterImageForm(target, role, authenticity),
        })
        succeeded += 1
      }
      if (succeeded > 0) {
        void message.success(`已上传 ${succeeded} 张图片，同时存入素材库`)
      }
    } catch (error) {
      onError(error instanceof Error ? error : new Error(String(error)))
    } finally {
      setBatchUploading(false)
    }
  }

  const handleBeforeUpload = (file: File, fileList: File[]): false => {
    if (file === fileList[0]) void uploadBatch(fileList)
    return false
  }

  return (
    <Flex vertical gap={12}>
      <Flex justify="space-between" align="center" wrap gap={8}>
        <Typography.Title level={5} style={{ margin: 0 }}>
          角色图片{' '}
          <Typography.Text type="secondary">
            {images.length} / {CHARACTER_MAX_IMAGES}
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
            disabled={disabled || busy}
            onChange={setAuthenticity}
          />
        </Flex>
      </Flex>
      <Flex gap={8} wrap>
        <Upload
          multiple
          accept={VIDEO_IMAGE_MIME_TYPES.join(',')}
          showUploadList={false}
          disabled={disabled || full || busy}
          beforeUpload={handleBeforeUpload}
        >
          <Button
            htmlType="button"
            icon={<UploadOutlined />}
            loading={batchUploading || upload.isPending}
            disabled={disabled || full || busy}
          >
            上传图片（可多选）
          </Button>
        </Upload>
        <Button
          htmlType="button"
          icon={<PictureOutlined />}
          disabled={disabled || full || busy}
          onClick={() => setPicking(true)}
        >
          从素材库添加
        </Button>
        {onExtractTraits && images.length > 0 && (
          <Button
            htmlType="button"
            type="dashed"
            icon={<EyeOutlined />}
            loading={extracting}
            disabled={disabled || busy}
            onClick={onExtractTraits}
          >
            从图片提取外观与服装
          </Button>
        )}
      </Flex>
      {images.length === 0 ? (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description="还没有图片。上传角色照片，或在下方让 Agent 生成设定图"
        />
      ) : (
        <Row gutter={[12, 12]}>
          {images.map((image, index) => {
            const confirmed =
              image.assetId !== null && image.assetId === character.confirmedSheetAssetId
            return (
              <Col key={image.id} xs={12} sm={8}>
                <CharacterImageCard
                  image={image}
                  alt={`${character.name} 第 ${index + 1} 张参考图`}
                  confirmed={confirmed}
                  first={index === 0}
                  last={index === images.length - 1}
                  disabled={disabled || busy}
                  onMove={offset =>
                    updateImage.mutate(
                      { id, imageId: image.id, body: { sortOrder: index + offset } },
                      { onError },
                    )
                  }
                  onRoleChange={role =>
                    updateImage.mutate({ id, imageId: image.id, body: { role } }, { onError })
                  }
                  onToggleConfirm={() =>
                    confirm.mutate(
                      { id, body: { imageId: confirmed ? null : image.id } },
                      {
                        onSuccess: () =>
                          void message.success(confirmed ? '已取消确认' : '已确认设定图'),
                        onError,
                      },
                    )
                  }
                  onRemove={() => removeImage.mutate({ id, imageId: image.id }, { onError })}
                />
              </Col>
            )
          })}
        </Row>
      )}
      <AssetPickerModal
        open={picking}
        title="从素材库添加角色图片"
        submitting={addFromAsset.isPending}
        usePickableAssets={api.usePickableCharacterAssets}
        onPick={pick}
        onClose={() => setPicking(false)}
      />
    </Flex>
  )
}
