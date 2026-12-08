/**
 * @file 版本历史抽屉
 * @description 展示知识条目的全部历史版本：版本号、来源、元数据与正文；版本只追加不覆盖。
 */
import type { KnowledgeEntry } from '@knowframe/shared'
import { Alert, Card, Drawer, Empty, Flex, Spin, Tag, Typography } from 'antd'
import { formatDateTime } from '@/lib/format'
import { getErrorMessage } from '@/lib/request'
import { useKnowledgeVersions } from '../api/knowledge.api'

interface KnowledgeVersionDrawerProps {
  entry: KnowledgeEntry | undefined
  onClose: () => void
}

export function KnowledgeVersionDrawer({
  entry,
  onClose,
}: KnowledgeVersionDrawerProps): React.JSX.Element {
  const { data, isLoading, error } = useKnowledgeVersions(entry?.id)

  return (
    <Drawer
      title={entry ? `版本历史：${entry.title}` : '版本历史'}
      size="large"
      open={Boolean(entry)}
      onClose={onClose}
    >
      {isLoading && <Spin />}
      {error && <Alert type="error" showIcon message={getErrorMessage(error)} />}
      {data && data.length === 0 && <Empty />}
      <Flex vertical gap={12}>
        {data?.map(version => (
          <Card
            key={version.version}
            size="small"
            title={
              <Flex gap={8} align="center">
                <span>v{version.version}</span>
                {version.version === entry?.currentVersion && <Tag color="success">当前</Tag>}
              </Flex>
            }
            extra={formatDateTime(version.createdAt)}
          >
            {version.sourceUrl && (
              <Typography.Paragraph>
                来源：
                <Typography.Link href={version.sourceUrl} target="_blank" rel="noreferrer">
                  {version.sourceUrl}
                </Typography.Link>
              </Typography.Paragraph>
            )}
            <Typography.Paragraph
              className="pre-wrap"
              ellipsis={{ rows: 6, expandable: true, symbol: '展开' }}
            >
              {version.content}
            </Typography.Paragraph>
            {version.metadata && (
              <Typography.Paragraph
                type="secondary"
                className="pre-wrap"
                ellipsis={{ rows: 2, expandable: true, symbol: '元数据' }}
              >
                {JSON.stringify(version.metadata, null, 2)}
              </Typography.Paragraph>
            )}
          </Card>
        ))}
      </Flex>
    </Drawer>
  )
}
