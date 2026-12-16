/**
 * @file 画布顶栏任务快速切换器
 * @description 在无限画布顶栏标题旁提供轻量任务切换下拉气泡：按需请求本企业最近任务并支持关键词过滤，点击即可在画布内无缝切换 ?generation=<id>，无需退出工作台。
 */
import { CheckOutlined, SwapOutlined } from '@ant-design/icons'
import type { VideoGeneration } from '@knowframe/shared'
import { Button, Empty, Flex, Input, Popover, Spin, Tag } from 'antd'
import { useState } from 'react'
import { useVideoGenerations } from '../api/video-studio.api'
import { getGenerationBadge } from '../generation-status'
import { ASPECT_RATIO_LABELS } from '../publish-options'

interface Props {
  current: VideoGeneration
  onSelect: (generationId: string) => void
}

export function CanvasTaskSwitcher({ current, onSelect }: Props): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const [keyword, setKeyword] = useState('')
  const { data, isLoading } = useVideoGenerations({ page: 1, pageSize: 20 }, open)

  const normalized = keyword.trim().toLowerCase()
  const items = (data?.items ?? []).filter(item => {
    if (!normalized) return true
    const text = `${item.title ?? ''} ${item.inputText ?? ''}`.toLowerCase()
    return text.includes(normalized)
  })

  const content = (
    <Flex vertical gap={8} style={{ width: 320 }}>
      <Input
        allowClear
        size="small"
        aria-label="搜索视频任务"
        placeholder="搜索任务标题…"
        value={keyword}
        onChange={e => setKeyword(e.target.value)}
      />
      {isLoading ? (
        <Spin style={{ margin: '16px auto' }} />
      ) : items.length === 0 ? (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="没有匹配的任务" />
      ) : (
        <div className="kf-task-switcher__list">
          {items.map(item => {
            const active = item.id === current.id
            const badge = getGenerationBadge(item)
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'true' : undefined}
                className={
                  'kf-task-switcher__item' + (active ? ' kf-task-switcher__item--active' : '')
                }
                onClick={() => {
                  setOpen(false)
                  if (!active) onSelect(item.id)
                }}
              >
                <div className="kf-task-switcher__main">
                  <span className="kf-task-switcher__title">
                    {active && <CheckOutlined style={{ color: '#255ee8', marginRight: 4 }} />}
                    {item.title ?? '未命名任务'}
                  </span>
                  <span className="kf-canvas-meta">
                    {ASPECT_RATIO_LABELS[item.aspectRatio]} · {item.durationSec}s
                  </span>
                </div>
                <Tag color={badge.color} variant="filled" style={{ marginInlineEnd: 0 }}>
                  {badge.label}
                </Tag>
              </button>
            )
          })}
        </div>
      )}
    </Flex>
  )

  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      trigger="click"
      placement="bottomLeft"
      content={content}
    >
      <Button
        size="small"
        type="text"
        icon={<SwapOutlined />}
        aria-label="切换画布任务"
        className="kf-task-switcher__trigger"
      >
        切换
      </Button>
    </Popover>
  )
}
