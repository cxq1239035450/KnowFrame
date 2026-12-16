/**
 * @file 角色图片卡片
 * @description 角色抽屉中的一张已有图片：预览（可放大）、用途选择、来源与版本标签、是否为已确认的设定图，底部操作为前移、后移、确认或取消设定图、从角色中删除。只负责展示，操作交给调用方。
 */
import {
  ArrowLeftOutlined,
  ArrowRightOutlined,
  CheckCircleOutlined,
  DeleteOutlined,
} from '@ant-design/icons'
import type { CharacterImage, CharacterImageRole } from '@knowframe/shared'
import { Button, Card, Flex, Image, Popconfirm, Select, Tag, Tooltip } from 'antd'
import { CHARACTER_IMAGE_ORIGIN_LABELS, CHARACTER_IMAGE_ROLE_OPTIONS } from '@/lib/characters'

interface CharacterImageCardProps {
  image: CharacterImage
  alt: string
  confirmed: boolean
  first: boolean
  last: boolean
  disabled: boolean
  onMove: (offset: -1 | 1) => void
  onRoleChange: (role: CharacterImageRole) => void
  onToggleConfirm: () => void
  onRemove: () => void
}

export function CharacterImageCard({
  image,
  alt,
  confirmed,
  first,
  last,
  disabled,
  onMove,
  onRoleChange,
  onToggleConfirm,
  onRemove,
}: CharacterImageCardProps): React.JSX.Element {
  const confirmLabel = confirmed ? '取消确认设定图' : '确认为设定图'
  return (
    <Card
      size="small"
      actions={[
        <Tooltip key="left" title="前移">
          <Button
            htmlType="button"
            type="text"
            size="small"
            aria-label={`前移 ${alt}`}
            icon={<ArrowLeftOutlined />}
            disabled={disabled || first}
            onClick={() => onMove(-1)}
          />
        </Tooltip>,
        <Tooltip key="right" title="后移">
          <Button
            htmlType="button"
            type="text"
            size="small"
            aria-label={`后移 ${alt}`}
            icon={<ArrowRightOutlined />}
            disabled={disabled || last}
            onClick={() => onMove(1)}
          />
        </Tooltip>,
        <Tooltip key="confirm" title={confirmLabel}>
          <Button
            htmlType="button"
            type={confirmed ? 'link' : 'text'}
            size="small"
            aria-label={`${confirmLabel} ${alt}`}
            icon={<CheckCircleOutlined />}
            disabled={disabled}
            onClick={onToggleConfirm}
          />
        </Tooltip>,
        <Popconfirm
          key="remove"
          title="从角色中删除这张图？"
          description="图片仍保留在素材库中。"
          okText="删除"
          cancelText="取消"
          disabled={disabled}
          onConfirm={onRemove}
        >
          <Button
            htmlType="button"
            type="text"
            size="small"
            danger
            aria-label={`删除 ${alt}`}
            icon={<DeleteOutlined />}
            disabled={disabled}
          />
        </Popconfirm>,
      ]}
      cover={
        <Flex
          align="center"
          justify="center"
          style={{ aspectRatio: '1 / 1', background: 'var(--ant-color-fill-quaternary)' }}
        >
          {image.mediaUrl && (
            <Image
              src={image.mediaUrl}
              alt={alt}
              style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }}
            />
          )}
        </Flex>
      }
    >
      <Flex vertical gap={6}>
        <Select
          size="small"
          aria-label={`${alt} 图片用途`}
          value={image.role}
          options={CHARACTER_IMAGE_ROLE_OPTIONS}
          disabled={disabled}
          onChange={onRoleChange}
        />
        <Flex gap={4} wrap>
          <Tag bordered={false}>{CHARACTER_IMAGE_ORIGIN_LABELS[image.origin]}</Tag>
          {image.round !== null && <Tag bordered={false}>第 {image.round} 版</Tag>}
          {confirmed && <Tag color="success">已确认设定图</Tag>}
        </Flex>
      </Flex>
    </Card>
  )
}
