/**
 * @file 右侧上下文检视器 · 节点属性页签
 * @description 根据画布当前选中的目标（脚本锚点卡或某个智能分段容器）展示非阻塞的原地编辑表单：脚本模式支持编辑标题、正文与正负面提示词；分段模式支持切换段首连续运镜方式、逐镜修改成片字幕与画面提示词（使用 Space.Compact 组合）、查看绑定素材，并可一键带上下文送交创作助手。
 */
import { ExpandAltOutlined, RobotOutlined } from '@ant-design/icons'
import { VideoContinuation, type VideoGeneration, type VideoShot } from '@knowframe/shared'
import { Alert, Button, Empty, Flex, Input, Select, Space, Tag, Typography } from 'antd'
import { useState } from 'react'
import { useReferenceImages } from '../api/reference-images.api'
import { referenceImageLabel } from '../reference-images'
import { RESOURCE_LABELS } from '../shot-resources'
import type { ScriptDraft } from '../shots'
import { canvasEditBlock, scriptDraftOf, type ShotTextPatch } from './canvas-draft'
import { useCanvasPanel } from './canvas-panel'
import { buildCanvasSegments, formatClock } from './canvas-segments'
import { useCanvasDraftSave } from './useCanvasDraftSave'

export type InspectorTarget =
  | { kind: 'script' }
  | { kind: 'segment'; segmentKey: string; focusShotIndex?: number }

interface Props {
  generation: VideoGeneration
  target: InspectorTarget
  onSelectSegment: (key: string) => void
  onAskCopilot: (seed: string) => void
  onExpandSegmentModal?: (key: string) => void
}

type ShotText = { visual: string; caption: string }

function ScriptInspectorForm({
  generation: g,
  onAskCopilot,
}: {
  generation: VideoGeneration
  onAskCopilot: (seed: string) => void
}): React.JSX.Element {
  const openPanel = useCanvasPanel()
  const [value, setValue] = useState<ScriptDraft>(() => scriptDraftOf(g))

  const { saving, save } = useCanvasDraftSave(g)
  const blocked = canvasEditBlock(g)
  const changed = JSON.stringify(value) !== JSON.stringify(scriptDraftOf(g))
  const patch = (next: Partial<ScriptDraft>): void => setValue(prev => ({ ...prev, ...next }))

  const ask = async (): Promise<void> => {
    if (changed && !blocked && !(await save({ script: value }))) return
    onAskCopilot('请帮我检查并优化这份脚本的标题、正文和画面提示词。')
  }

  return (
    <Flex vertical gap={10}>
      {blocked ? (
        <Alert type="info" showIcon title={blocked} />
      ) : (
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          边看画布分镜边调整脚本锚点；保存后生成新草稿版本。
        </Typography.Text>
      )}
      <Flex vertical gap={4}>
        <Typography.Text strong>任务标题</Typography.Text>
        <Input
          aria-label="脚本标题"
          value={value.title}
          disabled={Boolean(blocked) || saving}
          onChange={e => patch({ title: e.target.value })}
        />
      </Flex>
      <Flex vertical gap={4}>
        <Typography.Text strong>脚本正文</Typography.Text>
        <Input.TextArea
          aria-label="脚本正文"
          value={value.script}
          disabled={Boolean(blocked) || saving}
          autoSize={{ minRows: 5, maxRows: 10 }}
          onChange={e => patch({ script: e.target.value })}
        />
      </Flex>
      <Flex vertical gap={4}>
        <Typography.Text strong>全局画面提示词</Typography.Text>
        <Input.TextArea
          aria-label="全局画面提示词"
          value={value.videoPrompt}
          disabled={Boolean(blocked) || saving}
          autoSize={{ minRows: 3, maxRows: 6 }}
          onChange={e => patch({ videoPrompt: e.target.value })}
        />
      </Flex>
      <Flex vertical gap={4}>
        <Typography.Text strong>负面提示词</Typography.Text>
        <Input.TextArea
          aria-label="负面提示词"
          value={value.negativePrompt}
          disabled={Boolean(blocked) || saving}
          autoSize={{ minRows: 2, maxRows: 4 }}
          onChange={e => patch({ negativePrompt: e.target.value })}
        />
      </Flex>
      <Flex justify="space-between" align="center" gap={8} wrap>
        <Flex gap={6}>
          <Button
            size="small"
            icon={<RobotOutlined />}
            disabled={saving}
            onClick={() => void ask()}
          >
            让助手优化
          </Button>
          <Button
            size="small"
            type="link"
            disabled={saving || changed}
            onClick={() => openPanel({ view: 'script' })}
          >
            完整脚本页
          </Button>
        </Flex>
        <Button
          size="small"
          type="primary"
          loading={saving}
          disabled={!changed || Boolean(blocked)}
          onClick={() => void save({ script: value })}
        >
          保存草稿
        </Button>
      </Flex>
    </Flex>
  )
}

export function InspectorNodeTab({
  generation: g,
  target,
  onSelectSegment,
  onAskCopilot,
  onExpandSegmentModal,
}: Props): React.JSX.Element {
  const { data: refSet } = useReferenceImages(g.id)
  const { saving, save } = useCanvasDraftSave(g)
  const blocked = canvasEditBlock(g)
  const [edits, setEdits] = useState<Record<number, ShotText>>({})

  if (target.kind === 'script') {
    return <ScriptInspectorForm generation={g} onAskCopilot={onAskCopilot} />
  }

  const segments = buildCanvasSegments(g.shots, g.clipSplitMode)
  const position = segments.findIndex(item => item.key === target.segmentKey)
  const segment = segments[position] ?? segments[0]
  if (!segment) {
    return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="当前任务暂无可检视的分镜" />
  }

  const textOf = (index: number): ShotText => {
    const shot = g.shots[index]
    return edits[index] ?? { visual: shot?.visual ?? '', caption: shot?.caption ?? '' }
  }
  const changeShot = (index: number, patch: Partial<ShotText>): void =>
    setEdits(prev => ({ ...prev, [index]: { ...textOf(index), ...patch } }))

  const changes: ShotTextPatch[] = Object.entries(edits)
    .map(([index, text]) => ({ index: Number(index), ...text }))
    .filter(({ index, visual, caption }) => {
      const shot = g.shots[index]
      return Boolean(shot && (shot.visual !== visual || shot.caption !== caption))
    })

  const firstShot = segment.shots[0]
  const guideOptions = [
    { value: '__none__', label: '独立画面 · 重新起拍' },
    ...(position > 0
      ? [
          { value: VideoContinuation.TAIL, label: '连续运镜 · 上段末帧起拍' },
          { value: VideoContinuation.CONTEXT, label: '切换机位 · 上段末帧参考' },
        ]
      : []),
    ...(refSet?.references ?? []).map((img, i) => ({
      value: img.id,
      label: `指定关键帧 · R${i + 1} ${referenceImageLabel(img, i)}`,
    })),
  ]

  const updateGuide = (raw: string): void => {
    if (!firstShot) return
    const nextGuide: VideoShot['entryGuide'] | null = raw === '__none__' ? null : raw
    void save({
      ...(changes.length > 0 && { shots: changes }),
      shotGuides: [{ index: firstShot.index, entryGuide: nextGuide }],
    })
  }

  const askSegment = async (): Promise<void> => {
    if (changes.length && !blocked && !(await save({ shots: changes }))) return
    const shotNames = segment.shots.map(s => `第 ${s.index + 1} 镜`).join('、')
    onAskCopilot(`请帮我优化分段 ${segment.label}（${shotNames}）的字幕钩子与画面运镜描述。`)
  }

  return (
    <Flex vertical gap={10}>
      <Flex align="center" justify="space-between" gap={6} wrap>
        <Typography.Text strong>
          分段 {segment.label} · {formatClock(segment.startSec)}–{formatClock(segment.endSec)}
        </Typography.Text>
        <Flex gap={4}>
          <Button
            size="small"
            disabled={position <= 0}
            onClick={() => segments[position - 1] && onSelectSegment(segments[position - 1]!.key)}
          >
            上段
          </Button>
          <Button
            size="small"
            disabled={position < 0 || position >= segments.length - 1}
            onClick={() => segments[position + 1] && onSelectSegment(segments[position + 1]!.key)}
          >
            下段
          </Button>
          {onExpandSegmentModal && (
            <Button
              size="small"
              type="text"
              icon={<ExpandAltOutlined />}
              aria-label="在宽屏弹窗中编辑本段"
              onClick={() => onExpandSegmentModal(segment.key)}
            />
          )}
        </Flex>
      </Flex>

      {blocked && <Alert type="info" showIcon title={blocked} />}

      {firstShot && (
        <Flex vertical gap={4}>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            段首运镜衔接
          </Typography.Text>
          <Select
            size="small"
            aria-label="段首运镜衔接方式"
            value={segment.entryGuide ?? '__none__'}
            disabled={Boolean(blocked) || saving}
            options={guideOptions}
            onChange={updateGuide}
          />
        </Flex>
      )}

      {segment.shots.map(shot => {
        const text = textOf(shot.index)
        const focused = target.focusShotIndex === shot.index
        return (
          <Flex
            key={shot.index}
            vertical
            gap={6}
            className={
              'kf-segment-edit__shot' + (focused ? ' kf-segment-edit__shot--focused' : '')
            }
          >
            <Flex align="center" justify="space-between" gap={6}>
              <Typography.Text strong>
                Shot S{shot.index + 1} · {shot.startSec}–{shot.endSec}s
              </Typography.Text>
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                {Math.round((shot.endSec - shot.startSec) * 10) / 10}s
              </Typography.Text>
            </Flex>
            <Space.Compact style={{ width: '100%' }}>
              <span className="kf-input-prefix-tag">字幕</span>
              <Input
                aria-label={`镜头 ${shot.index + 1} 字幕`}
                placeholder="成片烧录字幕 / 口播词"
                value={text.caption}
                disabled={Boolean(blocked) || saving}
                onChange={e => changeShot(shot.index, { caption: e.target.value })}
              />
            </Space.Compact>
            <Input.TextArea
              aria-label={`镜头 ${shot.index + 1} 画面描述`}
              placeholder="生图与运镜描述（写到的参考图名称自动关联）"
              value={text.visual}
              disabled={Boolean(blocked) || saving}
              autoSize={{ minRows: 3, maxRows: 7 }}
              onChange={e => changeShot(shot.index, { visual: e.target.value })}
            />
            {!!shot.shot.resources?.length && (
              <Flex gap={4} wrap>
                {shot.shot.resources.map(resource => (
                  <Tag key={`${resource.kind}-${resource.name}`} variant="filled">
                    {RESOURCE_LABELS[resource.kind]}: {resource.name}
                  </Tag>
                ))}
              </Flex>
            )}
          </Flex>
        )
      })}

      <Flex justify="space-between" align="center" gap={8} wrap>
        <Button
          size="small"
          icon={<RobotOutlined />}
          disabled={saving}
          onClick={() => void askSegment()}
        >
          请助手优化本段
        </Button>
        <Button
          size="small"
          type="primary"
          loading={saving}
          disabled={!changes.length || Boolean(blocked)}
          onClick={() => void save({ shots: changes })}
        >
          {changes.length ? `保存 ${changes.length} 镜修改` : '保存草稿'}
        </Button>
      </Flex>
    </Flex>
  )
}
