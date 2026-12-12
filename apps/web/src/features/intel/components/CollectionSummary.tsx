/**
 * @file 采集批次参数与统计
 * @description 按批次类型展示采集参数：关联的行业采集配置、关键词，热点资讯为来源类型，爆款内容为 Hashtag、版位与检索策略；以及目标市场与内容语言、采集方式、触发方式、资料或内容数（新增数）、入库候选数（爆款内容为提交审批的画像与总结数）、生成的画像数与时间。
 */
import { type IntelCollection, SOCIAL_SEARCH_STRATEGY_META } from '@knowframe/shared'
import { Descriptions, Tag } from 'antd'
import { formatDateTime } from '@/lib/format'
import { formatCollector } from '../intel-collection'
import { INTEL_SOURCE_META } from '../intel-source'
import { KindTag, MarketLanguageTags, PlacementTags, TriggerTag, ValueTags } from './SocialTags'

export function CollectionSummary({
  collection,
}: {
  collection: IntelCollection
}): React.JSX.Element {
  const social = collection.kind === 'social'

  return (
    <Descriptions size="small" column={2}>
      <Descriptions.Item label="类型">
        <KindTag kind={collection.kind} />
      </Descriptions.Item>
      <Descriptions.Item label="触发">
        <TriggerTag trigger={collection.trigger} />
      </Descriptions.Item>
      <Descriptions.Item label="行业配置">{collection.topicName ?? '未关联'}</Descriptions.Item>
      <Descriptions.Item label="市场 / 语言">
        <MarketLanguageTags market={collection.market} language={collection.language} />
      </Descriptions.Item>
      <Descriptions.Item label="关键词" span={2}>
        <ValueTags values={collection.keywords} />
      </Descriptions.Item>
      {social ? (
        <>
          <Descriptions.Item label="Hashtag" span={2}>
            <ValueTags values={collection.hashtags} color="blue" />
          </Descriptions.Item>
          <Descriptions.Item label="版位" span={2}>
            <PlacementTags placements={collection.placements} />
          </Descriptions.Item>
          <Descriptions.Item label="检索策略" span={2}>
            {collection.searchStrategies.length > 0 ? (
              <ValueTags
                values={collection.searchStrategies.map(
                  strategy => SOCIAL_SEARCH_STRATEGY_META[strategy].label,
                )}
              />
            ) : (
              '未启用'
            )}
          </Descriptions.Item>
        </>
      ) : (
        <Descriptions.Item label="来源类型" span={2}>
          {collection.sourceTypes.map(type => (
            <Tag key={type} color={INTEL_SOURCE_META[type].color}>
              {INTEL_SOURCE_META[type].label}
            </Tag>
          ))}
        </Descriptions.Item>
      )}
      <Descriptions.Item label="采集方式">{formatCollector(collection)}</Descriptions.Item>
      <Descriptions.Item label={social ? '内容数' : '资料数'}>
        {collection.itemCount}（新增 {collection.newItemCount}）
      </Descriptions.Item>
      {social && <Descriptions.Item label="生成画像">{collection.personaCount}</Descriptions.Item>}
      <Descriptions.Item label={social ? '提交审批的画像与总结' : '入库候选'}>
        {collection.candidateCount}
      </Descriptions.Item>
      <Descriptions.Item label="创建时间">{formatDateTime(collection.createdAt)}</Descriptions.Item>
      <Descriptions.Item label="更新时间">{formatDateTime(collection.updatedAt)}</Descriptions.Item>
    </Descriptions>
  )
}
