/**
 * @file 分镜编辑区
 * @description 将时间轴和画面调整置于主要位置。脚本与提示词可以展开修改，镜头生成参数随草稿保留。首帧起拍时第 1 段不使用参考图：切换到首帧起拍且第 1 段已有绑定时提示并可一键解除。
 */
import {
  VideoClipGuideMode,
  VideoClipSplitMode,
  videoClipSegments,
  type VideoGeneration,
  type VideoReferenceImage,
} from '@knowframe/shared'
import { App, Button, Card, Collapse, Flex, Form, Popconfirm, Typography } from 'antd'
import {
  clearShotResources,
  describeFirstSegmentBindings,
  firstSegmentBindings,
  FIRST_SEGMENT_REFERENCE_BLOCKED,
} from '../first-frame-guard'
import type { ProductionDraft } from '../production-draft'
import { chainShots, validateShots, type ScriptDraft } from '../shots'
import type { ClipModes } from '../video-clips'
import { ClipGenerationOptions } from './ClipGenerationOptions'
import { FirstSegmentBindingAlert } from './FirstSegmentBindingAlert'
import { ScriptPromptFields } from './ScriptPromptFields'
import { GlobalDirection } from './GlobalDirection'
import { SegmentGuides } from './SegmentGuides'
import { ShotTable } from './ShotTable'

interface Props {
  value: ProductionDraft
  generation: VideoGeneration
  references: VideoReferenceImage[]
  uploading: boolean
  changed: boolean
  disabled: boolean
  available: boolean
  hasFirstFrame: boolean
  hasProductSheet?: boolean
  onChange: (patch: Partial<ProductionDraft>) => void
  onReset: () => void
}

export function ProductionStoryboard({
  generation,
  references,
  uploading,
  value,
  changed,
  disabled,
  available,
  hasFirstFrame,
  hasProductSheet,
  onChange,
  onReset,
}: Props): React.JSX.Element {
  const { modal } = App.useApp()
  const [form] = Form.useForm<ScriptDraft>()
  const shots = chainShots(value.shots, generation.durationSec)
  const segments = validateShots(shots, generation.durationSec)
    ? []
    : videoClipSegments(shots, value.modes.splitMode)
  const firstFrameMode = value.modes.guideMode === VideoClipGuideMode.FIRST_FRAME
  const bindings =
    firstFrameMode && segments.length ? firstSegmentBindings(shots, value.modes.splitMode) : []
  const unbind = (draftShots: ProductionDraft['shots'], modes: ClipModes): void => {
    const indices = segments.length
      ? firstSegmentBindings(chainShots(draftShots, generation.durationSec), modes.splitMode).map(
          b => b.shotIndex,
        )
      : []
    onChange({ modes, shots: clearShotResources(draftShots, indices) })
  }
  const changeModes = (modes: ClipModes): void => {
    const draftShots =
      modes.splitMode === VideoClipSplitMode.SINGLE
        ? value.shots.map(({ entryGuide: _guide, ...shot }) => shot)
        : value.shots
    onChange({ modes, ...(draftShots !== value.shots && { shots: draftShots }) })
    const switching = modes.guideMode === VideoClipGuideMode.FIRST_FRAME && !firstFrameMode
    const next =
      switching && segments.length
        ? firstSegmentBindings(chainShots(draftShots, generation.durationSec), modes.splitMode)
        : []
    if (!next.length) return
    modal.confirm({
      title: '第 1 段已绑定参考图',
      content: `${FIRST_SEGMENT_REFERENCE_BLOCKED}已绑定：${describeFirstSegmentBindings(next)}。`,
      okText: '解除第 1 段绑定',
      cancelText: '暂时保留',
      onOk: () => unbind(draftShots, modes),
    })
  }
  return (
    <div className="video-story-grid">
      <Card
        size="small"
        title={`分镜 · ${value.shots.length} 镜 / ${generation.durationSec} 秒`}
        extra={
          <Popconfirm
            title="恢复服务器上的分镜、脚本和参数？"
            description="本次尚未送审的调整将清空。"
            onConfirm={onReset}
          >
            <Button type="text" size="small" disabled={disabled || !changed}>
              恢复原稿
            </Button>
          </Popconfirm>
        }
      >
        <Flex vertical gap={12}>
          <Typography.Text type="secondary">
            调整结束时间后，下一镜会自动衔接。进入大屏编辑，选中文字即可关联人物、道具和场景图片。
          </Typography.Text>
          <GlobalDirection
            prompt={value.script.videoPrompt}
            disabled={disabled}
            onApply={videoPrompt => {
              form.setFieldValue('videoPrompt', videoPrompt)
              onChange({ script: { ...value.script, videoPrompt } })
            }}
          />
          <ShotTable
            generationId={generation.id}
            references={references}
            uploading={uploading}
            firstFrameOnly={firstFrameMode}
            hasProductSheet={hasProductSheet}
            splitMode={value.modes.splitMode}
            segments={segments}
            shots={value.shots}
            durationSec={generation.durationSec}
            disabled={disabled}
            onChange={shots => onChange({ shots })}
          />
          <Collapse
            size="small"
            defaultActiveKey={
              !value.script.script.trim() ||
              !value.script.title.trim() ||
              !value.script.videoPrompt.trim()
                ? ['script']
                : []
            }
            items={[
              {
                key: 'script',
                label: '标题、脚本与提示词',
                children: (
                  <Form<ScriptDraft>
                    form={form}
                    layout="vertical"
                    disabled={disabled}
                    initialValues={value.script}
                    onValuesChange={(_, script: ScriptDraft) => onChange({ script })}
                  >
                    <ScriptPromptFields />
                  </Form>
                ),
              },
            ]}
          />
        </Flex>
      </Card>
      <Card size="small">
        <ClipGenerationOptions
          available={available}
          shots={shots}
          segments={segments}
          disabled={disabled}
          spec={value.spec}
          modes={value.modes}
          audio={value.audio}
          hasFirstFrame={hasFirstFrame}
          onSpecChange={spec => onChange({ spec })}
          onModesChange={changeModes}
          onAudioChange={audio => onChange({ audio })}
        />
        <FirstSegmentBindingAlert
          bindings={bindings}
          disabled={disabled}
          onClear={() => unbind(value.shots, value.modes)}
        />
        <SegmentGuides
          shots={value.shots}
          segments={segments}
          references={references}
          disabled={disabled}
          onChange={shots => onChange({ shots })}
        />
      </Card>
    </div>
  )
}
