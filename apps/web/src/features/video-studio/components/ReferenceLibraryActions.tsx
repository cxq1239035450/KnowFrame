/**
 * @file 参考图的素材库操作
 * @description 参考图与首帧面板中与素材库相关的部分：图片格子上的“存入素材库”按钮（已在库中时显示标记）、从素材库添加的选择弹窗与存入弹窗。添加首帧图会替换已有首帧；存入素材库不改变生成任务的素材，任务执行中也可存入；素材拓展 AI 生成的参考图固定标注为 AI 生成。
 */
import { CheckCircleOutlined, CloudUploadOutlined } from '@ant-design/icons'
import {
  type Asset,
  type VideoReferenceImage,
  VideoReferenceOrigin,
  VideoReferenceRole,
} from '@knowframe/shared'
import { App, Button, Tooltip, Typography } from 'antd'
import { AssetPickerModal } from '@/components/AssetPickerModal'
import { getErrorMessage } from '@/lib/request'
import {
  useAttachAssetReference,
  usePickableAssets,
  useSaveReferenceToLibrary,
} from '../api/asset-library.api'
import { SaveToLibraryModal } from './SaveToLibraryModal'

export interface SavingReference {
  image: VideoReferenceImage
  label: string
}

export function SaveToLibraryButton({
  image,
  onSave,
}: {
  image: VideoReferenceImage
  onSave: () => void
}): React.JSX.Element {
  if (image.assetId)
    return (
      <Tooltip title="这张图已在素材库中">
        <Typography.Text
          type="secondary"
          style={{ fontSize: 12, padding: '0 7px', lineHeight: '24px' }}
        >
          <CheckCircleOutlined /> 素材库
        </Typography.Text>
      </Tooltip>
    )
  return (
    <Button size="small" type="text" icon={<CloudUploadOutlined />} onClick={onSave}>
      存入素材库
    </Button>
  )
}

interface ReferenceLibraryModalsProps {
  generationId: string
  picking: VideoReferenceRole | undefined
  saving: SavingReference | undefined
  onClosePicker: () => void
  onCloseSaving: () => void
}

export function ReferenceLibraryModals({
  generationId,
  picking,
  saving,
  onClosePicker,
  onCloseSaving,
}: ReferenceLibraryModalsProps): React.JSX.Element {
  const { message } = App.useApp()
  const attach = useAttachAssetReference()
  const save = useSaveReferenceToLibrary()
  const firstFrame = picking === VideoReferenceRole.FIRST_FRAME

  const pick = (asset: Asset): void => {
    if (!picking) return
    attach.mutate(
      { generationId, body: { assetId: asset.id, role: picking } },
      {
        onSuccess: () => {
          void message.success(firstFrame ? '已设为首帧图' : '已添加参考图')
          onClosePicker()
        },
        onError: error => void message.error(getErrorMessage(error)),
      },
    )
  }

  return (
    <>
      <AssetPickerModal
        open={Boolean(picking)}
        title={firstFrame ? '从素材库选择首帧图' : '从素材库添加参考图'}
        submitting={attach.isPending}
        usePickableAssets={usePickableAssets}
        onPick={pick}
        onClose={onClosePicker}
      />
      <SaveToLibraryModal
        open={Boolean(saving)}
        title={`把${saving?.label ?? '图片'}存入素材库`}
        namePlaceholder={`留空时使用“${saving?.image.name?.trim() || saving?.label || '参考图'}”`}
        fixedAuthenticity={
          saving?.image.origin === VideoReferenceOrigin.AI_GENERATED
            ? 'AI 生成（由素材拓展生成的参考图）'
            : undefined
        }
        submitting={save.isPending}
        onSubmit={body => save.mutateAsync({ generationId, imageId: saving?.image.id ?? '', body })}
        onClose={onCloseSaving}
      />
    </>
  )
}
