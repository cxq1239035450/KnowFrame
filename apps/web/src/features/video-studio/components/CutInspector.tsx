/**
 * @file 相邻片段画面对照
 * @description 使用当前选中的两个素材按可见时长定位切点。只在打开时加载，检查亮度变化和素材版本，不提交外部分析。
 */
import { Alert, Button, Flex, Modal, Select, Typography } from 'antd'
import { useState } from 'react'
import { cutWarnings } from '../continuity'
import type { SourceSlot } from '../video-edit'

function Frame({
  url,
  at,
  onSample,
}: {
  url: string
  at: number
  onSample: (sample: Uint8ClampedArray | null) => void
}): React.JSX.Element {
  const [failed, setFailed] = useState(false)
  if (failed) return <Typography.Text type="danger">素材加载失败，请刷新</Typography.Text>
  return (
    <video
      playsInline
      muted
      preload="auto"
      style={{ width: '100%', background: '#101826', display: 'block' }}
      src={url}
      onError={() => setFailed(true)}
      onLoadedMetadata={({ currentTarget: video }) => {
        video.currentTime = Math.max(0, Math.min(video.duration, at) - 0.015)
      }}
      onSeeked={({ currentTarget: video }) => {
        try {
          const canvas = document.createElement('canvas')
          canvas.width = 64
          canvas.height = 36
          const ctx = canvas.getContext('2d')
          if (!ctx) return onSample(null)
          ctx.drawImage(video, 0, 0, 64, 36)
          onSample(ctx.getImageData(0, 0, 64, 36).data)
        } catch {
          onSample(null)
        }
      }}
    />
  )
}

function Pair({
  left,
  right,
  end,
}: {
  left: string
  right: string
  end: number
}): React.JSX.Element {
  const [a, setA] = useState<Uint8ClampedArray | null>()
  const [b, setB] = useState<Uint8ClampedArray | null>()
  const warnings = a && b ? cutWarnings(a, b) : []
  return (
    <>
      <div style={{ display: 'grid', gap: 10, gridTemplateColumns: '1fr 1fr' }}>
        <div>
          前段末帧
          <Frame url={left} at={end} onSample={setA} />
        </div>
        <div>
          后段首帧
          <Frame url={right} at={0.016} onSample={setB} />
        </div>
      </div>
      {warnings.length > 0 ? (
        <Alert type="warning" showIcon title={warnings.join(' · ')} />
      ) : (
        <Typography.Text type="secondary">
          {a && b
            ? '未发现明显黑场或亮度突变。'
            : a === null || b === null
              ? '当前媒体不允许读取像素，请目视核对。'
              : '正在读取画面…'}{' '}
          请核对主体、机位、动作和场景。
        </Typography.Text>
      )}
    </>
  )
}
export function CutInspector({
  slots,
  ids,
  seek,
}: {
  slots: SourceSlot[]
  ids: string[]
  seek: (at: number) => void
}): React.JSX.Element | null {
  const [index, open] = useState(0)
  if (slots.length < 2) return null
  const previous = slots[index - 1],
    current = slots[index]
  const a = previous?.versions.find(v => v.id === ids[index - 1])
  const b = current?.versions.find(v => v.id === ids[index])
  return (
    <>
      <Button onClick={() => open(1)}>对照切点画面</Button>
      <Modal
        title="切点检查"
        open={!!index}
        width={920}
        destroyOnHidden
        footer={null}
        onCancel={() => open(0)}
      >
        <Flex vertical gap={14}>
          <Flex wrap gap={10}>
            <Select
              aria-label="切点时间"
              style={{ minWidth: 210 }}
              value={index}
              onChange={open}
              options={slots.slice(1).map((slot, i) => ({
                value: i + 1,
                label: slot.startSec + ' 秒 · 第 ' + (i + 1) + ' → ' + (i + 2) + ' 段',
              }))}
            />
            {current && (
              <Button
                onClick={() => {
                  seek(Math.max(0, current.startSec - 0.8))
                  open(0)
                }}
              >
                定位到切点前
              </Button>
            )}
          </Flex>
          {b?.previousClipId && b.previousClipId !== a?.id && (
            <Alert type="warning" title="后段生成使用了另一个前段版本，请核对衔接。" />
          )}
          {a?.mediaUrl && b?.mediaUrl && previous ? (
            <Pair
              key={a.id + b.id}
              left={a.mediaUrl}
              right={b.mediaUrl}
              end={previous.endSec - previous.startSec}
            />
          ) : (
            <Alert type="info" title="请先选择前后段素材" />
          )}
        </Flex>
      </Modal>
    </>
  )
}
