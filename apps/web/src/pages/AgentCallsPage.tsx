/**
 * @file Agent 调用记录页
 * @description 汇总当前企业自记录功能启用后的调用，区分执行状态与业务反馈。
 */
import { PageHeader } from '@/components/PageHeader'
import { AgentCallList } from '@/features/agent-calls/components/AgentCallList'

export function AgentCallsPage(): React.JSX.Element {
  return (
    <>
      <PageHeader
        title="Agent 调用记录"
        description="仅展示当前企业启用记录后的新调用。列表显示最后一次尝试，打开详情可查看重试、引用和业务反馈。"
      />
      <AgentCallList />
    </>
  )
}
