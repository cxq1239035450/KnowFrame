/**
 * @file 分镜资源关联侧栏
 * @description 从当前任务的参考图建立人物、道具或场景绑定。图片先上传到任务，关联由分镜编辑器保存，改绑或解除时不删除图片。
 */
import { CloseOutlined, LinkOutlined } from '@ant-design/icons'
import {
  VIDEO_MAX_REFERENCE_IMAGES,
  type VideoReferenceImage,
  VideoReferenceRole,
  VideoResourceKind,
  type VideoShotResource,
} from '@knowframe/shared'
import { Button, Flex } from 'antd'
import { useState } from 'react'
import { getErrorMessage } from '@/lib/request'
import { useUploadReferenceImage } from '../api/reference-images.api'
import { validateViewImage } from '../product-views'
import { defaultReferenceName } from '../reference-images'
import { ShotResourceFormFields } from './ShotResourceFormFields'
import { ShotResourceImages } from './ShotResourceImages'
import {
  shotResourceChoices,
  uploadedImageId,
  prepareShotResource,
  shotFileName,
  suggestShotName,
  uniqueShotName,
} from './shot-resource-panel'
import './shot-resource-panel.css'

interface Props {
  generationId: string
  references: VideoReferenceImage[]
  resources: VideoShotResource[]
  selectedName?: string
  /** 新建关联时预先选中的参考图 */
  initialImageId?: string
  selectionText: string
  disabled: boolean
  onSave: (resource: VideoShotResource, previousName?: string) => void
  onRemove: (name: string) => void
  onInsert: (name: string) => void
  onClose: () => void
}

export function ShotResourcePanel({
  generationId,
  references,
  resources,
  selectedName,
  initialImageId,
  selectionText,
  disabled,
  onSave,
  onRemove,
  onInsert,
  onClose,
}: Props): React.JSX.Element {
  const original = resources.find(item => item.name === selectedName)
  const [kind, setKind] = useState<VideoResourceKind>(original?.kind ?? VideoResourceKind.PERSON)
  const [editedName, setEditedName] = useState<string>()
  const [imageId, setImageId] = useState(original?.imageId ?? initialImageId)
  const [uploads, setUploads] = useState<Record<string, string>>({})
  const [uploadError, setUploadError] = useState('')
  const upload = useUploadReferenceImage()
  const busy = disabled || upload.isPending
  const full = !original && resources.length >= VIDEO_MAX_REFERENCE_IMAGES
  const focusName = !original && !selectionText && !full && !disabled
  const choices = shotResourceChoices(generationId, references, resources, uploads)
  const selected = choices.find(choice => choice.image.id === imageId)
  const suggested = suggestShotName(
    selectionText,
    selected?.image.name?.trim() || selected?.fileName,
  )
  const name =
    editedName ??
    original?.name ??
    (selectionText.trim() ? suggested : uniqueShotName(suggested, resources))
  const { nameError, resource } = prepareShotResource(
    kind,
    name,
    selected,
    resources,
    original?.name,
  )
  const valid = !busy && !full && !!resource
  const unchanged =
    original &&
    kind === original.kind &&
    name.trim() === original.name &&
    original.imageId === imageId
  const save = (): void => {
    if (valid && !unchanged) onSave(resource, original?.name)
  }
  const onUpload = (file: File): void => {
    if (busy || full || choices.length >= VIDEO_MAX_REFERENCE_IMAGES) return
    const invalid = validateViewImage(file)
    if (invalid || !file.size) {
      setUploadError(invalid ?? '图片文件为空，请重新选择。')
      return
    }
    setUploadError('')
    upload.mutate(
      {
        generationId,
        role: VideoReferenceRole.REFERENCE,
        file,
        name: defaultReferenceName(file.name),
      },
      {
        onError: error => setUploadError(`上传失败，${getErrorMessage(error)}`),
        onSuccess: result => {
          const id = uploadedImageId(generationId, references, result)
          if (!id) {
            setUploadError('未能定位新图片，请从本任务的参考图中手动选择。')
            return
          }
          setUploads(previous => ({ ...previous, [id]: shotFileName(file.name) }))
          setImageId(id)
        },
      },
    )
  }

  return (
    <section
      className="shot-resource-panel"
      aria-label="分镜资源"
      aria-busy={upload.isPending}
      onKeyDown={event => {
        if (
          event.nativeEvent.isComposing ||
          event.key !== 'Escape' ||
          !event.currentTarget.contains(event.target as Node)
        )
          return
        event.stopPropagation()
        if (!upload.isPending) onClose()
      }}
    >
      <Flex align="center" justify="space-between" className="srp-header">
        <strong>{original ? '编辑资源' : '关联资源'}</strong>
        <span className="srp-caption">
          已关联 {resources.length}/{VIDEO_MAX_REFERENCE_IMAGES}
        </span>
        <Button
          type="text"
          icon={<CloseOutlined />}
          aria-label="关闭资源面板"
          autoFocus={!focusName}
          disabled={upload.isPending}
          onClick={onClose}
        />
      </Flex>
      <div className="srp-content">
        <ShotResourceFormFields
          kind={kind}
          name={name}
          nameError={nameError}
          original={original}
          focusName={focusName}
          disabled={busy}
          full={full}
          onKindChange={setKind}
          onNameChange={setEditedName}
          onSave={save}
        />
        <ShotResourceImages
          choices={choices}
          original={original}
          imageId={imageId}
          disabled={busy || full}
          uploading={upload.isPending}
          error={uploadError}
          onSelect={id => {
            setImageId(id)
            setUploadError('')
          }}
          onUpload={onUpload}
        />
      </div>
      <div className="srp-actions">
        {original && (
          <Button disabled={!valid || !unchanged} onClick={() => onInsert(original.name)}>
            插入名称
          </Button>
        )}
        <Button
          type="primary"
          icon={<LinkOutlined />}
          disabled={!valid || !!unchanged}
          onClick={save}
        >
          {original ? '保存修改' : '保存关联'}
        </Button>
      </div>
      {original && (
        <Flex gap={8} align="center" className="srp-remove">
          <Button
            danger
            type="text"
            size="small"
            disabled={busy}
            onClick={() => onRemove(original.name)}
          >
            解除关联
          </Button>
          <span className="srp-caption">更换或解除会同步到本任务所有同名引用，保留原图。</span>
        </Flex>
      )}
    </section>
  )
}
