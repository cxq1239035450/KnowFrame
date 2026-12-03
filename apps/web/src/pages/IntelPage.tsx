/**
 * @file 情报中心页
 * @description 展示所有任务采集到的情报资料及其来源。
 */
import { Flex, Typography } from 'antd'
import { IntelTable } from '@/features/intel/components/IntelTable'

export function IntelPage(): React.JSX.Element {
  return (
    <Flex vertical gap={16}>
      <Typography.Title level={3} style={{ margin: 0 }}>
        情报中心
      </Typography.Title>
      <IntelTable />
    </Flex>
  )
}
