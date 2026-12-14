/**
 * @file 字幕时间轴
 * @description 按全片时间标记当前字幕，支持插入、拆分、定位与恢复初稿，错误直接标注在对应字幕行。
 */
import { VIDEO_MAX_CAPTIONS, VIDEO_MAX_CAPTION } from '@knowframe/shared'
import { Button, Pagination, Flex, Input, InputNumber, Popconfirm, Typography, Tooltip } from 'antd'
import { DeleteOutlined, PlayCircleOutlined } from '@ant-design/icons'
import { useRef, useState } from 'react'
import { cueError, cueSpan, insertCue, splitCue, type Cue } from '../video-edit'

interface Props {
  rows: Cue[]
  activeIndex: number
  enabled: boolean
  duration: number
  onChange: (rows: Cue[]) => void
  onSeek: (seconds: number) => void
  onRestore: () => void
}

export function CaptionTrack({
  rows,
  activeIndex,
  enabled,
  duration,
  onChange,
  onSeek,
  onRestore,
}: Props): React.JSX.Element {
  const [page, setPage] = useState(1)
  const pageSize = 20
  const current = Math.max(1, Math.min(page, Math.ceil(rows.length / pageSize)))
  const offset = (current - 1) * pageSize
  const list = useRef<HTMLDivElement>(null)
  const focusCue = (i: number): void => {
    setPage(Math.floor(i / pageSize) + 1)
    requestAnimationFrame(() =>
      list.current?.children[i % pageSize]?.querySelector('textarea')?.focus(),
    )
  }
  const inserted = insertCue(rows, duration)
  const patch = (index: number, change: Partial<Cue>): void =>
    onChange(rows.map((r, i) => (i === index ? { ...r, ...change } : r)))
  return (
    <Flex vertical gap={12}>
      <Flex align="center" justify="space-between" wrap gap={8}>
        <Typography.Text strong>
          字幕轨 · {rows.length} 条{!enabled && '（已关闭烧录）'}
        </Typography.Text>
        <Flex gap={8}>
          <Popconfirm title="用脚本初稿替换当前字幕？" onConfirm={onRestore}>
            <Button size="small">恢复初稿</Button>
          </Popconfirm>
          <Tooltip title={inserted ? '填入第一处空白' : '时间轴已满，可先拆分字幕或缩短时长'}>
            <Button
              size="small"
              disabled={!inserted || rows.length >= VIDEO_MAX_CAPTIONS}
              onClick={() => {
                if (!inserted) return
                onChange(inserted)
                focusCue(inserted.findIndex(row => !rows.includes(row)))
              }}
            >
              插入字幕
            </Button>
          </Tooltip>
        </Flex>
      </Flex>
      <Flex align="center" gap={8} className="video-caption-ruler">
        <span>0s</span>
        <div className="video-caption-bars">
          {rows.map((row, i) => {
            const span = cueSpan(row, duration)
            if (!span) return null
            const label = `字幕 ${i + 1} · ${row.startSec}–${row.endSec} 秒`
            return (
              <button
                key={i}
                type="button"
                title={label}
                aria-label={label}
                aria-current={i === activeIndex ? 'time' : undefined}
                style={{ left: span.left, width: span.width }}
                onClick={() => {
                  onSeek(span.start)
                  focusCue(i)
                }}
              >
                {i + 1}
              </button>
            )
          })}
        </div>
        <span>{duration}s</span>
      </Flex>
      <Typography.Text type="secondary">
        {enabled
          ? '点击时间条定位字幕，调整起止秒数后可直接预览。'
          : '字幕轨会保留。如需在成片中显示，请开启烧录字幕。'}
      </Typography.Text>
      {!rows.length && (
        <Typography.Text type="secondary">
          暂无字幕，点击“插入字幕”添加，或从脚本恢复初稿。
        </Typography.Text>
      )}
      <Pagination
        size="small"
        hideOnSinglePage
        showSizeChanger={false}
        current={current}
        pageSize={pageSize}
        total={rows.length}
        onChange={p => {
          setPage(p)
          if (list.current) list.current.scrollTop = 0
        }}
      />
      <Flex vertical gap={8} className="video-cue-list" ref={list}>
        {rows.slice(offset, offset + pageSize).map((row, local) => {
          const i = offset + local
          const split = splitCue(rows, i)
          const invalid = cueError(rows, i, duration)
          return (
            <Flex
              key={i}
              vertical
              gap={6}
              className="video-cue"
              data-active={i === activeIndex}
              data-invalid={!!invalid}
            >
              <Flex wrap align="center" gap={6}>
                <Button
                  size="small"
                  type="text"
                  aria-label={`定位字幕 ${i + 1}`}
                  icon={<PlayCircleOutlined />}
                  onClick={() => onSeek(row.startSec)}
                >
                  {i + 1}
                </Button>
                <Flex gap={6} align="center">
                  {(['startSec', 'endSec'] as const).map(field => (
                    <InputNumber
                      key={field}
                      style={{ width: 72 }}
                      suffix="s"
                      size="small"
                      aria-label={`字幕 ${i + 1} ${field === 'startSec' ? '起点' : '终点'}`}
                      min={0}
                      max={duration}
                      step={0.1}
                      status={invalid ? 'error' : undefined}
                      value={row[field]}
                      onChange={value => value !== null && patch(i, { [field]: value })}
                    />
                  ))}
                </Flex>
                <Button
                  size="small"
                  disabled={!split || rows.length >= VIDEO_MAX_CAPTIONS}
                  onClick={() => {
                    if (!split) return
                    onChange(split)
                    focusCue(i + 1)
                    onSeek(split[i + 1]!.startSec)
                  }}
                >
                  拆分
                </Button>
                <Button
                  size="small"
                  type="text"
                  aria-label={`删除字幕 ${i + 1}`}
                  icon={<DeleteOutlined />}
                  onClick={() => onChange(rows.filter((_, j) => j !== i))}
                />
              </Flex>
              {invalid && (
                <Typography.Text type="danger" role="alert">
                  {invalid}
                </Typography.Text>
              )}
              <Input.TextArea
                autoSize={{ minRows: 1, maxRows: 4 }}
                aria-label={`字幕文本 ${i + 1}`}
                placeholder="输入字幕，留空时不显示"
                value={row.caption}
                maxLength={VIDEO_MAX_CAPTION}
                onChange={e => patch(i, { caption: e.target.value })}
              />
            </Flex>
          )
        })}
      </Flex>
    </Flex>
  )
}
