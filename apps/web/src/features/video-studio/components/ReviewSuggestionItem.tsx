/**
 * @file 单条审核建议
 * @description 审核建议分组中的一行：勾选框带出建议标题与正文，素材建议涉及实拍时标注“需实拍”；传入处理状态时显示状态标签，并可手动标为已处理、忽略或改回待处理。状态只回传给调用方，不发请求。
 */
import { Button, Checkbox, Flex, Tag, Typography } from 'antd'
import { SUGGESTION_STATUS_META, SuggestionStatus } from '../review-suggestion-status'
import type { ScriptSuggestion } from '../script-review'

interface Props {
  index: number
  suggestion: ScriptSuggestion
  live: boolean
  status?: SuggestionStatus
  onStatus?: (status: SuggestionStatus) => void
}

export function ReviewSuggestionItem({
  index,
  suggestion,
  live,
  status,
  onStatus,
}: Props): React.JSX.Element {
  const settled = status !== undefined && status !== SuggestionStatus.PENDING
  return (
    <Flex gap={8} align="flex-start" justify="space-between" wrap>
      <Checkbox value={index} style={{ alignItems: 'flex-start', flex: '1 1 320px', minWidth: 0 }}>
        <Typography.Text strong type={settled ? 'secondary' : undefined}>
          {suggestion.label}
        </Typography.Text>
        {live && <Tag style={{ marginInlineStart: 6 }}>需实拍</Tag>}
        <Typography.Text
          type={settled ? 'secondary' : undefined}
          style={{ display: 'block', whiteSpace: 'pre-wrap' }}
        >
          {suggestion.detail}
        </Typography.Text>
      </Checkbox>
      {status && onStatus && (
        <Flex gap={2} align="center" style={{ flexShrink: 0 }}>
          <Tag color={SUGGESTION_STATUS_META[status].color}>
            {SUGGESTION_STATUS_META[status].label}
          </Tag>
          {settled ? (
            <Button type="link" size="small" onClick={() => onStatus(SuggestionStatus.PENDING)}>
              改回待处理
            </Button>
          ) : (
            <>
              <Button type="link" size="small" onClick={() => onStatus(SuggestionStatus.DONE)}>
                标为已处理
              </Button>
              <Button type="link" size="small" onClick={() => onStatus(SuggestionStatus.IGNORED)}>
                忽略
              </Button>
            </>
          )}
        </Flex>
      )}
    </Flex>
  )
}
