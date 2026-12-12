/**
 * @file 全局和局部图谱
 * @description 图谱、目录、设置共用一个可见网络。筛选时清除失效的焦点，支持按关联深度追踪和从节点返回原始条目。
 */
import {
  ArrowLeftOutlined,
  CloseOutlined,
  FileTextOutlined,
  InfoCircleOutlined,
  SlidersOutlined,
} from '@ant-design/icons'
import type { KnowledgeGraphEntry } from '@knowframe/shared'
import { Button, Empty, Segmented, Tooltip } from 'antd'
import { useMemo, useState } from 'react'
import {
  buildNetwork,
  localNetwork,
  RELATION_KEYS,
  withoutOrphans,
  type Relation,
} from './graph-model'
import { DEFAULT_PREFS, type GraphPreferences } from './graph-preferences'
import { GraphCanvas } from './GraphCanvas'
import { GraphInspector } from './GraphInspector'
import { GraphSettings } from './GraphSettings'
import { useGraphMotion } from './useGraphMotion'

interface Props {
  entries: KnowledgeGraphEntry[]
  total: number
  names: ReadonlyMap<string, string>
  prefs: GraphPreferences
  panel: boolean
  setPanel: (visible: boolean) => void
  filters?: React.ReactNode
  onResetFilters?: () => void
  onUpdate: (patch: Partial<GraphPreferences>) => void
  onOpen?: (entry: KnowledgeGraphEntry) => void
}
export function GraphWorkspace({
  entries,
  total,
  names,
  prefs,
  panel,
  setPanel,
  filters,
  onUpdate,
  onOpen,
  onResetFilters,
}: Props): React.JSX.Element {
  const motion = useGraphMotion(prefs.motion)
  const [tab, setTab] = useState<'settings' | 'notes'>('settings')
  const [relations, setRelations] = useState<Relation[]>(RELATION_KEYS)
  const [orphans, setOrphans] = useState(true)
  const [selection, setSelection] = useState<string>()
  const [focus, setFocus] = useState<string>()
  const [depth, setDepth] = useState(1)
  const full = useMemo(() => {
    const network = buildNetwork(entries, names, relations)
    return orphans ? network : withoutOrphans(network)
  }, [entries, names, relations, orphans])
  const focused = focus && full.byId.has(focus) ? focus : undefined
  const graph = useMemo(
    () => (focused ? localNetwork(full, focused, depth) : full),
    [focused, depth, full],
  )
  const selected = selection && graph.byId.has(selection) ? selection : undefined
  const count = graph.nodes.filter(n => n.entry).length
  const select = (id?: string): void => {
    setSelection(id)
    if (id) {
      setTab('notes')
      setPanel(true)
    }
  }
  const changeFocus = (id?: string): void => {
    setFocus(id)
    setDepth(1)
    if (window.matchMedia('(max-width: 991px)').matches) setPanel(false)
  }
  const open = (id: string): void => {
    const entry = graph.byId.get(id)?.entry
    if (entry && onOpen) onOpen(entry)
    else changeFocus(focused === id ? undefined : id)
  }
  const reset = (): void => {
    setOrphans(true)
    setRelations(RELATION_KEYS)
    setSelection(undefined)
    setFocus(undefined)
    onUpdate(DEFAULT_PREFS)
  }
  return (
    <>
      <div className="kg-workspace">
        <section className="kg-board">
          <div className="kg-location">
            {focused ? (
              <>
                <Button
                  type="text"
                  size="small"
                  icon={<ArrowLeftOutlined />}
                  onClick={() => changeFocus()}
                >
                  全局图谱
                </Button>
                <span className="kg-path" title={full.byId.get(focused)?.label}>
                  {full.byId.get(focused)?.label}
                </span>
                <Segmented
                  size="small"
                  aria-label="局部图谱深度"
                  value={depth}
                  onChange={setDepth}
                  options={[1, 2, 3].map(value => ({ label: value + ' 层', value }))}
                />
              </>
            ) : (
              <strong>{onOpen ? '全局图谱' : '示例图谱'}</strong>
            )}
            {!focused && (
              <Tooltip title="圆点代表知识条目，带数字的节点表示分组及条目数。实线连接类型、分类与企业，虚线连接同源网站，箭头指向被引用的条目。">
                <InfoCircleOutlined aria-label="图谱说明" tabIndex={0} />
              </Tooltip>
            )}
            {onResetFilters && (
              <Button size="small" type="link" onClick={onResetFilters}>
                清空筛选
              </Button>
            )}
          </div>
          {graph.nodes.length ? (
            <GraphCanvas
              graph={graph}
              prefs={prefs}
              selected={selected}
              onSelect={select}
              onOpen={open}
            />
          ) : (
            <div className="kg-placeholder">
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="当前关系下没有相连的条目">
                <Button onClick={() => setOrphans(true)}>显示孤立条目</Button>
              </Empty>
            </div>
          )}
        </section>
        {panel && (
          <button
            type="button"
            className="kg-shade"
            aria-label="关闭浮层"
            onClick={() => setPanel(false)}
          />
        )}
        <aside className="kg-sidebar" hidden={!panel}>
          <div className="kg-tabs">
            <Segmented
              block
              aria-label="图谱侧栏"
              value={tab}
              onChange={setTab}
              options={[
                { icon: <SlidersOutlined />, label: '图谱设置', value: 'settings' },
                { icon: <FileTextOutlined />, label: '条目目录', value: 'notes' },
              ]}
            />
            <Button
              type="text"
              size="small"
              icon={<CloseOutlined />}
              aria-label="关闭侧栏"
              onClick={() => setPanel(false)}
            />
          </div>
          <div className="kg-pane" hidden={tab !== 'settings'}>
            <GraphSettings
              entries={entries}
              filters={filters}
              prefs={prefs}
              onUpdate={onUpdate}
              relations={relations}
              onRelations={next => {
                setRelations(next)
                setSelection(undefined)
                setFocus(undefined)
              }}
              orphans={orphans}
              onOrphans={setOrphans}
              onReset={reset}
            />
          </div>
          {tab === 'notes' && (
            <GraphInspector
              graph={graph}
              prefs={prefs}
              selected={selected}
              focused={focused}
              onSelect={select}
              onOpen={onOpen}
              onFocus={id => changeFocus(focused === id ? undefined : id)}
            />
          )}
        </aside>
      </div>
      <footer className="kg-status">
        <span>
          {focused ? '局部图谱 · ' : ''}
          {count} 条知识 · {graph.nodes.length - count} 个分组 · {graph.edges.length} 条连线
        </span>
        {total > entries.length ? (
          <span>
            共 {total} 条，仅载入最近更新的 {entries.length} 条
          </span>
        ) : (
          <span className="kg-tip">
            {motion
              ? prefs.ambient
                ? '拖动节点联动，松手回弹'
                : '拖动节点调整布局'
              : '拖动节点定位'}{' '}
            · 拖空白处平移 · 滚轮缩放 · 单击查看关联{onOpen ? ' · 双击打开原文' : ''}
          </span>
        )}
      </footer>
    </>
  )
}
