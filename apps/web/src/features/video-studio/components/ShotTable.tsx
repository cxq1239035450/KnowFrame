/**
 * @file 镜头规划
 * @description 调节分镜时间与智能分组边界，按章分页导航长视频分镜，支持拆分与删除，按需加载大屏资源编辑器。
 */
import { PlusOutlined } from '@ant-design/icons'
import {
  VIDEO_MAX_SHOTS,
  VIDEO_SEGMENT_MAX_SEC,
  videoChapterRanges,
  type VideoReferenceImage,
  type VideoClipSegment,
  VideoClipSplitMode,
} from '@knowframe/shared'
import { Button, Flex, Select, Typography } from 'antd'
import { lazy, Suspense, useState } from 'react'
import {
  addShot,
  chainShots,
  formatSec,
  removeShot,
  type ShotDraft,
  updateShot,
  setGroupStart,
} from '../shots'
import { ShotRowCard } from './ShotRowCard'

const ShotEditor = lazy(() =>
  import('./ShotEditor').then(module => ({ default: module.ShotEditor })),
)

interface ShotTableProps {
  generationId: string
  references: VideoReferenceImage[]
  uploading: boolean
  firstFrameOnly: boolean
  hasProductSheet?: boolean
  segments: VideoClipSegment[]
  splitMode: VideoClipSplitMode
  shots: ShotDraft[]
  durationSec: number
  disabled: boolean
  onChange: (shots: ShotDraft[]) => void
}

export function ShotTable({
  shots,
  durationSec,
  disabled,
  onChange,
  splitMode,
  ...assets
}: ShotTableProps): React.JSX.Element {
  const [editor, setEditor] = useState<{ index: number; resourceName?: string }>()
  const rows = chainShots(shots, durationSec)
  const [position, setPosition] = useState(0)
  const chapters = videoChapterRanges(durationSec)
  const pages: Array<{ index: number; label: string }> = []
  let previous = -1
  for (const [i, shot] of rows.entries()) {
    const chapter = chapters.findIndex(c => shot.startSec < c.endSec)
    if (previous !== chapter || i - (pages.at(-1)?.index ?? 0) >= 8) {
      pages.push({
        index: i,
        label:
          (durationSec > VIDEO_SEGMENT_MAX_SEC ? '第 ' + (chapter + 1) + ' 章 · ' : '') +
          formatSec(shot.startSec) +
          ' 起 · 镜头 ' +
          (i + 1),
      })
      previous = chapter
    }
  }
  const page = Math.max(
    0,
    pages.findLastIndex(p => p.index <= Math.min(position, rows.length - 1)),
  )
  const first = pages[page]?.index ?? 0
  const max = shots.length >= VIDEO_MAX_SHOTS

  return (
    <Flex vertical gap={10}>
      {pages.length > 1 && (
        <Flex gap={8} align="center" wrap>
          <Button disabled={!page} onClick={() => setPosition(pages[page - 1]!.index)}>
            上一组
          </Button>
          <Select
            aria-label="分镜导航"
            style={{ flex: 1, minWidth: 190 }}
            value={first}
            options={pages.map(p => ({ label: p.label, value: p.index }))}
            onChange={setPosition}
          />
          <Button disabled={!pages[page + 1]} onClick={() => setPosition(pages[page + 1]!.index)}>
            下一组
          </Button>
          <Typography.Text type="secondary">共 {rows.length} 镜</Typography.Text>
        </Flex>
      )}
      {rows.slice(first, pages[page + 1]?.index).map((shot, local) => {
        const index = first + local
        return (
          <ShotRowCard
            key={index}
            index={index}
            shot={shot}
            nextShot={rows[index + 1]}
            rows={rows}
            segments={assets.segments}
            references={assets.references}
            splitMode={splitMode}
            firstFrameOnly={assets.firstFrameOnly}
            hasProductSheet={assets.hasProductSheet}
            disabled={disabled}
            maxReached={max}
            canRemove={shots.length > 1}
            onGroupStartChange={checked => onChange(setGroupStart(shots, index, checked))}
            onEndSecChange={endSec => onChange(updateShot(shots, index, { endSec }))}
            onOmitProductSheetChange={omit =>
              onChange(updateShot(shots, index, { omitProductSheet: omit ? true : undefined }))
            }
            onVisualChange={visual => onChange(updateShot(shots, index, { visual }))}
            onOpenEditor={resourceName => setEditor({ index, resourceName })}
            onSplit={() => onChange(addShot(shots, durationSec, index))}
            onRemove={() => onChange(removeShot(shots, index))}
          />
        )
      })}
      {editor && (
        <Suspense fallback={<Typography.Text type="secondary">正在打开大屏编辑…</Typography.Text>}>
          <ShotEditor
            {...assets}
            initialIndex={editor.index}
            initialResource={editor.resourceName}
            onClose={() => setEditor(undefined)}
            shots={shots}
            durationSec={durationSec}
            disabled={disabled}
            onChange={onChange}
          />
        </Suspense>
      )}
      <Button
        type="dashed"
        icon={<PlusOutlined />}
        disabled={disabled || max}
        onClick={() => {
          setPosition(shots.length)
          onChange(addShot(shots, durationSec))
        }}
      >
        添加分镜
      </Button>
    </Flex>
  )
}
