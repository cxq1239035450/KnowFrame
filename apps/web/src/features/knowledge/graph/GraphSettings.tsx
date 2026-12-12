/**
 * @file 图谱设置侧栏
 * @description 根据系统和用户偏好控制图谱动效及持续漂浮，提供可折叠的筛选、分组、显示和力导向设置。
 */
import { ReloadOutlined } from '@ant-design/icons'
import type { KnowledgeEntryKind, KnowledgeGraphEntry } from '@knowframe/shared'
import { Button, Collapse, Slider, Switch, Tooltip } from 'antd'
import { useState } from 'react'
import { KIND_META } from '../knowledge-entry'
import { RELATIONS, RELATION_KEYS, type Relation } from './graph-model'
import { GRAPH_CONTROLS, type GraphControl, type GraphPreferences } from './graph-preferences'
import { useGraphMotion } from './useGraphMotion'

interface Props {
  entries: KnowledgeGraphEntry[]
  prefs: GraphPreferences
  filters?: React.ReactNode
  relations: Relation[]
  orphans: boolean
  onOrphans: (enabled: boolean) => void
  onRelations: (items: Relation[]) => void
  onUpdate: (patch: Partial<GraphPreferences>) => void
  onReset: () => void
}

function ValueSlider({
  name,
  value,
  onChange,
}: {
  name: GraphControl
  value: number
  onChange: (value: number) => void
}): React.JSX.Element {
  const [draft, setDraft] = useState<number>()
  const field = GRAPH_CONTROLS[name]
  const current = draft ?? value
  return (
    <div className="kg-range">
      <div>
        <span>{field.label}</span>
        <small>{name === 'textFade' && current === 0 ? '不淡出' : current + '%'}</small>
      </div>
      <Slider
        min={field.min}
        max={field.max}
        step={5}
        value={current}
        aria-label={field.label}
        tooltip={{ open: false }}
        onChange={setDraft}
        onChangeComplete={next => {
          setDraft(undefined)
          onChange(next)
        }}
      />
    </div>
  )
}
function Toggle({
  label,
  value,
  disabled,
  onChange,
}: {
  label: string
  value: boolean
  disabled?: boolean
  onChange: (value: boolean) => void
}): React.JSX.Element {
  return (
    <label className="kg-option">
      <span>{label}</span>
      <Switch
        size="small"
        aria-label={label}
        checked={value}
        disabled={disabled}
        onChange={onChange}
      />
    </label>
  )
}
export function GraphSettings({
  entries,
  prefs,
  relations,
  filters,
  orphans,
  onOrphans,
  onRelations,
  onUpdate,
  onReset,
}: Props): React.JSX.Element {
  const motionAllowed = useGraphMotion(true)
  const motionEnabled = motionAllowed && prefs.motion
  const counts = new Map<KnowledgeEntryKind, number>()
  for (const entry of entries) counts.set(entry.kind, (counts.get(entry.kind) ?? 0) + 1)
  const slider = (name: GraphControl): React.JSX.Element => (
    <ValueSlider name={name} value={prefs[name]} onChange={v => onUpdate({ [name]: v })} />
  )
  return (
    <div className="kg-settings">
      <div style={{ paddingBlock: 6, borderBottom: '1px solid var(--kg-line)' }}>
        <Toggle
          label="图谱动效"
          disabled={!motionAllowed}
          value={motionEnabled}
          onChange={motion => onUpdate({ motion })}
        />
        <Toggle
          label="持续漂浮与流光"
          disabled={!motionEnabled}
          value={motionEnabled && prefs.ambient}
          onChange={ambient => onUpdate({ ambient })}
        />
        {!motionAllowed && (
          <small style={{ color: 'var(--kg-muted)' }}>系统已开启“减少动态效果”</small>
        )}
      </div>
      <Collapse
        ghost
        defaultActiveKey={['filter', 'groups']}
        items={[
          {
            key: 'filter',
            label: '筛选',
            children: (
              <>
                {filters && <div className="kg-filters">{filters}</div>}
                {RELATION_KEYS.map(key => (
                  <Toggle
                    key={key}
                    label={RELATIONS[key]}
                    value={relations.includes(key)}
                    disabled={relations.includes(key) && relations.length === 1}
                    onChange={value =>
                      onRelations(value ? [...relations, key] : relations.filter(k => k !== key))
                    }
                  />
                ))}
                <Toggle label="孤立条目" value={orphans} onChange={onOrphans} />
              </>
            ),
          },
          {
            key: 'groups',
            label: '分组颜色',
            children: [...counts].map(([kind, count]) => {
              const label = KIND_META[kind].label
              return (
                <div key={kind} className="kg-option">
                  <label className="kg-swatch" title={'更改' + label + '颜色'}>
                    <i style={{ background: prefs.colors[kind] }} />
                    <input
                      type="color"
                      aria-label={label + '颜色'}
                      value={prefs.colors[kind]}
                      onChange={e =>
                        onUpdate({ colors: { ...prefs.colors, [kind]: e.target.value } })
                      }
                    />
                    {label}
                  </label>
                  <small>{count}</small>
                </div>
              )
            }),
          },
          {
            key: 'display',
            label: '显示',
            children: (
              <>
                <Toggle
                  label="节点名称"
                  value={prefs.labels}
                  onChange={labels => onUpdate({ labels })}
                />
                <Toggle
                  label="引用箭头"
                  value={prefs.arrows}
                  onChange={arrows => onUpdate({ arrows })}
                />
                {slider('nodeSize')}
                {slider('labelSize')}
                {slider('textFade')}
                {slider('lineWidth')}
              </>
            ),
          },
          {
            key: 'physics',
            label: '力导向',
            children: (
              <>
                {slider('gravity')}
                {slider('repulsion')}
                {slider('linkStrength')}
                {slider('distance')}
              </>
            ),
          },
        ]}
      />
      <Tooltip title="重置图谱外观、关系与布局参数，保留条目筛选条件">
        <Button type="text" className="kg-restore" icon={<ReloadOutlined />} onClick={onReset}>
          恢复默认设置
        </Button>
      </Tooltip>
    </div>
  )
}
