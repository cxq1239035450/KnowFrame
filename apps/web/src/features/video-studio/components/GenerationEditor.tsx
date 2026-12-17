/**
 * @file 镜头制作工作区
 * @description 组合经典制作模式的脚本设置变更提示、创作助手差异审阅与撤销条、五步阶段页签（GenerationStageTabs）、侧栏创作助手抽屉及确认生成计划弹窗；草稿状态与门禁计算统一由 useGenerationEditorModel 管理。
 */
import type { VideoGeneration, VideoStudioMeta } from '@knowframe/shared'
import { Flex, Grid } from 'antd'
import { useState } from 'react'
import { useGenerationEditorModel } from '../hooks/useGenerationEditorModel'
import type { ProductionStage } from '../production-stage'
import { ClipPlanModal } from './ClipPlanModal'
import { DraftCopilotDrawer } from './DraftCopilotDrawer'
import { GenerationStageTabs } from './GenerationStageTabs'
import { ProposalAppliedNotice } from './ProposalAppliedNotice'
import { ProposalReview } from './ProposalReview'
import { ScriptSettingsAlert } from './ScriptSettingsAlert'

/** 与创作助手抽屉宽度一致 */
const COPILOT_WIDTH = 460

interface Props {
  generation: VideoGeneration
  clipEngine: VideoStudioMeta['clipEngine']
  /** 打开时直接进入的环节（生成工作台按入口指定），缺省按任务状态选择 */
  initialStage?: ProductionStage
  onEdit: () => void
}

export function GenerationEditor({
  generation: g,
  clipEngine,
  initialStage,
  onEdit,
}: Props): React.JSX.Element {
  const model = useGenerationEditorModel({ generation: g, clipEngine, initialStage })
  const {
    draft,
    move,
    refs,
    tracking,
    hasFirstFrame,
    body,
    renderGuardIssue,
    contentModified,
    drafts,
    locked,
    saveBlockedReason,
    proposals,
  } = model
  const { spec, modes, audio } = draft.value
  const [preview, setPreview] = useState(false)
  const [copilotOpen, setCopilotOpen] = useState(false)
  // 宽屏时助手与分镜并排；窄屏抽屉会挡住差异审阅，进入审阅时收起抽屉
  const sideBySide = Boolean(Grid.useBreakpoint().xl)

  return (
    <Flex
      vertical
      gap={12}
      className="video-generation-editor"
      style={copilotOpen && sideBySide ? { marginInlineEnd: COPILOT_WIDTH } : undefined}
    >
      {proposals.lastApplied && (
        <ProposalAppliedNotice
          applied={proposals.lastApplied}
          undoing={proposals.undoing}
          locked={locked}
          onUndo={() => void proposals.undo()}
          onClose={proposals.clearApplied}
        />
      )}
      {proposals.reviewing && (
        <ProposalReview generation={g} target={proposals.reviewing} actions={proposals} />
      )}
      {refs.data && (
        <ScriptSettingsAlert
          generation={g}
          current={{
            clipAudio: audio,
            captionsEnabled: g.captionsEnabled,
            clipSplitMode: modes.splitMode,
            clipGuideMode: modes.guideMode,
            clipModel: spec.model,
            hasFirstFrame,
          }}
          defaultModel={clipEngine?.defaultModel}
          blockedReason={
            draft.modified ? '还有未保存的修改，请先保存草稿；重写按已保存的设置进行' : undefined
          }
        />
      )}
      <GenerationStageTabs
        generation={g}
        clipEngine={clipEngine}
        model={model}
        hidden={Boolean(proposals.reviewing)}
        onOpenCopilot={() => setCopilotOpen(true)}
        onOpenPreview={() => setPreview(true)}
        onEdit={onEdit}
      />
      <DraftCopilotDrawer
        generation={g}
        open={copilotOpen}
        onClose={() => setCopilotOpen(false)}
        modified={contentModified}
        saveBlockedReason={saveBlockedReason}
        onSave={drafts.save}
        proposals={{
          ...proposals,
          open: async ref => {
            const opened = await proposals.open(ref)
            if (opened && !sideBySide) setCopilotOpen(false)
            return opened
          },
        }}
      />
      {preview && body && !renderGuardIssue && !locked && (
        <ClipPlanModal
          generation={g}
          body={body}
          outstanding={tracking.outstanding}
          onClose={() => setPreview(false)}
          onSubmitted={() => {
            draft.discard()
            setPreview(false)
            move('results')
          }}
        />
      )}
    </Flex>
  )
}
