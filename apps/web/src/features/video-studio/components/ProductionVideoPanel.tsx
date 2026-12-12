/**
 * @file 生成视频面板
 * @description 展示镜头生成进度，提交素材任务并引导用户前往视频剪辑。
 */
import { VideoGenerationStatus, type VideoGeneration } from '@knowframe/shared'
import { Alert, Button, Card, Flex, Result } from 'antd'
import { useVideoStudioMeta } from '../api/video-studio.api'
import {
  getFailureText,
  getGenerationActions,
  getProgressText,
  hasGeneratedScript,
} from '../generation-status'
import { useElapsedSeconds } from '../hooks/useElapsedSeconds'
import { GenerationEditor } from './GenerationEditor'

interface ProductionVideoPanelProps {
  generation: VideoGeneration
  onEdit: () => void
  onBackToScript: (generationId: string) => void
}

export function ProductionVideoPanel({
  generation,
  onEdit,
  onBackToScript,
}: ProductionVideoPanelProps): React.JSX.Element {
  const { data: meta } = useVideoStudioMeta()
  const waited = useElapsedSeconds(generation.updatedAt, generation.running)
  const actions = getGenerationActions(generation)
  const progress = getProgressText(generation, meta, waited)
  const failure = getFailureText(generation)
  const ready = Boolean(generation.edit || generation.renderId) && !generation.running

  if (!hasGeneratedScript(generation)) {
    return (
      <Card title="3. 生成镜头素材" size="small">
        <Result
          status="info"
          title={generation.running ? '脚本生成中' : '这条任务还没有脚本'}
          subTitle="脚本在视频工作室生成，完成后回到这里确认三视图设定图并生成视频。"
          extra={<Button onClick={() => onBackToScript(generation.id)}>去视频工作室</Button>}
        />
      </Card>
    )
  }

  return (
    <Card
      title="3. 编辑分镜与生成镜头"
      size="small"
      extra={
        <Button
          type="link"
          onClick={() => document.getElementById('production-review')?.scrollIntoView()}
        >
          查看生成前审核
        </Button>
      }
    >
      <Flex vertical gap={12}>
        {progress && (
          <Alert type={generation.interrupted ? 'warning' : 'info'} showIcon title={progress} />
        )}
        {failure && <Alert type="error" showIcon title={failure} />}
        {ready && (
          <Alert
            type="success"
            showIcon
            title="可使用已有镜头进行剪辑"
            action={
              <Button type="primary" onClick={onEdit}>
                去视频剪辑
              </Button>
            }
          />
        )}
        <GenerationEditor
          key={`${generation.id}|${generation.attempt}|${generation.status === VideoGenerationStatus.SCRIPTING}|${Boolean(meta)}`}
          generation={generation}
          actions={actions}
          clipEngine={meta ? (meta.clipEngine ?? null) : undefined}
          viewsConfirmed={generation.productViewsConfirmed}
        />
      </Flex>
    </Card>
  )
}
