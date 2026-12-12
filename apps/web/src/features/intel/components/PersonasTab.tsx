/**
 * @file 用户画像标签页
 * @description 按行业采集配置、版位、目标市场与内容语言筛选，以卡片网格展示每个分组的最新画像；有画像推断中时由 hook 轮询。可按当前筛选条件打开“生成画像”弹窗手动生成。画像均为 Agent 推断，提交入库审批后才写入知识库。
 */
import { PlusOutlined, ReloadOutlined } from '@ant-design/icons'
import type { OutputLanguage, PublishMarket, SocialPlacement } from '@knowframe/shared'
import { Alert, Button, Col, Empty, Flex, Pagination, Row, Select, Spin } from 'antd'
import { useState } from 'react'
import { getErrorMessage } from '@/lib/request'
import { useAudiencePersonas } from '../api/intel-social.api'
import type { PersonaFormValues, PersonaGroup } from '../audience-persona'
import { LANGUAGE_OPTIONS, MARKET_OPTIONS, PLACEMENT_OPTIONS } from '../social-labels'
import { IntelTopicSelect } from './IntelTopicSelect'
import { PersonaCard } from './PersonaCard'
import { PersonaGenerateModal } from './PersonaGenerateModal'

const PAGE_SIZE = 12

interface PersonaFilters {
  topicId?: string
  placement?: SocialPlacement
  market?: PublishMarket
  language?: OutputLanguage
}

export function PersonasTab({
  onShowHistory,
}: {
  onShowHistory: (group: PersonaGroup) => void
}): React.JSX.Element {
  const [filters, setFilters] = useState<PersonaFilters>({})
  const [page, setPage] = useState(1)
  const [generating, setGenerating] = useState<Partial<PersonaFormValues> | null>(null)
  const { data, isLoading, error, refetch } = useAudiencePersonas({
    ...filters,
    latest: true,
    page,
    pageSize: PAGE_SIZE,
  })

  const changeFilters = (changes: PersonaFilters): void => {
    setFilters(previous => ({ ...previous, ...changes }))
    setPage(1)
  }

  const content = (): React.ReactNode => {
    if (isLoading) return <Spin />
    if (!data) return null
    if (data.items.length === 0) {
      return (
        <Empty description="还没有用户画像：爆款内容采集完成后由 Agent 推断生成，也可手动生成">
          <Button type="primary" onClick={() => setGenerating({ ...filters })}>
            生成画像
          </Button>
        </Empty>
      )
    }
    return (
      <Flex vertical gap={16}>
        <Row gutter={[16, 16]}>
          {data.items.map(persona => (
            <Col key={persona.id} xs={24} lg={12} xxl={8}>
              <PersonaCard persona={persona} onShowHistory={onShowHistory} />
            </Col>
          ))}
        </Row>
        {data.total > PAGE_SIZE && (
          <Flex justify="flex-end">
            <Pagination
              current={page}
              pageSize={PAGE_SIZE}
              total={data.total}
              onChange={setPage}
              showSizeChanger={false}
            />
          </Flex>
        )}
      </Flex>
    )
  }

  return (
    <Flex vertical gap={12}>
      <Flex gap={12} align="center" wrap>
        <IntelTopicSelect
          allowClear
          aria-label="行业采集配置"
          placeholder="全部行业配置"
          style={{ width: 180 }}
          value={filters.topicId}
          onChange={topicId => changeFilters({ topicId })}
        />
        <Select<SocialPlacement>
          allowClear
          aria-label="版位"
          placeholder="全部版位"
          style={{ width: 170 }}
          options={PLACEMENT_OPTIONS}
          value={filters.placement}
          onChange={placement => changeFilters({ placement })}
        />
        <Select<PublishMarket>
          allowClear
          showSearch={{ optionFilterProp: 'label' }}
          aria-label="目标市场"
          placeholder="全部市场"
          style={{ width: 130 }}
          options={MARKET_OPTIONS}
          value={filters.market}
          onChange={market => changeFilters({ market })}
        />
        <Select<OutputLanguage>
          allowClear
          aria-label="内容语言"
          placeholder="全部语言"
          style={{ width: 150 }}
          options={LANGUAGE_OPTIONS}
          value={filters.language}
          onChange={language => changeFilters({ language })}
        />
        <Button icon={<ReloadOutlined />} onClick={() => void refetch()}>
          刷新
        </Button>
        <Button icon={<PlusOutlined />} onClick={() => setGenerating({ ...filters })}>
          生成画像
        </Button>
      </Flex>
      <Alert
        type="info"
        showIcon
        title="用户画像由 Agent 根据各版位爆款内容的评论与互动推断，不是平台统计数据；画像提交入库审批，人工通过后才写入知识库。"
      />
      {error && (
        <Alert type="error" showIcon title={`读取用户画像失败：${getErrorMessage(error)}`} />
      )}
      {content()}
      {generating && (
        <PersonaGenerateModal initialValues={generating} onClose={() => setGenerating(null)} />
      )}
    </Flex>
  )
}
