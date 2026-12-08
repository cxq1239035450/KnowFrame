/**
 * @file 评分面板
 * @description 读取当前评分人对所选成片的已有评分，读取完成后渲染评分表单；评分人或已有评分变化时重新填充表单。
 */
import { Alert, Flex, Spin } from 'antd'
import { getErrorMessage } from '@/lib/request'
import { useRaterRating } from '../api/video-studio.api'
import { RatingForm } from './RatingForm'

export function RatingPanel({
  renderId,
  raterId,
}: {
  renderId: string
  raterId: string
}): React.JSX.Element {
  const { data, isLoading, error } = useRaterRating(renderId, raterId)
  if (isLoading) return <Spin />
  const existing = data ?? null
  return (
    <Flex vertical gap={8}>
      {error && (
        <Alert type="warning" showIcon title={`读取已有评分失败：${getErrorMessage(error)}`} />
      )}
      <RatingForm
        key={`${renderId}|${raterId}|${existing?.updatedAt ?? 'new'}`}
        renderId={renderId}
        raterId={raterId}
        existing={existing}
      />
    </Flex>
  )
}
