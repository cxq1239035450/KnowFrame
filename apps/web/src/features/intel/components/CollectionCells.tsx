/**
 * @file 采集批次列表单元格
 * @description 采集批次列表中各列的展示：版位或来源类型、检索词与关联的行业采集配置（按钮形式，键盘可打开详情，悬停显示全部）、bot 结论（采集成功但没有内容时显示“未搜到内容”并悬停说明原因）、资料或内容数，以及入库候选数（大于 0 时链接到入库审批）；只负责展示。
 */
import type { IntelCollection } from '@knowframe/shared'
import { Button, Flex, Tag, Tooltip, Typography } from 'antd'
import { Link } from 'react-router'
import { ScorecardTag } from '@/components/ScorecardTag'
import { collectionApprovalsUrl } from '@/lib/flow-links'
import { getEmptyCollectionHint } from '../intel-collection'
import { INTEL_SOURCE_META } from '../intel-source'
import { PlacementTags } from './SocialTags'

const ONE_LINE: React.CSSProperties = {
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
}

export function ScopeTags({ collection }: { collection: IntelCollection }): React.JSX.Element {
  if (collection.kind === 'social') {
    return <PlacementTags placements={collection.placements} />
  }
  return (
    <Flex gap={4} wrap>
      {collection.sourceTypes.map(type => (
        <Tag key={type} color={INTEL_SOURCE_META[type].color}>
          {INTEL_SOURCE_META[type].label}
        </Tag>
      ))}
    </Flex>
  )
}

export function TermsCell({
  collection,
  onOpen,
}: {
  collection: IntelCollection
  onOpen: (id: string) => void
}): React.JSX.Element {
  const terms = [...collection.keywords, ...collection.hashtags].join('、') || '（无检索词）'
  return (
    <Flex vertical gap={2} style={{ minWidth: 0 }}>
      <Tooltip title={terms} placement="topLeft">
        <Button
          type="link"
          size="small"
          style={{ padding: 0, height: 'auto', maxWidth: '100%', justifyContent: 'flex-start' }}
          onClick={event => {
            event.stopPropagation()
            onOpen(collection.id)
          }}
        >
          <span style={ONE_LINE}>{terms}</span>
        </Button>
      </Tooltip>
      <Typography.Text type="secondary" style={ONE_LINE}>
        {collection.topicName ?? '未关联行业配置'}
      </Typography.Text>
    </Flex>
  )
}

export function ReviewCell({ collection }: { collection: IntelCollection }): React.JSX.Element {
  const empty = getEmptyCollectionHint(collection)
  if (!empty) return <ScorecardTag review={collection.review} />
  return (
    <Tooltip title={`${empty.reason}；${empty.advice}`}>
      <Tag>未搜到内容</Tag>
    </Tooltip>
  )
}

export function ItemCountCell({ collection }: { collection: IntelCollection }): React.JSX.Element {
  const empty = getEmptyCollectionHint(collection)
  const count = `${collection.itemCount}（${collection.newItemCount}）`
  if (!empty) return <>{count}</>
  return (
    <Tooltip title={empty.reason}>
      <Typography.Text type="secondary">{count}</Typography.Text>
    </Tooltip>
  )
}

export function CandidateCountCell({
  collection,
}: {
  collection: IntelCollection
}): React.JSX.Element {
  if (collection.candidateCount === 0) return <>0</>
  return (
    <Tooltip title="去入库审批处理待审批的候选">
      <Link to={collectionApprovalsUrl(collection)} onClick={event => event.stopPropagation()}>
        {collection.candidateCount}
      </Link>
    </Tooltip>
  )
}
