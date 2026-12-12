/**
 * @file 爆款内容筛选栏
 * @description 平台、版位、标签、时间与排序常驻，折叠次要条件时保留有效选项数量。标签回车提交，重置时同步清除未提交的输入。
 */
import { DownOutlined, UpOutlined } from '@ant-design/icons'
import type {
  OutputLanguage,
  PublishMarket,
  SocialPlacement,
  SocialPlatform,
  SocialVideoSort,
} from '@knowframe/shared'
import { Button, Flex, Input, Segmented, Select } from 'antd'
import { useState } from 'react'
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
  createVideoFilters,
  VIDEO_TIME_RANGE_OPTIONS,
  type VideoFilters,
  type VideoTimeRange,
} from '../social-video'
import { IntelTopicSelect } from './IntelTopicSelect'

interface SocialVideoFiltersProps {
  value: VideoFilters
  onChange: (filters: VideoFilters) => void
  extra?: React.ReactNode
}

export function SocialVideoFilters({
  value,
  onChange,
  extra,
}: SocialVideoFiltersProps): React.JSX.Element {
  const [expanded, setExpanded] = useState(false)
  const [tagDraft, setTagDraft] = useState(value.tag ?? '')
  const more = [value.topicId, value.market, value.language].filter(Boolean).length
  return (
    <Flex vertical gap={12}>
      <Flex gap={8} align="center" wrap>
        <Select<SocialPlatform>
          allowClear
          aria-label="平台"
          placeholder="全部平台"
          style={{ width: 130 }}
          options={PLATFORM_OPTIONS}
          value={value.platform}
          onChange={platform => onChange(applyPlatformFilter(value, platform))}
        />
        <Select<SocialPlacement>
          allowClear
          aria-label="版位"
          placeholder="全部版位"
          style={{ width: 170 }}
          options={getPlacementOptions(value.platform)}
          value={value.placement}
          onChange={placement => onChange({ ...value, placement })}
        />
        <Input.Search
          allowClear
          aria-label="标签或 Hashtag"
          placeholder="标签或 Hashtag"
          style={{ width: 192 }}
          value={tagDraft}
          onChange={event => setTagDraft(event.target.value)}
          onSearch={tag => onChange({ ...value, tag })}
        />
        <Segmented<VideoTimeRange>
          aria-label="时间范围"
          options={VIDEO_TIME_RANGE_OPTIONS}
          value={value.range}
          onChange={range => onChange({ ...value, range, since: computeSince(range) })}
        />
        <Segmented<SocialVideoSort>
          aria-label="排序"
          options={VIDEO_SORT_OPTIONS}
          value={value.sort}
          onChange={sort => onChange({ ...value, sort })}
        />
        <Button
          type="text"
          aria-expanded={expanded}
          icon={expanded ? <UpOutlined /> : <DownOutlined />}
          onClick={() => setExpanded(open => !open)}
        >
          {expanded ? '收起筛选' : '更多筛选'}
          {more ? ' (' + more + ')' : ''}
        </Button>
        <Button
          type="link"
          onClick={() => {
            setTagDraft('')
            onChange(createVideoFilters())
          }}
        >
          重置
        </Button>
        {extra}
      </Flex>
      {expanded && (
        <Flex gap={8} align="center" wrap>
          <IntelTopicSelect
            allowClear
            aria-label="行业采集配置"
            placeholder="全部行业配置"
            style={{ width: 180 }}
            value={value.topicId}
            onChange={topicId => onChange({ ...value, topicId })}
          />
          <Select<PublishMarket>
            allowClear
            showSearch={{ optionFilterProp: 'label' }}
            aria-label="目标市场"
            placeholder="全部市场"
            style={{ width: 130 }}
            options={MARKET_OPTIONS}
            value={value.market}
            onChange={market => onChange({ ...value, market })}
          />
          <Select<OutputLanguage>
            allowClear
            aria-label="内容语言"
            placeholder="全部语言"
            style={{ width: 150 }}
            options={LANGUAGE_OPTIONS}
            value={value.language}
            onChange={language => onChange({ ...value, language })}
          />
        </Flex>
      )}
    </Flex>
  )
}
