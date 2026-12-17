/**
 * @file 脚本优化确认弹窗
 * @description 用户确认建议文本与分镜范围后提交单项优化，请求带上所选建议的键，由服务端在同一次提交中标为已处理。完整重写单独提交，任何操作都不启动视频生成。
 */
import {
  VIDEO_MAX_REVISION_NOTE,
  VIDEO_MAX_TARGETED_REVISION_NOTE,
  type VideoGeneration,
  VideoRevisionTarget,
  VideoClipSplitMode,
} from '@knowframe/shared'
import { App, Checkbox, Flex, Input, Modal, Typography } from 'antd'
import { useState } from 'react'
import { getErrorMessage } from '@/lib/request'
import { useRegenerateVideoScript, useVideoRevision } from '../api/video-studio.api'
import {
  REVIEW_GROUPS,
  revisionScope,
  type ScriptSuggestion,
  suggestionText,
} from '../script-review'
import { buildRegenerateRequest, formatSec } from '../shots'

interface Props {
  generation: VideoGeneration
  suggestions: ScriptSuggestion[]
  target: VideoRevisionTarget | 'rewrite'
  disabled: boolean
  onClose: () => void
}

const SCOPE = {
  [VideoRevisionTarget.SCRIPT]:
    '可改标题、剧本、所选镜头的字幕和发布文案。画面、运镜与时间轴保持不变。',
  [VideoRevisionTarget.CAMERA]:
    '只改所选镜头的画面描述及视频正向、负向提示词。剧本、字幕与时间轴保持不变。',
  rewrite: '将重新生成整份脚本、分镜和提示词，并重新审核。留空时按原始要求重写。',
}

export function ScriptRevisionModal({
  generation,
  suggestions,
  target,
  disabled,
  onClose,
}: Props): React.JSX.Element {
  const { message } = App.useApp()
  const regenerate = useRegenerateVideoScript()
  const revise = useVideoRevision()
  const { shots, id, attempt } = generation
  const reviewedAt = generation.scriptReview.scorecard?.reviewedAt
  const scope = revisionScope(suggestions, shots.length)
  const [shotNumbers, setShotNumbers] = useState(scope.shotNumbers)
  const [draft, setDraft] = useState(() => suggestions.map(suggestionText).join('\n'))
  const revisionNote = draft.trim()
  const full = target === 'rewrite'
  const limit = full ? VIDEO_MAX_REVISION_NOTE : VIDEO_MAX_TARGETED_REVISION_NOTE
  const tooLong = revisionNote.length > limit
  const pending = regenerate.isPending || revise.isPending
  const blocked =
    disabled || tooLong || pending || (!full && (!shotNumbers.length || !revisionNote))

  const submit = async (): Promise<void> => {
    if (blocked) return
    try {
      if (full) {
        await regenerate.mutateAsync({
          id,
          body: { ...buildRegenerateRequest(draft, true), attempt },
        })
        message.success('正在重写整份脚本，完成后将自动审核')
      } else {
        if (!reviewedAt) return
        await revise.mutateAsync({
          id,
          body: {
            target,
            attempt,
            reviewedAt,
            shotNumbers,
            revisionNote,
            suggestionKeys: suggestions.map(item => item.key),
          },
        })
        message.success(`已提交${REVIEW_GROUPS[target]}，完成后可继续处理其他建议`)
      }
      onClose()
    } catch (error) {
      message.error(`提交失败，${getErrorMessage(error)}`)
    }
  }

  return (
    <Modal
      open
      title={full ? '完整重写脚本' : REVIEW_GROUPS[target]}
      onCancel={pending ? undefined : onClose}
      cancelButtonProps={{ disabled: pending }}
      closable={!pending}
      onOk={submit}
      okText={full ? '确认完整重写' : '确认优化'}
      cancelText="取消"
      confirmLoading={pending}
      okButtonProps={{ disabled: blocked }}
    >
      <Flex vertical gap={10}>
        <Typography.Text>{SCOPE[target]}</Typography.Text>
        {generation.edit &&
          generation.clipSplitMode === VideoClipSplitMode.SMART &&
          target === VideoRevisionTarget.CAMERA && (
            <Typography.Text type="warning">
              如果优化后分组边界改变，已有剪辑的素材选择和字幕轨将重置。上次合成的成片仍可查看。
            </Typography.Text>
          )}
        {!full && (
          <>
            <Flex align="center" justify="space-between">
              <Typography.Text strong>
                分镜范围（已选 {shotNumbers.length}/{shots.length}）
              </Typography.Text>
              <Checkbox
                checked={shotNumbers.length === shots.length}
                indeterminate={shotNumbers.length > 0 && shotNumbers.length < shots.length}
                onChange={e => setShotNumbers(e.target.checked ? shots.map((_, i) => i + 1) : [])}
                disabled={pending}
              >
                全选
              </Checkbox>
            </Flex>
            {scope.hint && <Typography.Text type="secondary">{scope.hint}</Typography.Text>}
            <Checkbox.Group<number>
              value={shotNumbers}
              onChange={setShotNumbers}
              disabled={pending}
              style={{ gap: 8 }}
              options={shots.map((shot, i) => ({
                label: `第 ${i + 1} 镜（${formatSec(shot.startSec)}–${formatSec(shot.endSec)}）`,
                value: i + 1,
              }))}
            />
            {!shotNumbers.length && (
              <Typography.Text type="danger">请至少选择一个镜头。</Typography.Text>
            )}
          </>
        )}
        <Flex justify="space-between" wrap>
          <Typography.Text strong>修改意见{full && '（可选）'}</Typography.Text>
          <Typography.Text type={tooLong ? 'danger' : 'secondary'}>
            {tooLong ? '请精简修改意见，' : ''}
            {revisionNote.length}/{limit}
          </Typography.Text>
        </Flex>
        <Input.TextArea
          value={draft}
          aria-label="修改意见"
          placeholder={
            target === VideoRevisionTarget.CAMERA
              ? '例如，先平移至铭牌，再缓慢推近。'
              : '可在这里补充修改要求或产品事实。'
          }
          autoSize={{ minRows: 4, maxRows: 9 }}
          onChange={event => setDraft(event.target.value)}
          disabled={pending}
          status={tooLong ? 'error' : undefined}
        />
      </Flex>
    </Modal>
  )
}
