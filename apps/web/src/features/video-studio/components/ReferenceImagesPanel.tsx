/**
 * @file 参考图与首帧面板
 * @description 生成视频页和补充素材弹窗共用首帧与参考图管理。弹窗中先暂存所选文件，确认后上传；从素材库选择的图片确认后直接添加。生成或审核中禁止改图，存入素材库不受限制；参考图名称只是标签，随时可改，上传时默认取文件名。首帧起拍时提示首帧图必填、参考图只作用于后续分段（引导方式默认取任务已保存的值，镜头制作页传入草稿中的值）。
 */
import { VideoClipGuideMode, type VideoGeneration, VideoReferenceRole } from '@knowframe/shared'
import { App, Button, Card, Flex, Result, Skeleton, Tag, Typography } from 'antd'
import { useState } from 'react'
import { getErrorMessage } from '@/lib/request'
import {
  useDeleteReferenceImage,
  useReferenceImages,
  useUploadReferenceImage,
} from '../api/reference-images.api'
import { validateViewImage } from '../product-views'
import { defaultReferenceName } from '../reference-images'
import { ReferenceImageGrid } from './ReferenceImageGrid'
import { ReferenceLibraryModals, type SavingReference } from './ReferenceLibraryActions'

interface ReferenceImagesPanelProps {
  generation: VideoGeneration
  embedded?: boolean
  locked?: boolean
  firstFrameMode?: boolean
}

export function ReferenceImagesPanel({
  generation,
  locked: parentLocked,
  embedded,
  firstFrameMode = generation.clipGuideMode === VideoClipGuideMode.FIRST_FRAME,
}: ReferenceImagesPanelProps): React.JSX.Element {
  const locked = !!parentLocked || generation.running || generation.scriptReview.running
  const notice = locked && <Tag color="processing">任务执行中，暂不可修改</Tag>
  const editor = (
    <ImageEditor
      key={generation.id}
      generationId={generation.id}
      locked={locked}
      embedded={embedded}
      firstFrameMode={firstFrameMode}
    />
  )
  if (embedded)
    return (
      <Flex vertical gap={12}>
        {notice}
        {editor}
      </Flex>
    )
  return (
    <Card title="首帧与参考图（可选）" size="small" extra={notice}>
      {editor}
    </Card>
  )
}

function ImageEditor({
  generationId,
  locked,
  embedded,
  firstFrameMode,
}: {
  generationId: string
  locked: boolean
  embedded?: boolean
  firstFrameMode: boolean
}): React.JSX.Element {
  const { message } = App.useApp()
  const { data: set, isLoading, error, refetch } = useReferenceImages(generationId)
  const upload = useUploadReferenceImage()
  const remove = useDeleteReferenceImage()
  const [selection, setSelection] = useState<{ role: VideoReferenceRole; file: File }>()
  const [picking, setPicking] = useState<VideoReferenceRole>()
  const [saving, setSaving] = useState<SavingReference>()
  const busy = locked || upload.isPending || remove.isPending
  const disabled = busy || Boolean(selection)

  if (isLoading) return <Skeleton active paragraph={{ rows: 3 }} />
  if (!set) {
    return (
      <Result
        status="error"
        title={getErrorMessage(error)}
        extra={<Button onClick={() => void refetch()}>重试</Button>}
      />
    )
  }

  const handleUpload = (role: VideoReferenceRole, file: File): void => {
    if (busy) return
    const name = role === VideoReferenceRole.REFERENCE ? defaultReferenceName(file.name) : undefined
    upload.mutate(
      { generationId, role, file, name },
      {
        onSuccess: () => {
          setSelection(undefined)
          message.success(role === VideoReferenceRole.FIRST_FRAME ? '已上传首帧图' : '已添加参考图')
        },
        onError: err => message.error(getErrorMessage(err)),
      },
    )
  }

  const selectImage = (role: VideoReferenceRole, file: File): void => {
    if (disabled) return
    const invalid = validateViewImage(file)
    if (invalid) {
      message.error(invalid)
      return
    }
    if (embedded) setSelection({ role, file })
    else handleUpload(role, file)
  }

  const handleDelete = (imageId: string): void =>
    remove.mutate(
      { generationId, imageId },
      {
        onSuccess: () => message.success('已删除'),
        onError: err => message.error(getErrorMessage(err)),
      },
    )

  return (
    <>
      <ReferenceImageGrid
        set={set}
        firstFrameMode={firstFrameMode}
        disabled={disabled}
        uploadingRole={upload.isPending ? upload.variables?.role : undefined}
        deletingId={remove.isPending ? remove.variables?.imageId : undefined}
        onSelectImage={selectImage}
        onDelete={handleDelete}
        onPickFromLibrary={setPicking}
        onSaveToLibrary={setSaving}
      />
      {selection && (
        <Flex gap={8} align="center" wrap>
          <Typography.Text style={{ flex: '1 1 180px', overflowWrap: 'anywhere' }}>
            {selection.role === VideoReferenceRole.FIRST_FRAME ? '首帧图' : '参考图'} ·{' '}
            {selection.file.name}
          </Typography.Text>
          <Button disabled={upload.isPending} onClick={() => setSelection(undefined)}>
            取消选择
          </Button>
          <Button
            type="primary"
            disabled={busy}
            loading={upload.isPending}
            onClick={() => handleUpload(selection.role, selection.file)}
          >
            {selection.role === VideoReferenceRole.FIRST_FRAME && set.firstFrame
              ? '确认替换首帧'
              : '确认上传'}
          </Button>
        </Flex>
      )}
      <ReferenceLibraryModals
        generationId={generationId}
        picking={picking}
        saving={saving}
        onClosePicker={() => setPicking(undefined)}
        onCloseSaving={() => setSaving(undefined)}
      />
    </>
  )
}
