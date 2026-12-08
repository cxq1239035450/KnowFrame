/**
 * @file 情报中心标签组件
 * @description 平台版位、目标市场与内容语言、采集批次类型与触发方式、画像置信度、画像状态与内容数据依据（悬停显示说明）的标签，以及字符串列表的标签组（空列表显示“—”）；画像推断中显示旋转图标。
 */
import { SyncOutlined } from '@ant-design/icons'
import type {
  AudiencePersonaStatus,
  IntelCollectionKind,
  IntelTrigger,
  OutputLanguage,
  PersonaConfidence,
  PublishMarket,
  SocialPlacement,
  SocialVideoSource,
} from '@knowframe/shared'
import { Flex, Tag, Tooltip, Typography } from 'antd'
import type { TagMeta } from '../intel-collection'
import {
  COLLECTION_KIND_META,
  CONFIDENCE_META,
  formatLanguage,
  formatMarket,
  getPlacementMeta,
  PERSONA_STATUS_META,
  TRIGGER_META,
  VIDEO_SOURCE_META,
} from '../social-labels'

function MetaTag({ meta, icon }: { meta: TagMeta; icon?: React.ReactNode }): React.JSX.Element {
  return (
    <Tag color={meta.color} icon={icon}>
      {meta.label}
    </Tag>
  )
}

export function PlacementTag({ placement }: { placement: SocialPlacement }): React.JSX.Element {
  return <MetaTag meta={getPlacementMeta(placement)} />
}

export function PlacementTags({
  placements,
}: {
  placements: readonly SocialPlacement[]
}): React.JSX.Element {
  if (placements.length === 0) return <Typography.Text type="secondary">—</Typography.Text>
  return (
    <Flex gap={4} wrap>
      {placements.map(placement => (
        <PlacementTag key={placement} placement={placement} />
      ))}
    </Flex>
  )
}

export function MarketLanguageTags({
  market,
  language,
}: {
  market: PublishMarket
  language: OutputLanguage | null
}): React.JSX.Element {
  return (
    <Flex gap={4} wrap>
      <Tag>{formatMarket(market)}</Tag>
      <Tag>语言：{formatLanguage(language)}</Tag>
    </Flex>
  )
}

export function ValueTags({
  values,
  color,
}: {
  values: readonly string[]
  color?: string
}): React.JSX.Element {
  if (values.length === 0) return <Typography.Text type="secondary">—</Typography.Text>
  return (
    <Flex gap={4} wrap>
      {values.map(value => (
        <Tag key={value} color={color}>
          {value}
        </Tag>
      ))}
    </Flex>
  )
}

export function VideoSourceTag({ source }: { source: SocialVideoSource }): React.JSX.Element {
  const meta = VIDEO_SOURCE_META[source]
  return (
    <Tooltip title={meta.hint}>
      <span>
        <MetaTag meta={meta} />
      </span>
    </Tooltip>
  )
}

export function KindTag({ kind }: { kind: IntelCollectionKind }): React.JSX.Element {
  return <MetaTag meta={COLLECTION_KIND_META[kind]} />
}

export function TriggerTag({ trigger }: { trigger: IntelTrigger }): React.JSX.Element {
  return <MetaTag meta={TRIGGER_META[trigger]} />
}

export function ConfidenceTag({
  confidence,
}: {
  confidence: PersonaConfidence
}): React.JSX.Element {
  return <MetaTag meta={CONFIDENCE_META[confidence]} />
}

export function PersonaStatusTag({ status }: { status: AudiencePersonaStatus }): React.JSX.Element {
  return (
    <MetaTag
      meta={PERSONA_STATUS_META[status]}
      icon={status === 'generating' ? <SyncOutlined spin /> : undefined}
    />
  )
}
