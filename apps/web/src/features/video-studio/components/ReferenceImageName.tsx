/**
 * @file 参考图名称
 * @description 显示参考图名称并支持就地改名，未命名时按上传顺序显示编号。名称只是图片标签，改名不会改写分镜中已关联的资源名称。
 */
import { VIDEO_MAX_REFERENCE_NAME, type VideoReferenceImage } from '@knowframe/shared'
import { App, Typography } from 'antd'
import { getErrorMessage } from '@/lib/request'
import { useRenameReferenceImage } from '../api/reference-images.api'
import { normalizeReferenceName, referenceImageLabel } from '../reference-images'

interface Props {
  image: VideoReferenceImage
  index: number
  disabled?: boolean
  className?: string
}

export function ReferenceImageName({
  image,
  index,
  disabled,
  className,
}: Props): React.JSX.Element {
  const { message } = App.useApp()
  const rename = useRenameReferenceImage()
  const label = referenceImageLabel(image, index)
  const pending = rename.isPending && rename.variables?.imageId === image.id
  const save = (value: string): void => {
    const name = normalizeReferenceName(value.replace(/[\r\n\t]+/g, ' '))
    if (name === undefined) {
      void message.error(`名称最多 ${VIDEO_MAX_REFERENCE_NAME} 个字`)
      return
    }
    if (name === (image.name ?? '')) return
    rename.mutate(
      { generationId: image.generationId, imageId: image.id, name },
      {
        onSuccess: () => void message.success(name ? '已保存名称' : '已清除名称'),
        onError: error => void message.error(getErrorMessage(error)),
      },
    )
  }
  return (
    <Typography.Text
      className={className}
      type={image.name ? undefined : 'secondary'}
      ellipsis={{ tooltip: label }}
      editable={
        disabled || pending
          ? false
          : {
              text: image.name ?? '',
              maxLength: VIDEO_MAX_REFERENCE_NAME,
              tooltip: '修改名称',
              triggerType: ['icon', 'text'],
              onChange: save,
            }
      }
      aria-label={'参考图名称 ' + label}
    >
      {pending ? rename.variables?.name || referenceImageLabel({}, index) : label}
    </Typography.Text>
  )
}
