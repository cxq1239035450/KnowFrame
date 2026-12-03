/**
 * @file 知识库页
 * @description 组合语义检索面板与知识条目列表。
 */
import { Card, Flex, Typography } from 'antd'
import { KnowledgeEntryTable } from '@/features/knowledge/components/KnowledgeEntryTable'
import { KnowledgeSearchPanel } from '@/features/knowledge/components/KnowledgeSearchPanel'

export function KnowledgePage(): React.JSX.Element {
  return (
    <Flex vertical gap={16}>
      <Typography.Title level={3} style={{ margin: 0 }}>
        知识库
      </Typography.Title>
      <Card title="语义检索" size="small">
        <KnowledgeSearchPanel />
      </Card>
      <Card title="知识条目" size="small">
        <KnowledgeEntryTable />
      </Card>
    </Flex>
  )
}
