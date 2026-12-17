/**
 * @file 脚本要点卡片
 * @description 对话创建时右侧的“脚本要点”：按内容、规格、风格、外贸（仅外贸产品）、角色与视频生成方式分组展示要点字段，列出创建前缺少的内容并高亮对应字段。卡片修改由调用方记为手动并保存；回答进行中不可编辑。
 */
import {
  findMissingVideoBriefItems,
  type VideoBriefFieldKey,
  type VideoBriefState,
} from '@knowframe/shared'
import { Alert, Card, Flex, Tag, Typography } from 'antd'
import { type BriefLookups, missingBriefFields, visibleBriefGroups } from '../video-brief-view'
import { BriefFieldRow } from './BriefFieldRow'

interface Props {
  brief: VideoBriefState
  lookups: BriefLookups
  disabled: boolean
  onChange: (key: VideoBriefFieldKey, value: unknown) => void
}

export function BriefSummaryCard({ brief, lookups, disabled, onChange }: Props): React.JSX.Element {
  const missingItems = findMissingVideoBriefItems(brief)
  const missingKeys = missingBriefFields(brief)
  return (
    <Card
      size="small"
      title="脚本要点"
      extra={
        missingItems.length ? (
          <Tag color="warning" style={{ marginInlineEnd: 0 }}>
            缺少 {missingItems.length} 项
          </Tag>
        ) : (
          <Tag color="success" style={{ marginInlineEnd: 0 }}>
            要点齐全
          </Tag>
        )
      }
    >
      <Flex vertical gap={12}>
        {missingItems.length > 0 && (
          <Alert
            type="warning"
            showIcon
            title="创建前还需要"
            description={
              <ul className="brief-missing-list">
                {missingItems.map(item => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            }
          />
        )}
        {disabled && (
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            助手正在整理要点，回答结束后可以修改。
          </Typography.Text>
        )}
        {visibleBriefGroups(brief.fields).map(group => (
          <section key={group.key} aria-label={group.title}>
            <Typography.Text strong className="brief-group-title">
              {group.title}
            </Typography.Text>
            <Flex vertical gap={2}>
              {group.fields.map(key => (
                <BriefFieldRow
                  key={key}
                  fieldKey={key}
                  brief={brief}
                  lookups={lookups}
                  missing={missingKeys.has(key)}
                  disabled={disabled}
                  onChange={onChange}
                />
              ))}
            </Flex>
          </section>
        ))}
      </Flex>
    </Card>
  )
}
