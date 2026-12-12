/**
 * @file 知识图谱页面框架
 * @description 共享知识库视图切换，管理标题筛选、主题和全屏。仅在用户主动选择时展示独立示例，不合并真实条目。
 */
import {
  ApartmentOutlined,
  FullscreenExitOutlined,
  FullscreenOutlined,
  MoonOutlined,
  ReloadOutlined,
  SettingOutlined,
  SunOutlined,
  MenuFoldOutlined,
} from '@ant-design/icons'
import {
  KNOWLEDGE_GRAPH_KEYWORD_MAX_LENGTH,
  type KnowledgeGraphEntry,
  type KnowledgeGraphQuery,
} from '@knowframe/shared'
import { Alert, Button, ConfigProvider, Empty, Flex, Grid, Input, Spin, Tooltip, theme } from 'antd'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { APPROVALS_PATH } from '@/app/navigation'
import { useProfileNames } from '@/lib/enterprise-profiles'
import { getErrorMessage } from '@/lib/request'
import { useKnowledgeGraph } from '../api/knowledge.api'
import { EXAMPLE_ENTRIES, EXAMPLE_NAMES } from './graph-example'
import { readPreferences, savePreferences, type GraphPreferences } from './graph-preferences'
import { GraphWorkspace } from './GraphWorkspace'

interface Props {
  query: KnowledgeGraphQuery
  navigation: React.ReactNode
  filters: React.ReactNode
  onReset: () => void
  onOpen: (entry: KnowledgeGraphEntry) => void
}

export function KnowledgeGraphView({
  query,
  navigation,
  filters,
  onOpen,
  onReset,
}: Props): React.JSX.Element {
  const [keyword, setKeyword] = useState('')
  const [draft, setDraft] = useState('')
  const [example, setExample] = useState(false)
  const [prefs, setPrefs] = useState(readPreferences)
  const [expanded, setExpanded] = useState(false)
  const [panel, setPanel] = useState<boolean>()
  const { lg } = Grid.useBreakpoint()
  const visible = panel ?? !!lg
  const navigate = useNavigate()
  const names = useProfileNames()
  const { data, error, isLoading, isFetching, refetch } = useKnowledgeGraph({
    ...query,
    keyword: keyword || undefined,
  })
  useEffect(() => {
    if (!expanded) return
    const close = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !event.defaultPrevented) setExpanded(false)
    }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [expanded])
  const change = (patch: Partial<GraphPreferences>): void => {
    const next = { ...prefs, ...patch }
    setPrefs(next)
    savePreferences(next)
  }
  const filtered = !!(keyword || query.kind)
  const reset = (): void => {
    setDraft('')
    setKeyword('')
    onReset()
  }
  const entries = example ? EXAMPLE_ENTRIES : data?.entries
  const tool = (label: string, icon: React.ReactNode, action: () => void): React.JSX.Element => (
    <Tooltip title={label}>
      <Button type="text" aria-label={label} icon={icon} onClick={action} />
    </Tooltip>
  )
  return (
    <ConfigProvider
      theme={
        prefs.dark
          ? {
              inherit: false,
              algorithm: theme.darkAlgorithm,
              token: {
                colorBgContainer: '#252529',
                colorBgElevated: '#2c2c31',
                colorText: '#e1e0e6',
                colorTextSecondary: '#b5b4bf',
                colorTextHeading: '#f2f1f5',
                colorBorder: '#48484f',
                colorBorderSecondary: '#404046',
                colorTextPlaceholder: '#b3b2bc',
                colorPrimary: '#a788ef',
                colorLink: '#b69bfb',
                colorSplit: '#404046',
              },
            }
          : {}
      }
    >
      <section
        className={`kb-workspace kg-shell${expanded ? ' kg-expanded' : ''}${prefs.dark ? ' kg-dark' : ''}`}
      >
        <div className="kb-bar">
          {navigation}
          {example ? (
            <Button size="small" onClick={() => setExample(false)}>
              退出示例
            </Button>
          ) : (
            <Input.Search
              aria-label="筛选图谱标题"
              placeholder="搜索条目标题"
              className="kg-search"
              maxLength={KNOWLEDGE_GRAPH_KEYWORD_MAX_LENGTH}
              allowClear
              value={draft}
              onChange={e => setDraft(e.target.value)}
              onSearch={text => setKeyword(text.trim())}
            />
          )}
          <div className="kg-tools">
            {!example && (
              <Tooltip title="刷新图谱">
                <Button
                  type="text"
                  aria-label="刷新图谱"
                  icon={<ReloadOutlined />}
                  loading={isFetching}
                  onClick={() => void refetch()}
                />
              </Tooltip>
            )}
            {tool(
              prefs.dark ? '浅色图谱' : '深色图谱',
              prefs.dark ? <SunOutlined /> : <MoonOutlined />,
              () => change({ dark: !prefs.dark }),
            )}
            {tool(
              expanded ? '收起画布' : '放大画布',
              expanded ? <FullscreenExitOutlined /> : <FullscreenOutlined />,
              () => setExpanded(!expanded),
            )}
            {!!entries?.length &&
              tool(
                visible ? '收起侧栏' : '展开侧栏',
                visible ? <MenuFoldOutlined /> : <SettingOutlined />,
                () => setPanel(!visible),
              )}
          </div>
        </div>
        {example ? (
          <Alert banner type="info" title="示例图谱 · 仅演示虚构条目及关系，不写入知识库" />
        ) : (
          error && (
            <Alert
              type="error"
              showIcon
              title="图谱加载失败"
              description={getErrorMessage(error)}
              action={<Button onClick={() => void refetch()}>重试</Button>}
            />
          )
        )}
        {entries?.length ? (
          <GraphWorkspace
            key={JSON.stringify([query.profileId, query.kind, keyword, example])}
            entries={entries}
            total={example ? entries.length : (data?.total ?? 0)}
            names={example ? EXAMPLE_NAMES : names}
            onOpen={example ? undefined : onOpen}
            prefs={prefs}
            onUpdate={change}
            filters={example ? undefined : filters}
            onResetFilters={!example && filtered ? reset : undefined}
            panel={visible}
            setPanel={setPanel}
          />
        ) : (
          <div className="kg-placeholder">
            {isLoading ? (
              <Spin />
            ) : (
              <Empty
                image={<ApartmentOutlined style={{ fontSize: 52, color: 'var(--kg-accent)' }} />}
                styles={{ image: { height: 65 } }}
                description={
                  error
                    ? '暂时无法读取知识条目'
                    : filtered
                      ? '没有符合筛选条件的条目'
                      : '审批通过的知识会在这里形成图谱'
                }
              >
                {filtered && <div className="kg-empty-filters">{filters}</div>}
                <Flex gap={8} align="center" justify="center" wrap>
                  {filtered ? (
                    <Button onClick={reset}>清空筛选</Button>
                  ) : (
                    !error && (
                      <Button type="primary" onClick={() => void navigate(APPROVALS_PATH)}>
                        去入库审批
                      </Button>
                    )
                  )}
                  <Button onClick={() => setExample(true)}>查看示例图谱</Button>
                </Flex>
              </Empty>
            )}
          </div>
        )}
      </section>
    </ConfigProvider>
  )
}
