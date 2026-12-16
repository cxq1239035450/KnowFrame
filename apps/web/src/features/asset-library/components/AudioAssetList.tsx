/**
 * @file 背景音乐列表
 * @description 素材库页面“背景音乐”分类的列表展示：每行可试听（按需加载），显示名称、标签、时长、大小、取用次数与授权说明，行尾放调用方给的操作。只负责展示。
 */
import type { Asset } from '@knowframe/shared'
import { Card, Flex, List, Tag, Typography } from 'antd'
import { assetMeta } from '../asset-library'

interface AudioAssetListProps {
  items: Asset[]
  actionsOf: (asset: Asset) => React.ReactNode[]
}

export function AudioAssetList({ items, actionsOf }: AudioAssetListProps): React.JSX.Element {
  return (
    <Card size="small" styles={{ body: { padding: '0 16px' } }}>
      <List
        itemLayout="vertical"
        dataSource={items}
        rowKey="id"
        renderItem={asset => (
          <List.Item actions={actionsOf(asset)}>
            <Flex gap={16} align="center" wrap>
              <Flex vertical gap={4} style={{ flex: '1 1 260px', minWidth: 0 }}>
                <Typography.Text strong ellipsis={{ tooltip: asset.name }}>
                  {asset.name}
                </Typography.Text>
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  {assetMeta(asset)}
                </Typography.Text>
                {asset.tags.length > 0 && (
                  <Flex gap={4} wrap>
                    {asset.tags.map(tag => (
                      <Tag key={tag} bordered={false}>
                        {tag}
                      </Tag>
                    ))}
                  </Flex>
                )}
              </Flex>
              <audio
                controls
                preload="none"
                src={asset.mediaUrl}
                aria-label={`试听 ${asset.name}`}
                style={{ flex: '1 1 280px', maxWidth: 420 }}
              />
            </Flex>
            <Typography.Paragraph
              type="secondary"
              ellipsis={{ rows: 2, tooltip: asset.licenseNote }}
              style={{ fontSize: 12, margin: '8px 0 0' }}
            >
              授权说明：{asset.licenseNote || '未填写'}
            </Typography.Paragraph>
          </List.Item>
        )}
      />
    </Card>
  )
}
