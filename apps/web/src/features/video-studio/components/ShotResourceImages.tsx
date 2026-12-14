/**
 * @file 分镜资源图片选择器
 * @description 展示任务参考图缩略图与选中图的大图预览，支持本地选图。只用上传的文件名建议名称，不从签名地址推断文件信息。
 */
import { CheckOutlined, UploadOutlined } from '@ant-design/icons'
import {
  VIDEO_IMAGE_MIME_TYPES,
  VIDEO_MAX_IMAGE_BYTES,
  VIDEO_MAX_REFERENCE_IMAGES,
  type VideoShotResource,
} from '@knowframe/shared'
import { Button, Flex, Image } from 'antd'
import { useRef } from 'react'
import type { ShotResourceChoice } from './shot-resource-panel'

interface Props {
  choices: ShotResourceChoice[]
  original?: VideoShotResource
  imageId?: string
  disabled: boolean
  uploading: boolean
  error: string
  onSelect: (id: string) => void
  onUpload: (file: File) => void
}

export function ShotResourceImages({
  choices,
  original,
  imageId,
  disabled,
  uploading,
  error,
  onSelect,
  onUpload,
}: Props): React.JSX.Element {
  const input = useRef<HTMLInputElement>(null)
  const selected = choices.find(choice => choice.image.id === imageId)
  const previous = choices.find(choice => choice.image.id === original?.imageId)
  const full = choices.length >= VIDEO_MAX_REFERENCE_IMAGES
  return (
    <div className="srp-images">
      <Flex justify="space-between" align="center">
        <span>
          任务参考图{' '}
          <span className="srp-caption">
            {choices.length}/{VIDEO_MAX_REFERENCE_IMAGES}
          </span>
        </span>
        <input
          ref={input}
          type="file"
          hidden
          accept={VIDEO_IMAGE_MIME_TYPES.join(',')}
          disabled={disabled || full}
          aria-label="选择本地图片"
          onChange={event => {
            const file = event.currentTarget.files?.[0]
            event.currentTarget.value = ''
            if (file) onUpload(file)
          }}
        />
        <Button
          icon={<UploadOutlined />}
          disabled={disabled || full}
          loading={uploading}
          size="small"
          onClick={() => input.current?.click()}
        >
          {uploading ? '上传中' : '上传图片'}
        </Button>
      </Flex>
      <div className="srp-caption">
        {full
          ? '参考图已满，可用同一张图关联多个名称。'
          : `JPG、PNG、WebP，最大 ${VIDEO_MAX_IMAGE_BYTES / 1024 / 1024} MB`}
      </div>
      {error && <div role="alert">{error}</div>}
      {choices.length > 0 && (
        <div className="srp-thumbnails" role="group" aria-label="选择任务参考图">
          {choices.map(({ image, label }) => (
            <button
              type="button"
              key={image.id}
              aria-label={label}
              title={label}
              disabled={disabled}
              aria-pressed={image.id === imageId}
              onClick={() => onSelect(image.id)}
            >
              <img alt="" src={image.imageUrl} />
              {image.id === imageId && <CheckOutlined />}
            </button>
          ))}
        </div>
      )}
      {selected && (
        <Image
          classNames={{ root: 'srp-preview' }}
          src={selected.image.imageUrl}
          alt={selected.label}
          width="100%"
        />
      )}
      {original && (!previous || original.imageId !== imageId) && (
        <div className="srp-caption">
          原图 · {original.fileName ?? previous?.label ?? '未记录文件名'}
          {!previous && '（已不可用）'}
        </div>
      )}
      {selected ? (
        <div className="srp-file" aria-live="polite">
          <span className="srp-caption">{original?.imageId === imageId ? '已关联' : '已选择'}</span>
          {selected.label}
        </div>
      ) : (
        <div className="srp-caption">
          {choices.length
            ? '选择一张参考图，可放大预览。'
            : '请先上传参考图，上传后会保存在本任务中。'}
        </div>
      )}
    </div>
  )
}
