/**
 * @file 单条优先提示
 * @description 同一区域只展示一条提示：从候选中选出优先级最高的一条（请求错误 > 任务失败 > 中断 > 进度 > 一般提醒）渲染为 Alert，补充说明收进问号提示。
 */
import { Alert, Flex } from 'antd'
import { type Notice, type NoticeCandidate, noticeAlertType, pickNotice } from '@/lib/notice'
import { HelpTip } from './HelpTip'

export interface NoticeItem extends Notice {
  title: React.ReactNode
  /** 补充说明，放在标题后的问号提示中 */
  help?: React.ReactNode
  action?: React.ReactNode
}

export function NoticeAlert({
  items,
}: {
  items: readonly NoticeCandidate<NoticeItem>[]
}): React.JSX.Element | null {
  const notice = pickNotice(items)
  if (!notice) return null
  return (
    <Alert
      showIcon
      type={noticeAlertType(notice.kind)}
      action={notice.action}
      title={
        notice.help ? (
          <Flex gap={6} align="center" wrap>
            <span>{notice.title}</span>
            <HelpTip title={notice.help} />
          </Flex>
        ) : (
          notice.title
        )
      }
    />
  )
}
