/**
 * @file 视频定向优化请求测试
 * @description 限定剧本或运镜、审核版本和要调整的分镜，禁止混入素材生成或编辑其他字段的指令。
 */
import { expect, it } from 'vitest'
import { VideoRevisionRequestSchema } from '../schemas/video-studio.schema'

const request = {
  target: 'camera',
  attempt: 4,
  reviewedAt: '2026-12-12T17:02:11.023Z',
  shotNumbers: [2, 4],
  revisionNote: ' 慢推后拉远 ',
}

it.each(['camera', 'script'])('允许单独优化 %s', target => {
  expect(VideoRevisionRequestSchema.parse({ ...request, target }).revisionNote).toBe('慢推后拉远')
})

it.each([
  { attempt: undefined },
  { reviewedAt: '' },
  { target: 'materials' },
  { revisionNote: ' ' },
  { shotNumbers: [] },
  { shotNumbers: [0] },
  { shotNumbers: [1, 1] },
  { regenerateClipIds: [] },
])('拒绝无效的定向修改 %j', patch => {
  expect(VideoRevisionRequestSchema.safeParse({ ...request, ...patch }).success).toBe(false)
})
