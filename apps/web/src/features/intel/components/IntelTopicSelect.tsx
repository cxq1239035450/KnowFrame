/**
 * @file 行业采集配置选择器
 * @description 从行业采集配置中单选，选项标注停用状态；enabledOnly 时只列出启用中的配置（用于发起采集）。onTopicChange 回传选中的完整配置，供表单预填检索参数。读取失败时在下拉中提示。
 */
import type { IntelTopic } from '@knowframe/shared'
import { Select, type SelectProps } from 'antd'
import { useIntelTopicCatalog } from '../api/intel-social.api'

type IntelTopicSelectProps = Omit<
  SelectProps<string>,
  'options' | 'loading' | 'notFoundContent' | 'mode'
> & {
  enabledOnly?: boolean
  onTopicChange?: (topic: IntelTopic | undefined) => void
}

export function IntelTopicSelect({
  enabledOnly = false,
  onTopicChange,
  onChange,
  ...props
}: IntelTopicSelectProps): React.JSX.Element {
  const { data, isLoading, error } = useIntelTopicCatalog(enabledOnly)
  const topics = data?.items ?? []
  const options = topics.map(topic => ({
    value: topic.id,
    label: topic.enabled ? topic.name : `${topic.name}（已停用）`,
  }))

  return (
    <Select<string>
      showSearch={{ optionFilterProp: 'label' }}
      {...props}
      options={options}
      loading={isLoading}
      notFoundContent={
        error ? '读取行业采集配置失败' : '还没有行业采集配置，请先在“行业采集配置”中添加'
      }
      onChange={(value, option) => {
        onChange?.(value, option)
        onTopicChange?.(topics.find(topic => topic.id === value))
      }}
    />
  )
}
