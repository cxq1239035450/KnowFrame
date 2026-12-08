/**
 * @file 用户画像历史版本抽屉
 * @description 列出某个画像分组（行业采集配置 × 版位 × 市场 × 语言）的全部版本（新版本在前），每个版本可展开查看画像内容；服务端无法按“通用 / 不限语言”精确筛选，读取后在前端过滤出同一分组；有版本推断中时由 hook 轮询。
 */
import { Alert, Collapse, Drawer, Empty, Flex, Spin, Typography } from 'antd'
import { formatDateTime } from '@/lib/format'
import { getErrorMessage } from '@/lib/request'
import { useAudiencePersonas } from '../api/intel-social.api'
import {
  matchesPersonaGroup,
  PERSONA_HISTORY_LIMIT,
  type PersonaGroup,
  personaGroupKey,
  toPersonaHistoryQuery,
} from '../audience-persona'
import { formatTopicName } from '../social-labels'
import { PersonaContent } from './PersonaContent'
import { MarketLanguageTags, PersonaStatusTag, PlacementTag } from './SocialTags'

function VersionList({ group }: { group: PersonaGroup }): React.JSX.Element {
  const { data, isLoading, error } = useAudiencePersonas(toPersonaHistoryQuery(group))
  const versions = data?.items.filter(persona => matchesPersonaGroup(persona, group)) ?? []

  if (isLoading) return <Spin />
  return (
    <Flex vertical gap={12}>
      <Flex gap={6} align="center" wrap>
        <Typography.Text strong>{formatTopicName(versions[0]?.topicName ?? null)}</Typography.Text>
        <PlacementTag placement={group.placement} />
        <MarketLanguageTags market={group.market} language={group.language} />
      </Flex>
      {error && (
        <Alert type="error" showIcon title={`读取历史版本失败：${getErrorMessage(error)}`} />
      )}
      {data && versions.length === 0 && <Empty description="没有画像版本" />}
      {versions.length > 0 && (
        <Collapse
          defaultActiveKey={versions[0]?.id}
          items={versions.map(persona => ({
            key: persona.id,
            label: (
              <Flex gap={8} align="center" wrap>
                <Typography.Text strong>v{persona.version}</Typography.Text>
                <PersonaStatusTag status={persona.status} />
                <Typography.Text type="secondary">
                  {formatDateTime(persona.createdAt)}
                </Typography.Text>
              </Flex>
            ),
            children: <PersonaContent persona={persona} />,
          }))}
        />
      )}
      {data && data.total > PERSONA_HISTORY_LIMIT && (
        <Typography.Text type="secondary">
          只显示最近 {PERSONA_HISTORY_LIMIT} 个版本中属于该分组的版本
        </Typography.Text>
      )}
    </Flex>
  )
}

interface PersonaHistoryDrawerProps {
  group: PersonaGroup | undefined
  onClose: () => void
}

export function PersonaHistoryDrawer({
  group,
  onClose,
}: PersonaHistoryDrawerProps): React.JSX.Element {
  return (
    <Drawer
      open={Boolean(group)}
      onClose={onClose}
      size={720}
      title="用户画像历史版本"
      destroyOnHidden
    >
      {group && <VersionList key={personaGroupKey(group)} group={group} />}
    </Drawer>
  )
}
