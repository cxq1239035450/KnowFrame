/**
 * @file 字幕时间轴
 * @description 按全片时长等比例展示可定位的字幕区间，支持编辑起止时间、插入空隙、拆分和还原初稿。
 */
import { VIDEO_MAX_CAPTION } from '@knowframe/shared'
import { Button, Flex, Input, InputNumber, Popconfirm, Typography, Tooltip } from 'antd'
import { DeleteOutlined, PlayCircleOutlined } from '@ant-design/icons'
import { cueSpan, insertCue, splitCue, type Cue } from '../video-edit'

interface Props {
  rows: Cue[]
  duration: number
  onChange: (rows: Cue[]) => void
  onSeek: (seconds: number) => void
  onRestore: () => void
}

export function CaptionTrack({
  rows,
  duration,
  onChange,
  onSeek,
  onRestore,
}: Props): React.JSX.Element {
  const inserted = insertCue(rows, duration)
  const patch = (index: number, change: Partial<Cue>): void =>
    onChange(rows.map((r, i) => (i === index ? { ...r, ...change } : r)))
  return (
    <Flex vertical gap={12}>
      <Flex align="center" justify="space-between" wrap gap={8}>
        <Typography.Text strong>字幕轨 · {rows.length} 条</Typography.Text>
        <Flex gap={8}>
          <Popconfirm title="用脚本初稿替换当前字幕？" onConfirm={onRestore}>
            <Button size="small">恢复初稿</Button>
          </Popconfirm>
          <Tooltip title={inserted ? '填入第一处空白' : '时间轴已满，可先拆分字幕或缩短时长'}>
            <Button
              size="small"
              disabled={!inserted || rows.length >= 100}
              onClick={() => inserted && onChange(inserted)}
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
                style={{ left: span.left, width: span.width }}
                onClick={() => onSeek(span.start)}
              >
                {i + 1}
              </button>
            )
          })}
        </div>
        <span>{duration}s</span>
      </Flex>
      <Typography.Text type="secondary">
        点击时间条定位预览。先填开始时间，再填结束时间，字幕之间不能重叠。
      </Typography.Text>
      <Flex vertical gap={8} className="video-cue-list">
        {rows.map((row, i) => {
          const split = splitCue(rows, i)
          const invalid =
            row.startSec < (rows[i - 1]?.endSec ?? 0) ||
            row.endSec <= row.startSec ||
            row.endSec > duration
          return (
            <Flex key={i} vertical gap={6} className="video-cue">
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
                  disabled={!split || rows.length >= 100}
                  onClick={() => split && onChange(split)}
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
