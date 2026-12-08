/**
 * @file 爆款内容筛选栏
 * @description 按版位、平台（切换平台时清除不属于该平台的版位）、行业采集配置、标签（内容标签或原帖 Hashtag，回车生效）、目标市场、内容语言、时间范围筛选爆款内容，并选择按最新或播放量排序；切换时间范围时换算 since。
 */
import type {
  OutputLanguage,
  PublishMarket,
  SocialPlacement,
  SocialPlatform,
  SocialVideoSort,
} from '@knowframe/shared'
import { Flex, Input, Segmented, Select } from 'antd'
import {
  getPlacementOptions,
  LANGUAGE_OPTIONS,
  MARKET_OPTIONS,
  PLATFORM_OPTIONS,
  VIDEO_SORT_OPTIONS,
} from '../social-labels'
import {
  applyPlatformFilter,
  computeSince,
  VIDEO_TIME_RANGE_OPTIONS,
  type VideoFilters,
  type VideoTimeRange,
} from '../social-video'
import { IntelTopicSelect } from './IntelTopicSelect'

interface SocialVideoFiltersProps {
  value: VideoFilters
  onChange: (filters: VideoFilters) => void
}

export function SocialVideoFilters({
  value,
  onChange,
}: SocialVideoFiltersProps): React.JSX.Element {
  return (
    <Flex gap={12} align="center" wrap>
      <Select<SocialPlatform>
        allowClear
        placeholder="全部平台"
        style={{ width: 130 }}
        options={PLATFORM_OPTIONS}
        value={value.platform}
        onChange={platform => onChange(applyPlatformFilter(value, platform))}
      />
      <Select<SocialPlacement>
        allowClear
        placeholder="全部版位"
        style={{ width: 170 }}
        options={getPlacementOptions(value.platform)}
        value={value.placement}
        onChange={placement => onChange({ ...value, placement })}
      />
      <IntelTopicSelect
        allowClear
        placeholder="全部行业配置"
        style={{ width: 180 }}
        value={value.topicId}
        onChange={topicId => onChange({ ...value, topicId })}
      />
      <Input.Search
        allowClear
        placeholder="标签或 Hashtag，回车筛选"
        style={{ width: 220 }}
        defaultValue={value.tag}
        onSearch={tag => onChange({ ...value, tag })}
      />
      <Select<PublishMarket>
        allowClear
        showSearch={{ optionFilterProp: 'label' }}
        placeholder="全部市场"
        style={{ width: 130 }}
        options={MARKET_OPTIONS}
        value={value.market}
        onChange={market => onChange({ ...value, market })}
      />
      <Select<OutputLanguage>
        allowClear
        placeholder="全部语言"
        style={{ width: 150 }}
        options={LANGUAGE_OPTIONS}
        value={value.language}
        onChange={language => onChange({ ...value, language })}
      />
      <Segmented<VideoTimeRange>
        options={VIDEO_TIME_RANGE_OPTIONS}
        value={value.range}
        onChange={range => onChange({ ...value, range, since: computeSince(range) })}
      />
      <Segmented<SocialVideoSort>
        options={VIDEO_SORT_OPTIONS}
        value={value.sort}
        onChange={sort => onChange({ ...value, sort })}
      />
    </Flex>
  )
}
