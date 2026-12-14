/**
 * @file 知识库浏览区
 * @description 列表与图谱按当前企业读取知识，共享类型筛选和条目详情，旧地址中的企业参数不再决定查询范围。地址中的 entry（与可选的 entryTitle）直接打开对应条目，用于从入库审批跳转；关闭详情时清除这两个参数。
 */
import { ApartmentOutlined, BookOutlined, UnorderedListOutlined } from '@ant-design/icons'
import { KnowledgeEntryKind, KnowledgeGraphQuerySchema } from '@knowframe/shared'
import { ConfigProvider, Divider, Flex, Segmented, Select } from 'antd'
import { useState } from 'react'
import { useSearchParams } from 'react-router'
import {
  KNOWLEDGE_ENTRY_PARAM,
  KNOWLEDGE_ENTRY_TITLE_PARAM,
  parseKnowledgeEntryLink,
} from '@/lib/flow-links'
import { useWorkspace } from '@/lib/workspace-context'
import { KnowledgeGraphView } from '../graph/KnowledgeGraphView'
import { KIND_META } from '../knowledge-entry'
import { type KnowledgeEntryTarget, KnowledgeEntryDrawer } from './KnowledgeEntryDrawer'
import { KnowledgeEntryTable } from './KnowledgeEntryTable'
import { KnowledgeSearchPanel } from './KnowledgeSearchPanel'
import '../graph/knowledge-graph.css'

const kinds = Object.values(KnowledgeEntryKind).map(value => ({
  value,
  label: KIND_META[value].label,
}))

export function KnowledgeBrowser(): React.JSX.Element {
  const [params, setParams] = useSearchParams()
  const [selected, setSelected] = useState<KnowledgeEntryTarget>()
  const linked = parseKnowledgeEntryLink(params)
  const opened = selected ?? linked
  const graph = params.get('tab') === 'graph'
  const {
    current: { id: profileId },
  } = useWorkspace()
  const kind = KnowledgeGraphQuerySchema.shape.kind.safeParse(params.get('kind') ?? undefined).data
  const scope = [profileId, kind].join('/')
  const update = (field: string, value?: string): void => {
    const next = new URLSearchParams(params)
    next.delete('profileId')
    next.delete(KNOWLEDGE_ENTRY_PARAM)
    next.delete(KNOWLEDGE_ENTRY_TITLE_PARAM)
    if (value) next.set(field, value)
    else next.delete(field)
    setSelected(undefined)
    void setParams(next)
  }
  const closeEntry = (): void => {
    setSelected(undefined)
    if (!linked) return
    const next = new URLSearchParams(params)
    next.delete(KNOWLEDGE_ENTRY_PARAM)
    next.delete(KNOWLEDGE_ENTRY_TITLE_PARAM)
    void setParams(next, { replace: true })
  }
  const filters = (
    <Flex gap={8} align="center" wrap>
      <Select
        aria-label="按类型筛选"
        allowClear
        placeholder="全部类型"
        style={{ width: 128 }}
        value={kind}
        options={kinds}
        onChange={value => update('kind', value)}
      />
    </Flex>
  )
  const navigation = (
    <div className="kb-views">
      <h1>
        <BookOutlined />
        知识库
      </h1>
      <Segmented
        aria-label="知识库视图"
        value={graph ? 'graph' : 'list'}
        onChange={value => update('tab', value === 'graph' ? 'graph' : undefined)}
        options={[
          { label: '条目列表', value: 'list', icon: <UnorderedListOutlined /> },
          { label: '知识图谱', value: 'graph', icon: <ApartmentOutlined /> },
        ]}
      />
    </div>
  )
  return (
    <ConfigProvider
      theme={{
        token: {
          colorPrimary: '#7954c8',
          colorLink: '#7150bc',
          colorText: '#36363e',
          colorTextHeading: '#27272d',
          colorBorder: '#dedde3',
          colorBorderSecondary: '#e9e8ee',
          borderRadius: 6,
        },
      }}
    >
      <div className="kb-container">
        {graph ? (
          <KnowledgeGraphView
            navigation={navigation}
            query={{ profileId, kind }}
            filters={filters}
            onOpen={setSelected}
            onReset={() => void setParams({ tab: 'graph' })}
          />
        ) : (
          <section className="kb-workspace" key={scope}>
            <div className="kb-bar">{navigation}</div>
            <Flex gap={12} vertical className="kb-documents">
              <div className="knowledge-search-toolbar">
                <KnowledgeSearchPanel profileId={profileId} kind={kind} onOpen={setSelected} />
                {filters}
              </div>
              <Divider style={{ margin: '2px 0' }} />
              <KnowledgeEntryTable profileId={profileId} kind={kind} onOpen={setSelected} />
            </Flex>
          </section>
        )}
        <KnowledgeEntryDrawer entry={opened} onClose={closeEntry} />
      </div>
    </ConfigProvider>
  )
}
