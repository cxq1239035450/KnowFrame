/**
 * @file 数据概览抽屉
 * @description 首页右侧栏“数据概览”按钮打开的抽屉：近 7 天各模块产出趋势与 Bot 双审监督图表；在图表里让 Agent 诊断时先关闭抽屉，回到对话查看回答。
 */
import type { Dashboard } from '@knowframe/shared'
import { Drawer, Flex } from 'antd'
import { AuditOverviewChart } from './AuditOverviewChart'
import { PipelineOverviewChart } from './PipelineOverviewChart'

interface HomeChartsDrawerProps {
  open: boolean
  dashboard: Dashboard
  onClose: () => void
  onAskDiagnose: (prompt: string) => void
}

export function HomeChartsDrawer({
  open,
  dashboard,
  onClose,
  onAskDiagnose,
}: HomeChartsDrawerProps): React.JSX.Element {
  return (
    <Drawer title="数据概览" size={760} open={open} onClose={onClose} destroyOnHidden>
      <Flex vertical gap={16}>
        <PipelineOverviewChart trends={dashboard.trends} />
        <AuditOverviewChart
          scorecardAudit={dashboard.scorecardAudit}
          candidateAudit={dashboard.candidateAudit}
          onAskDiagnose={prompt => {
            onClose()
            onAskDiagnose(prompt)
          }}
        />
      </Flex>
    </Drawer>
  )
}
