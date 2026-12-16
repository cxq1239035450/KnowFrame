/**
 * @file 素材拓展生成结果
 * @description 列出排队、生成中与已完成的素材需求：生成中显示状态，完成后显示缩略图、“AI 生成”标记、目标镜头与未能绑定的说明，可把图片存入素材库（固定标注为 AI 生成）或从清单移除（已加入的参考图与分镜绑定保留），并可继续优化生成新版本、在版本间切换采用。参考图已被删除时只显示说明。
 */
import { CheckCircleOutlined, CloudUploadOutlined, DeleteOutlined } from '@ant-design/icons'
import {
  type VideoMaterialNeed,
  type VideoMaterialNeedSet,
  VideoMaterialNeedStatus,
  type VideoReferenceImage,
} from '@knowframe/shared'
import { App, Button, Flex, Image, Popconfirm, Tag, Typography } from 'antd'
import { useState } from 'react'
import { getErrorMessage } from '@/lib/request'
import { useSaveReferenceToLibrary } from '../api/asset-library.api'
import { useDeleteMaterialNeed } from '../api/material-needs.api'
import { isEditableNeed, MATERIAL_NEED_STATUS_META } from '../material-needs'
import { MaterialNeedVersions } from './MaterialNeedVersions'
import { SaveToLibraryModal } from './SaveToLibraryModal'

interface MaterialNeedResultsProps {
  set: VideoMaterialNeedSet
  references: VideoReferenceImage[]
  shotCount: number
  /** 任务执行中：不能切换素材版本 */
  locked: boolean
  /** 生成前审核仍有效：继续优化前提醒会使审核失效 */
  reviewCurrent?: boolean
}

const THUMB_STYLE: React.CSSProperties = {
  width: 72,
  height: 72,
  flex: '0 0 72px',
  borderRadius: 6,
  overflow: 'hidden',
  background: 'var(--ant-color-fill-quaternary)',
}

export function MaterialNeedResults({
  set,
  references,
  shotCount,
  locked,
  reviewCurrent,
}: MaterialNeedResultsProps): React.JSX.Element | null {
  const { message } = App.useApp()
  const remove = useDeleteMaterialNeed()
  const save = useSaveReferenceToLibrary()
  const [saving, setSaving] = useState<VideoMaterialNeed>()
  const items = set.items.filter(item => !isEditableNeed(item))
  if (!items.length) return null

  const removeItem = (needId: string): void =>
    remove.mutate(
      { generationId: set.generationId, needId },
      { onError: error => void message.error(getErrorMessage(error)) },
    )

  return (
    <Flex vertical gap={8}>
      {items.map(item => {
        const meta = MATERIAL_NEED_STATUS_META[item.status]
        const image = references.find(ref => ref.id === item.imageId)
        const completed = item.status === VideoMaterialNeedStatus.COMPLETED
        const shots = item.shotIndexes
          .map(index => (index < shotCount ? `镜头 ${index + 1}` : `镜头 ${index + 1}（已删除）`))
          .join('、')
        return (
          <Flex key={item.id} gap={12} align="flex-start">
            <Flex align="center" justify="center" style={THUMB_STYLE}>
              {item.imageUrl ? (
                <Image src={item.imageUrl} alt={item.name} style={{ objectFit: 'cover' }} />
              ) : (
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  {completed ? '已删除' : '等待中'}
                </Typography.Text>
              )}
            </Flex>
            <Flex vertical gap={4} style={{ flex: 1, minWidth: 0 }}>
              <Flex gap={6} align="center" wrap>
                <Typography.Text strong style={{ overflowWrap: 'anywhere' }}>
                  {item.name}
                </Typography.Text>
                {completed && <Tag color="purple">AI 生成</Tag>}
                <Tag color={meta.color}>{meta.label}</Tag>
              </Flex>
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                {shots} · {item.purpose}
              </Typography.Text>
              {item.note && (
                <Typography.Text type="warning" style={{ fontSize: 12 }}>
                  {item.note}
                </Typography.Text>
              )}
              {completed && (
                <Flex gap={4} wrap>
                  {image?.assetId ? (
                    <Typography.Text type="secondary" style={{ fontSize: 12, lineHeight: '24px' }}>
                      <CheckCircleOutlined /> 已在素材库
                    </Typography.Text>
                  ) : (
                    image && (
                      <Button
                        size="small"
                        type="text"
                        icon={<CloudUploadOutlined />}
                        onClick={() => setSaving(item)}
                      >
                        存入素材库
                      </Button>
                    )
                  )}
                  <Popconfirm
                    title="从清单移除？已加入的参考图与分镜绑定会保留。"
                    okText="移除"
                    cancelText="取消"
                    onConfirm={() => removeItem(item.id)}
                  >
                    <Button size="small" type="text" danger icon={<DeleteOutlined />}>
                      移除
                    </Button>
                  </Popconfirm>
                </Flex>
              )}
              {completed && (
                <MaterialNeedVersions
                  generationId={set.generationId}
                  need={item}
                  locked={locked}
                  reviewCurrent={reviewCurrent}
                />
              )}
            </Flex>
          </Flex>
        )
      })}
      <SaveToLibraryModal
        open={Boolean(saving)}
        title={`把“${saving?.name ?? ''}”存入素材库`}
        namePlaceholder={`留空时使用“${saving?.name ?? '参考图'}”`}
        fixedAuthenticity="AI 生成（由素材拓展生成的参考图）"
        submitting={save.isPending}
        onSubmit={body =>
          save.mutateAsync({
            generationId: set.generationId,
            imageId: saving?.imageId ?? '',
            body,
          })
        }
        onClose={() => setSaving(undefined)}
      />
    </Flex>
  )
}
