/**
 * @file 视频生成任务检索
 * @description 在数据库分页前按状态、后续可用操作和字面关键词筛选。已失败但保留原素材或成片的记录仍可进入剪辑。
 */
import { type FindOptionsWhere, ILike, IsNull, Not } from 'typeorm'
import { type VideoGenerationListQuery, VideoTaskDestination } from '@knowframe/shared'
import type { VideoGenerationEntity } from '../entities/video-generation.entity'

type Where = FindOptionsWhere<VideoGenerationEntity>

export function generationListWhere(query: VideoGenerationListQuery): Where[] {
  const base: Where = query.status ? { status: query.status } : {}
  let conditions: Where[] = [base]
  if (query.readyFor === VideoTaskDestination.CLIPS) {
    conditions = [{ ...base, script: Not(''), videoPrompt: Not('') }]
  } else if (query.readyFor === VideoTaskDestination.EDIT) {
    conditions = [
      { ...base, edit: Not(IsNull()) },
      { ...base, renderId: Not(IsNull()) },
    ]
  }
  if (!query.keyword) return conditions
  const match = ILike('%' + query.keyword.replace(/[\\%_]/g, '\\$&') + '%')
  return conditions.flatMap(where => [
    { ...where, title: match },
    { ...where, inputText: match },
  ])
}
