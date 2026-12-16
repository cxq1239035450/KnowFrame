/**
 * @file 画布参考视频查询
 * @description 仅读取当前企业已完成的视频分析与指定记录详情，不提交分析或生成任务。
 */
import {
  pageResultSchema,
  VideoAnalysisSchema,
  VideoAnalysisStatus,
  VideoAnalysisOrigin,
  type VideoAnalysis,
} from '@knowframe/shared'
import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { request } from '@/lib/request'
import { useWorkspace } from '@/lib/workspace-context'
import type { z } from 'zod'

export const REFERENCE_PAGE_SIZE = 10
const PageSchema = pageResultSchema(VideoAnalysisSchema)

export function useCanvasSources(
  page: number,
  social: boolean,
): UseQueryResult<z.infer<typeof PageSchema>> {
  const { current } = useWorkspace()
  const query = {
    status: VideoAnalysisStatus.ANALYZED,
    page,
    pageSize: REFERENCE_PAGE_SIZE,
    origin: social ? VideoAnalysisOrigin.SOCIAL : undefined,
  }
  return useQuery({
    queryKey: ['video-analyses', 'canvas', current.id, query],
    queryFn: ({ signal }) => request('/video-analyses', { query, schema: PageSchema, signal }),
  })
}
export function useCanvasSource(id: string | undefined): UseQueryResult<VideoAnalysis> {
  const { current } = useWorkspace()
  return useQuery({
    queryKey: ['video-analyses', 'canvas', current.id, id],
    enabled: !!id,
    queryFn: ({ signal }) =>
      request('/video-analyses/' + id, { schema: VideoAnalysisSchema, signal }),
  })
}
