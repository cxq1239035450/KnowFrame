/**
 * @file 视频播放器
 * @description 播放视频地址（成片、上传的参考视频）；浏览器无法播放（文件丢失或编码不支持）时给出提示，切换地址后重新尝试。
 */
import { Alert, Flex } from 'antd'
import { useState } from 'react'

interface VideoPlayerProps {
  src: string
  /** 浏览器无法播放时的补充说明 */
  failureHint?: string
}

const VIDEO_STYLE: React.CSSProperties = {
  width: '100%',
  maxHeight: 360,
  background: '#000',
  borderRadius: 8,
}

function PlayerInner({ src, failureHint }: VideoPlayerProps): React.JSX.Element {
  const [failed, setFailed] = useState(false)
  return (
    <Flex vertical gap={8}>
      <video
        src={src}
        controls
        preload="metadata"
        style={VIDEO_STYLE}
        onError={() => setFailed(true)}
      />
      {failed && (
        <Alert
          type="warning"
          showIcon
          title={`无法在浏览器中预览此文件（文件可能已不存在，或格式/编码浏览器不支持）${failureHint ?? ''}`}
        />
      )}
    </Flex>
  )
}

export function VideoPlayer(props: VideoPlayerProps): React.JSX.Element {
  return <PlayerInner key={props.src} {...props} />
}
