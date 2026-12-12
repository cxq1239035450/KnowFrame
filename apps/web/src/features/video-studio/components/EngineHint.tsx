/**
 * @file 生成耗时说明
 * @description 说明脚本生成耗时与服务端配置的脚本引擎。
 */
import { InfoCircleOutlined } from '@ant-design/icons'
import { Tooltip, Typography } from 'antd'
import { getErrorMessage } from '@/lib/request'
import { useVideoStudioMeta } from '../api/video-studio.api'

export function EngineHint(): React.JSX.Element {
  const { data, error } = useVideoStudioMeta()
  const engines = data
    ? `脚本与提示词：${data.scriptEngine.label}（由服务端配置）`
    : `读取生成引擎信息失败：${getErrorMessage(error)}`
  return (
    <Typography.Paragraph type="secondary" style={{ fontSize: 12, margin: 0 }}>
      生成脚本通常需要 30–90 秒。
      {(data || error) && (
        <Tooltip title={engines}>
          <InfoCircleOutlined aria-label="生成引擎" tabIndex={0} style={{ marginInlineStart: 4 }} />
        </Tooltip>
      )}
    </Typography.Paragraph>
  )
}
