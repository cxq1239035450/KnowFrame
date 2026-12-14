/**
 * @file 剪辑页的成片预览
 * @description 当前任务最新一次合成的成片：合成完成且是最新结果时直接展开预览，旧结果收起；提供发布这版成片的次按钮（主按钮「查看成片与发布」在页头）。预览不可用时引导到成片列表。
 */
import type { VideoGeneration } from '@knowframe/shared'
import { Alert, Button, Card, Collapse, Flex } from 'antd'
import { useNavigate } from 'react-router'
import { HelpTip } from '@/components/HelpTip'
import { VideoPlayer } from '@/components/VideoPlayer'
import { videoWorkflowUrl } from '../video-workflow'

interface Props {
  generation: VideoGeneration
  /** 合成完成，成片对应当前剪辑 */
  finished: boolean
  /** 有可剪辑的镜头时提醒：剪辑中的修改需要重新合成后才会发布 */
  editable: boolean
  onPublish: () => void
}

export function RenderResultCard({
  generation: g,
  finished,
  editable,
  onPublish,
}: Props): React.JSX.Element {
  const navigate = useNavigate()
  const player = g.videoUrl ? (
    <VideoPlayer src={g.videoUrl} />
  ) : (
    <Alert
      type="warning"
      title="成片预览暂不可用，请到成片列表查看。"
      action={
        <Button onClick={() => void navigate(videoWorkflowUrl('publish', g.id))}>成片列表</Button>
      }
    />
  )
  const help = editable ? (
    <HelpTip title="发布使用这版成片。剪辑中的修改需要先重新合成，才会出现在发布的视频中。" />
  ) : undefined

  if (finished)
    return (
      <Card
        size="small"
        title={
          <Flex gap={6} align="center">
            成片已就绪
            {help}
          </Flex>
        }
        extra={
          <Button size="small" onClick={onPublish}>
            发布这版成片
          </Button>
        }
      >
        {player}
      </Card>
    )
  return (
    <Collapse
      size="small"
      destroyOnHidden
      items={[
        {
          key: 'result',
          label: (
            <Flex gap={6} align="center">
              预览上次合成的成片
              {help}
            </Flex>
          ),
          extra: (
            <Button
              type="link"
              size="small"
              onClick={event => {
                event.stopPropagation()
                onPublish()
              }}
            >
              发布已合成版本
            </Button>
          ),
          children: player,
        },
      ]}
    />
  )
}
