/**
 * @file 退出生成工作台按钮
 * @description 生成工作台全屏打开、没有侧栏与顶部栏，此按钮是离开的固定入口：有任务时回到该任务的视频生成页，否则回到视频生成页。
 */
import { FullscreenExitOutlined } from '@ant-design/icons'
import { Button } from 'antd'
import { useNavigate } from 'react-router'
import { videoWorkflowUrl } from '../video-workflow'

export function CanvasExitButton({ generationId }: { generationId?: string }): React.JSX.Element {
  const navigate = useNavigate()
  return (
    <Button
      className="kf-canvas-exit"
      aria-label="退出工作台"
      icon={<FullscreenExitOutlined />}
      onClick={() => void navigate(videoWorkflowUrl('clips', generationId))}
    >
      退出工作台
    </Button>
  )
}
