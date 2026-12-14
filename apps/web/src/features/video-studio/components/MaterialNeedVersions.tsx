/**
 * @file 素材图版本列表
 * @description 已完成素材下的版本缩略图条（v1 为首次生成，之后为继续优化）：显示状态、修改说明与“当前采用”标记，点击缩略图预览大图；已完成且未采用的版本可“采用此版”（替换该素材参考图内容，分镜绑定不变，任务执行中不可采用），未采用且不在生成中的版本可删除，失败的版本显示原因。下方是继续优化的输入区。
 */
import { DeleteOutlined } from '@ant-design/icons'
import {
  type VideoMaterialNeed,
  VideoMaterialNeedStatus,
  type VideoMaterialVersion,
} from '@knowframe/shared'
import { App, Button, Flex, Image, Popconfirm, Tag, Tooltip, Typography } from 'antd'
import { getErrorMessage } from '@/lib/request'
import { useAdoptMaterialVersion, useDeleteMaterialVersion } from '../api/material-needs.api'
import {
  adoptBlockReason,
  canDeleteVersion,
  MATERIAL_VERSION_STATUS_META,
  sortedVersions,
} from '../material-versions'
import { MaterialRefineForm } from './MaterialRefineForm'

interface MaterialNeedVersionsProps {
  generationId: string
  need: VideoMaterialNeed
  /** 任务执行中：不能切换版本 */
  locked: boolean
}

const THUMB_STYLE: React.CSSProperties = {
  width: 56,
  height: 56,
  borderRadius: 6,
  overflow: 'hidden',
  background: 'var(--ant-color-fill-quaternary)',
}

export function MaterialNeedVersions({
  generationId,
  need,
  locked,
}: MaterialNeedVersionsProps): React.JSX.Element {
  const { message } = App.useApp()
  const adopt = useAdoptMaterialVersion()
  const remove = useDeleteMaterialVersion()
  const versions = sortedVersions(need)
  const onError = (error: Error): void => void message.error(getErrorMessage(error))

  const adoptVersion = (version: VideoMaterialVersion): void =>
    adopt.mutate(
      { generationId, needId: need.id, versionId: version.id },
      {
        onSuccess: () => void message.success(`已采用 v${version.version}，分镜引用的参考图已更新`),
        onError,
      },
    )
  const removeVersion = (version: VideoMaterialVersion): void =>
    remove.mutate({ generationId, needId: need.id, versionId: version.id }, { onError })

  return (
    <Flex vertical gap={6}>
      {versions.length > 1 && (
        <Image.PreviewGroup>
          <Flex gap={8} wrap>
            {versions.map(version => (
              <VersionCard
                key={version.id}
                version={version}
                name={need.name}
                adoptReason={adoptBlockReason(version, locked)}
                adopting={adopt.isPending && adopt.variables?.versionId === version.id}
                onAdopt={() => adoptVersion(version)}
                onDelete={() => removeVersion(version)}
              />
            ))}
          </Flex>
        </Image.PreviewGroup>
      )}
      <MaterialRefineForm generationId={generationId} need={need} />
    </Flex>
  )
}

interface VersionCardProps {
  version: VideoMaterialVersion
  name: string
  adoptReason: string | undefined
  adopting: boolean
  onAdopt: () => void
  onDelete: () => void
}

function VersionCard({
  version,
  name,
  adoptReason,
  adopting,
  onAdopt,
  onDelete,
}: VersionCardProps): React.JSX.Element {
  const meta = MATERIAL_VERSION_STATUS_META[version.status]
  const completed = version.status === VideoMaterialNeedStatus.COMPLETED
  const failed = version.status === VideoMaterialNeedStatus.FAILED
  const caption = version.instruction ?? '首次生成'
  return (
    <Flex vertical gap={4} align="center" style={{ width: 88 }}>
      <Tooltip title={caption}>
        <Flex align="center" justify="center" style={THUMB_STYLE}>
          {version.imageUrl ? (
            <Image
              src={version.imageUrl}
              alt={`${name} v${version.version}`}
              width={56}
              height={56}
              style={{ objectFit: 'cover' }}
            />
          ) : (
            <Typography.Text type={failed ? 'danger' : 'secondary'} style={{ fontSize: 12 }}>
              {meta.label}
            </Typography.Text>
          )}
        </Flex>
      </Tooltip>
      <Flex gap={2} align="center" wrap justify="center">
        <Typography.Text style={{ fontSize: 12 }}>v{version.version}</Typography.Text>
        {version.adopted ? (
          <Tag color="blue" style={{ marginInlineEnd: 0 }}>
            当前采用
          </Tag>
        ) : (
          !completed && (
            <Tag color={meta.color} style={{ marginInlineEnd: 0 }}>
              {meta.label}
            </Tag>
          )
        )}
      </Flex>
      {failed && version.error && (
        <Typography.Text
          type="danger"
          style={{ fontSize: 12, textAlign: 'center' }}
          ellipsis={{ tooltip: version.error }}
        >
          {version.error}
        </Typography.Text>
      )}
      {!version.adopted && (
        <Flex gap={0} align="center">
          {completed && (
            <Tooltip title={adoptReason}>
              <Button
                size="small"
                type="link"
                disabled={Boolean(adoptReason)}
                loading={adopting}
                onClick={onAdopt}
              >
                采用此版
              </Button>
            </Tooltip>
          )}
          {canDeleteVersion(version) && (
            <Popconfirm
              title={`删除 v${version.version}？`}
              okText="删除"
              cancelText="取消"
              onConfirm={onDelete}
            >
              <Button
                size="small"
                type="text"
                danger
                icon={<DeleteOutlined />}
                aria-label={`删除 v${version.version}`}
              />
            </Popconfirm>
          )}
        </Flex>
      )}
    </Flex>
  )
}
