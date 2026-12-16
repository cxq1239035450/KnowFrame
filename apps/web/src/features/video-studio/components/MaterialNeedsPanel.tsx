/**
 * @file 素材拓展面板
 * @description 生成视频页“素材拓展”环节（核对分镜之后、送审之前，可跳过）的面板：由审核素材建议转换而来的草稿或请 Agent 按脚本分析需要补充的画面参考图，用户编辑、删除或手动新增后确认生成，由本机 Agent 逐张生成；完成的图片标注为 AI 生成并加入参考图、绑定到目标镜头，可存入素材库。需实拍的镜头不能选为目标，AI 图不能补充待补充的事实。不影响素材确认与生成流程的门槛。
 */
import { type VideoGeneration } from '@knowframe/shared'
import { App, Button, Card, Flex, Skeleton, Tooltip, Typography } from 'antd'
import { HelpTip } from '@/components/HelpTip'
import { NoticeAlert } from '@/components/NoticeAlert'
import { getErrorMessage } from '@/lib/request'
import { useMaterialNeeds, useProposeMaterialNeeds } from '../api/material-needs.api'
import { useReferenceImages } from '../api/reference-images.api'
import { editableSignature, isEditableNeed, type MaterialNeedRow } from '../material-needs'
import { MaterialNeedEditor } from './MaterialNeedEditor'
import { MaterialNeedResults } from './MaterialNeedResults'

interface MaterialNeedsPanelProps {
  generation: VideoGeneration
  locked: boolean
  /** 分镜有未送审的本地修改：生成完成后的绑定不会同步到当前草稿 */
  draftModified: boolean
  /** 由审核建议转换来的草稿；id 变化时追加到编辑区 */
  incoming?: { id: number; rows: MaterialNeedRow[] }
}

const HELP =
  '可以让 Agent 阅读分镜，也可以在审核后把素材建议“转为素材需求”，补充哪些镜头需要 AI 画面参考图（场景、道具、氛围等）。确认后由本机 Agent 逐张生成，每张可能需要几分钟；生成期间不能送审，审核后再生成会使审核失效。标注【需实拍素材】的镜头不会使用 AI 图；[待补充：…] 处缺的是真实资料，AI 图不能代替。'

export function MaterialNeedsPanel({
  generation: g,
  locked,
  draftModified,
  incoming,
}: MaterialNeedsPanelProps): React.JSX.Element {
  const { message } = App.useApp()
  const needs = useMaterialNeeds(g.id)
  const refs = useReferenceImages(g.id)
  const propose = useProposeMaterialNeeds()
  const set = needs.data
  const hasScript = g.shots.length > 0 && !g.running
  const proposing = Boolean(set?.proposing) || propose.isPending
  const hasEditable = Boolean(set?.items.some(isEditableNeed))

  const startProposal = (): void =>
    propose.mutate(
      { generationId: g.id, body: {} },
      { onError: error => void message.error(getErrorMessage(error)) },
    )

  const title = (
    <Flex gap={6} align="center">
      <span>素材拓展（可选）</span>
      <HelpTip title={HELP} />
    </Flex>
  )
  const extra = (
    <Tooltip title={hasScript ? undefined : '脚本生成完成后才能分析'}>
      <Button
        size="small"
        loading={proposing}
        disabled={!hasScript || !set}
        onClick={startProposal}
      >
        {hasEditable ? '重新分析' : '让 Agent 分析'}
      </Button>
    </Tooltip>
  )

  return (
    <Card size="small" title={title} extra={extra}>
      <Flex vertical gap={12}>
        <NoticeAlert
          items={[
            needs.error && {
              kind: 'error',
              title: getErrorMessage(needs.error),
              action: (
                <Button size="small" onClick={() => void needs.refetch()}>
                  重试
                </Button>
              ),
            },
            set?.proposalError && {
              kind: 'failure',
              title: `上次分析未完成：${set.proposalError}`,
            },
            set?.proposing && {
              kind: 'progress',
              title: 'Agent 正在按分镜分析需要的画面参考图…',
              help: '分析完成后会替换未生成的 Agent 建议；手动新增与已生成的项保留。',
            },
            draftModified &&
              Boolean(set?.items.length) && {
                kind: 'notice',
                title: '分镜有未送审的修改，生成完成的参考图不会自动绑定到当前草稿',
                help: '可在分镜中手动引用新参考图的名称，或撤销修改后自动同步绑定。',
              },
          ]}
        />
        {needs.isLoading ? (
          <Skeleton active paragraph={{ rows: 2 }} />
        ) : set ? (
          <>
            <MaterialNeedResults
              set={set}
              references={refs.data?.references ?? []}
              shotCount={g.shots.length}
              locked={locked || g.running}
              reviewCurrent={Boolean(g.productionReviewCurrent)}
            />
            <MaterialNeedEditor
              reviewCurrent={Boolean(g.productionReviewCurrent)}
              key={editableSignature(set)}
              generationId={g.id}
              shots={g.shots}
              set={set}
              referenceCount={refs.data?.references.length ?? 0}
              locked={locked || g.running}
              proposing={proposing}
              incoming={incoming}
            />
          </>
        ) : (
          !needs.error && (
            <Typography.Text type="secondary">暂时无法读取素材拓展清单。</Typography.Text>
          )
        )}
      </Flex>
    </Card>
  )
}
