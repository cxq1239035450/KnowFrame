/**
 * @file 视频生成与剪辑页地址参数
 * @description 读取地址查询参数 generation 中的当前任务，刷新或分享链接后能回到同一任务；切换任务统一在脚本创作页的全部任务中进行。
 */
import { useSearchParams } from 'react-router'

export interface ProductionParams {
  generationId: string | undefined
}

export function useProductionParams(): ProductionParams {
  const [params] = useSearchParams()
  return { generationId: params.get('generation') ?? undefined }
}
