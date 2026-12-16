/**
 * @file 镜头制作任务面板
 * @description 统一展示脚本准备、执行进度及异常恢复，同一时间只显示一条最重要的提示（失败 > 中断 > 进度 > 服务不可用）。没有可编辑脚本时引导回脚本创作，已选任务继续原步骤。
 */
import { VideoGenerationStatus, type VideoGeneration } from '@knowframe/shared'
import { Alert, Button, Flex, Result, Skeleton } from 'antd'
import { NoticeAlert } from '@/components/NoticeAlert'
import { getErrorMessage } from '@/lib/request'
import { useVideoStudioMeta } from '../api/video-studio.api'
import { getFailureText, getProgressText, hasGeneratedScript } from '../generation-status'
import { useElapsedSeconds } from '../hooks/useElapsedSeconds'
import type { ProductionStage } from '../production-stage'
import { GenerationEditor } from './GenerationEditor'
import '../production.css'

interface ProductionVideoPanelProps {
  generation: VideoGeneration
  /** 打开时直接进入的环节，缺省按任务状态选择 */
  initialStage?: ProductionStage
  onEdit: () => void
  onBackToScript: (generationId: string) => void
}

export function ProductionVideoPanel({
  generation: g,
  initialStage,
  onEdit,
  onBackToScript,
}: ProductionVideoPanelProps): React.JSX.Element {
  const { data: meta, isLoading, error, refetch } = useVideoStudioMeta()
  const waited = useElapsedSeconds(g.updatedAt, g.running)
  const progress = getProgressText(g, meta, waited)
  const failure = getFailureText(g)
  if (!hasGeneratedScript(g))
    return (
      <Result
        status={failure ? 'warning' : 'info'}
        title={progress || (failure ? '脚本生成未完成' : '需要先生成脚本')}
        subTitle={failure || '完成脚本后，可在这里确认素材、编辑分镜并生成镜头。'}
        extra={
          <Button type="primary" onClick={() => onBackToScript(g.id)}>
            返回脚本创作
          </Button>
        }
      />
    )
  if (isLoading) return <Skeleton active />
  if (!meta)
    return (
      <Alert
        type="error"
        showIcon
        title={getErrorMessage(error)}
        action={<Button onClick={() => void refetch()}>重试</Button>}
      />
    )
  return (
    <Flex vertical gap={12}>
      <NoticeAlert
        items={[
          failure && { kind: 'failure', title: failure },
          progress && { kind: g.interrupted ? 'interrupted' : 'progress', title: progress },
          !meta.clipEngine && {
            kind: 'notice',
            title: '视频生成服务暂不可用，请联系管理员。',
            help: '可以先编辑分镜或查看历史镜头。管理员需要在服务端配置阿里云百炼或 ComfyUI，重启服务后点「重新检测」。',
            action: <Button onClick={() => void refetch()}>重新检测</Button>,
          },
        ]}
      />
      <GenerationEditor
        key={[g.id, g.attempt, g.status === VideoGenerationStatus.SCRIPTING].join('|')}
        generation={g}
        clipEngine={meta.clipEngine}
        initialStage={initialStage}
        onEdit={onEdit}
      />
    </Flex>
  )
}
