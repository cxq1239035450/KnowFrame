/**
 * @file 脚本任务会话草稿
 * @description 仅在当前企业与标签页保存经校验的表单参数。图片仅记是否需要重新选择，不存储文件、地址或工作空间凭据；旧草稿缺少视频生成方式时补默认值。
 */
import {
  CreateVideoGenerationRequestSchema,
  findVideoTradePreset,
  WorkspaceIdSchema,
} from '@knowframe/shared'
import { z } from 'zod'
import { workspaceStorageKey } from '@/lib/workspace'
import { RECOMMENDED_FIELDS, type RecommendedField } from './generation-defaults'
import { type GenerationFormValues, INITIAL_GENERATION_VALUES } from './generation-form'

const DraftSchema = z.object({
  workspaceId: WorkspaceIdSchema,
  mode: z.enum(['trade', 'free']),
  hadImage: z.boolean(),
  manual: z.array(z.enum(RECOMMENDED_FIELDS)),
  values: CreateVideoGenerationRequestSchema,
})

export interface GenerationDraft {
  hadImage: boolean
  manual: RecommendedField[]
  values: GenerationFormValues
}

const draftKey = (): string => workspaceStorageKey('knowframe.video-brief')

export function loadGenerationDraft(workspaceId: string): GenerationDraft | undefined {
  try {
    const raw = sessionStorage.getItem(draftKey())
    if (!raw) return
    const draft = DraftSchema.safeParse(JSON.parse(raw))
    if (!draft.success || draft.data.workspaceId !== workspaceId) return
    const { mode, values, hadImage, manual } = draft.data
    if (
      !values.presetId ||
      !values.contentDirection ||
      !findVideoTradePreset(values.presetId)?.directions.includes(values.contentDirection)
    )
      return
    // 当前企业字段由表单从工作空间注入，不从可改写的浏览器缓存恢复。
    return {
      hadImage,
      manual,
      values: {
        ...values,
        mode,
        enterpriseProfileId: workspaceId,
        visualStyle: values.visualStyle ?? '',
        clipGuideMode: values.clipGuideMode ?? INITIAL_GENERATION_VALUES.clipGuideMode,
        clipSplitMode: values.clipSplitMode ?? INITIAL_GENERATION_VALUES.clipSplitMode,
      },
    }
  } catch {
    return
  }
}

export function saveGenerationDraft(workspaceId: string, draft: GenerationDraft): boolean {
  try {
    const { hadImage, manual, values } = draft
    const data = DraftSchema.parse({ workspaceId, hadImage, manual, mode: values.mode, values })
    sessionStorage.setItem(draftKey(), JSON.stringify(data))
    return true
  } catch {
    return false
  }
}

export function clearGenerationDraft(): void {
  try {
    sessionStorage.removeItem(draftKey())
  } catch {
    // 禁用会话存储时仍可提交当前表单。
  }
}
