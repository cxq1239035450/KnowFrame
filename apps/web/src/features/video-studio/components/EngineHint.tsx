/**
 * @file 生成引擎说明
 * @description 展示后端当前配置的脚本引擎与渲染引擎，提示生成大致耗时；渲染方式由后端配置决定，页面不可切换。
 */
import { Typography } from 'antd'
import { getErrorMessage } from '@/lib/request'
import { useVideoStudioMeta } from '../api/video-studio.api'

export function EngineHint(): React.JSX.Element {
  const { data, isLoading, error } = useVideoStudioMeta()
  let content: string
  if (isLoading) content = '正在读取生成引擎信息…'
  else if (error || !data) content = `读取生成引擎信息失败：${getErrorMessage(error)}`
  else {
    content = `脚本与提示词由 ${data.scriptEngine.label} 生成，通常需要 30–90 秒；视频渲染方式：${data.renderEngine.label}（由服务端配置）。`
  }
  return (
    <Typography.Paragraph type={error ? 'danger' : 'secondary'} style={{ fontSize: 12 }}>
      {content}
    </Typography.Paragraph>
  )
}
