/**
 * @file 样例视频提示
 * @description 分析用的是模拟下载的样例视频（服务端没有配置真实下载）时给出警告：视频与链接内容无关、结果不可参考，并说明切换到真实下载后重新分析会重新下载；视频分析详情与爆款内容拆解共用。
 */
import type { VideoAnalysis } from '@knowframe/shared'
import { Alert } from 'antd'

export function SimulatedMediaAlert({
  analysis,
}: {
  analysis: Pick<VideoAnalysis, 'mediaSimulated'>
}): React.JSX.Element | null {
  if (!analysis.mediaSimulated) return null
  return (
    <Alert
      type="warning"
      showIcon
      title="这是模拟下载的样例视频，与链接中的视频无关，分析结果不可参考"
      description="服务端配置 VIDEO_DOWNLOAD_PROVIDER=ytdlp 并重启后，点击“重新分析”会重新下载链接中的视频。"
    />
  )
}
