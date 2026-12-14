/**
 * @file 素材格子
 * @description 素材库页面与素材选择弹窗共用的素材展示：方形预览图（可放大）、名称、真实性与标签，底部放调用方给的操作。只负责展示。
 */
import type { Asset } from '@knowframe/shared'
import { Card, Flex, Image, Tag, Typography } from 'antd'
import { ASSET_AUTHENTICITY_LABELS } from '@/lib/asset-library'

export function AssetAuthenticityTag({
  authenticity,
}: Pick<Asset, 'authenticity'>): React.JSX.Element {
  const { label, color } = ASSET_AUTHENTICITY_LABELS[authenticity]
  return <Tag color={color}>{label}</Tag>
}

interface AssetTileProps {
  asset: Asset
  /** 选择弹窗中当前选中的素材高亮 */
  selected?: boolean
  onClick?: () => void
  actions?: React.ReactNode[]
  /** 名称下方的补充说明 */
  meta?: React.ReactNode
}

export function AssetTile({
  asset,
  selected,
  onClick,
  actions,
  meta,
}: AssetTileProps): React.JSX.Element {
  return (
    <Card
      size="small"
      hoverable={Boolean(onClick)}
      onClick={onClick}
      actions={actions}
      style={selected ? { borderColor: 'var(--ant-color-primary)' } : undefined}
      cover={
        <Flex
          align="center"
          justify="center"
          style={{ aspectRatio: '1 / 1', background: 'var(--ant-color-fill-quaternary)' }}
        >
          <Image
            src={asset.mediaUrl}
            alt={asset.name}
            preview={!onClick}
            style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }}
          />
        </Flex>
      }
    >
      <Flex vertical gap={4}>
        <Typography.Text strong ellipsis={{ tooltip: asset.name }}>
          {asset.name}
        </Typography.Text>
        <Flex gap={4} wrap>
          <AssetAuthenticityTag authenticity={asset.authenticity} />
          {asset.tags.map(tag => (
            <Tag key={tag} bordered={false}>
              {tag}
            </Tag>
          ))}
        </Flex>
        {meta}
      </Flex>
    </Card>
  )
}
