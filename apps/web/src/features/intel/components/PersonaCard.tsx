/**
 * @file 用户画像卡片
 * @description 展示某个行业采集配置（未关联时为“通用”）在某个版位、市场与语言下的最新画像：配置名称、版位、市场与语言、版本与状态、画像内容，以及按同一分组重新生成（推断中不可用，服务端 409 时提示原因）、查看历史版本和入库审批入口。
 */
import { AuditOutlined, HistoryOutlined, ReloadOutlined } from '@ant-design/icons'
import type { AudiencePersona } from '@knowframe/shared'
import { App, Button, Card, Flex, Typography } from 'antd'
import { Link } from 'react-router'
import { getErrorMessage } from '@/lib/request'
import { useGeneratePersona } from '../api/intel-social.api'
import {
  buildApprovalLink,
  isPersonaGenerating,
  type PersonaGroup,
  toPersonaGroup,
} from '../audience-persona'
import { formatTopicName } from '../social-labels'
import { PersonaContent } from './PersonaContent'
import { MarketLanguageTags, PersonaStatusTag, PlacementTag } from './SocialTags'

interface PersonaCardProps {
  persona: AudiencePersona
  onShowHistory: (group: PersonaGroup) => void
}

export function PersonaCard({ persona, onShowHistory }: PersonaCardProps): React.JSX.Element {
  const { message } = App.useApp()
  const generate = useGeneratePersona()
  const generating = isPersonaGenerating(persona)
  const group = toPersonaGroup(persona)

  const handleRegenerate = async (): Promise<void> => {
    try {
      await generate.mutateAsync(group)
      message.success('已开始重新生成画像')
    } catch (error) {
      message.error(`重新生成失败：${getErrorMessage(error)}`)
    }
  }

  const actions = [
    <Button
      key="regenerate"
      type="link"
      size="small"
      icon={<ReloadOutlined />}
      disabled={generating}
      loading={generate.isPending}
      onClick={() => void handleRegenerate()}
    >
      重新生成
    </Button>,
    <Button
      key="history"
      type="link"
      size="small"
      icon={<HistoryOutlined />}
      onClick={() => onShowHistory(group)}
    >
      历史版本
    </Button>,
  ]
  if (persona.candidateId) {
    actions.push(
      <Link key="approval" to={buildApprovalLink(persona.candidateId)}>
        <AuditOutlined /> 入库审批
      </Link>,
    )
  }

  return (
    <Card
      size="small"
      style={{ height: '100%' }}
      title={
        <Flex vertical gap={4} style={{ padding: '4px 0' }}>
          <Flex gap={6} align="center" wrap>
            <Typography.Text strong>{formatTopicName(persona.topicName)}</Typography.Text>
            <PlacementTag placement={persona.placement} />
            <Typography.Text type="secondary">v{persona.version}</Typography.Text>
          </Flex>
          <MarketLanguageTags market={persona.market} language={persona.language} />
        </Flex>
      }
      extra={<PersonaStatusTag status={persona.status} />}
      actions={actions}
    >
      <PersonaContent persona={persona} />
    </Card>
  )
}
