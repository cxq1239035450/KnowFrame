/**
 * @file 角色卡展示规则
 * @description 角色库页面与视频工作室角色选择共用的角色卡配置与纯函数：Query 缓存键、图片用途与来源的中文标签、设定图生成状态与轮询判断、出镜角色就绪状态标签、多图上传默认用途分配、识图提取请求构造与特征合并、新建后自动勾选角色、把表单填写的角色设定规整为接口请求、构造角色图片上传表单。不发起请求。
 */
import {
  type AssetAuthenticity,
  CHARACTER_MAX_EXTRACT_IMAGES,
  CHARACTER_MAX_IMAGES,
  CHARACTER_MAX_NAME,
  CHARACTER_MAX_TRAIT,
  type Character,
  type CharacterImage,
  CharacterImageOrigin,
  CharacterImageRole,
  type CharacterListQuery,
  CharacterStatus,
  type CreateCharacterRequest,
  CreateCharacterRequestSchema,
  type ExtractedCharacterTraits,
  VIDEO_MAX_CHARACTERS,
} from '@knowframe/shared'

export type CharacterListParams = Pick<CharacterListQuery, 'page' | 'pageSize' | 'status'> & {
  keyword?: string
}

/** 角色库页面与视频工作室共用同一组缓存键，修改角色后两处一起刷新 */
export const characterKeys = {
  all: ['characters'] as const,
  lists: ['characters', 'list'] as const,
  list: (params: CharacterListParams) => ['characters', 'list', params] as const,
  detail: (id: string) => ['characters', 'detail', id] as const,
}

/** 生成任务里可选的角色：只列可用角色，支持按关键词远程检索 */
export const SELECTABLE_CHARACTER_PARAMS: CharacterListParams = {
  page: 1,
  pageSize: 100,
  status: CharacterStatus.ACTIVE,
}

export function selectableCharacterParams(keyword?: string): CharacterListParams {
  const trimmed = keyword?.trim()
  return trimmed ? { ...SELECTABLE_CHARACTER_PARAMS, keyword: trimmed } : SELECTABLE_CHARACTER_PARAMS
}

export const CHARACTER_SHEET_POLL_MS = 3000

export const CHARACTER_IMAGE_ROLE_LABELS: Record<CharacterImageRole, string> = {
  [CharacterImageRole.SHEET]: '设定图',
  [CharacterImageRole.FRONT]: '正面',
  [CharacterImageRole.SIDE]: '侧面',
  [CharacterImageRole.BACK]: '背面',
  [CharacterImageRole.EXTRA]: '补充',
}

export const CHARACTER_IMAGE_ROLE_OPTIONS = Object.values(CharacterImageRole).map(value => ({
  value,
  label: CHARACTER_IMAGE_ROLE_LABELS[value],
}))

export const CHARACTER_IMAGE_ORIGIN_LABELS: Record<CharacterImageOrigin, string> = {
  [CharacterImageOrigin.UPLOAD]: '上传',
  [CharacterImageOrigin.LIBRARY]: '素材库',
  [CharacterImageOrigin.GENERATED]: 'Agent 生成',
}

/** 设定图生成仍在排队或执行时返回轮询间隔，否则停止轮询 */
export function sheetPollInterval(
  characters: readonly Pick<Character, 'sheetGeneration'>[],
): number | false {
  return characters.some(character => character.sheetGeneration?.running)
    ? CHARACTER_SHEET_POLL_MS
    : false
}

export type CharacterSheetState = 'running' | 'failed' | 'confirmed' | 'none'

/** 卡片上显示的设定图状态：生成中与失败优先于已确认，提醒用户处理最近一次生成 */
export function characterSheetState(
  character: Pick<Character, 'sheetGeneration' | 'confirmedSheetAssetId'>,
): CharacterSheetState {
  if (character.sheetGeneration?.running) return 'running'
  if (character.sheetGeneration?.status === 'failed') return 'failed'
  return character.confirmedSheetAssetId ? 'confirmed' : 'none'
}

export type CharacterReadinessStatus =
  | 'running'
  | 'failed'
  | 'confirmed'
  | 'reference_only'
  | 'empty'

export interface CharacterReadinessMeta {
  status: CharacterReadinessStatus
  label: string
  color: 'processing' | 'error' | 'success' | 'blue' | 'warning'
}

/** 视频工作室选角色时的图片就绪状态，避免误选没有图片的角色导致无法自动绑定参考图 */
export function characterReadiness(
  character: Pick<Character, 'sheetGeneration' | 'confirmedSheetAssetId' | 'images'>,
): CharacterReadinessMeta {
  const sheet = characterSheetState(character)
  if (sheet === 'running') {
    return { status: 'running', label: '设定图生成中', color: 'processing' }
  }
  if (sheet === 'failed') {
    return { status: 'failed', label: '设定图失败', color: 'error' }
  }
  if (sheet === 'confirmed') {
    return { status: 'confirmed', label: '已确认设定图', color: 'success' }
  }
  if (character.images.length > 0) {
    return {
      status: 'reference_only',
      label: `仅参考图 ${character.images.length} 张`,
      color: 'blue',
    }
  }
  return { status: 'empty', label: '无图片', color: 'warning' }
}

/** 批量添加图片时按剩余容量分配默认用途：角色首张图默认正面，其余默认补充 */
export function assignNewCharacterImageRoles(
  existingCount: number,
  addingCount: number,
): CharacterImageRole[] {
  const remaining = Math.max(0, CHARACTER_MAX_IMAGES - existingCount)
  const allowed = Math.max(0, Math.min(addingCount, remaining))
  return Array.from({ length: allowed }, (_, index) =>
    existingCount + index === 0 ? CharacterImageRole.FRONT : CharacterImageRole.EXTRA,
  )
}

const EXTRACT_ROLE_PRIORITY: Record<CharacterImageRole, number> = {
  [CharacterImageRole.FRONT]: 0,
  [CharacterImageRole.SIDE]: 1,
  [CharacterImageRole.BACK]: 2,
  [CharacterImageRole.SHEET]: 3,
  [CharacterImageRole.EXTRA]: 4,
}

/** 从已有角色图片中挑选最多 3 张用于识图：优先正面、侧面、背面与已确认设定图，去重 assetId */
export function pickExtractableAssetIds(
  images: readonly Pick<CharacterImage, 'assetId' | 'role' | 'sortOrder'>[],
  confirmedSheetAssetId: string | null = null,
): string[] {
  const sorted = [...images]
    .filter((item): item is Pick<CharacterImage, 'role' | 'sortOrder'> & { assetId: string } =>
      Boolean(item.assetId),
    )
    .sort((a, b) => {
      const aPriority =
        a.assetId === confirmedSheetAssetId && a.role === CharacterImageRole.SHEET
          ? 0.5
          : EXTRACT_ROLE_PRIORITY[a.role]
      const bPriority =
        b.assetId === confirmedSheetAssetId && b.role === CharacterImageRole.SHEET
          ? 0.5
          : EXTRACT_ROLE_PRIORITY[b.role]
      return aPriority - bPriority || a.sortOrder - b.sortOrder
    })
  const ids: string[] = []
  for (const item of sorted) {
    if (!ids.includes(item.assetId)) ids.push(item.assetId)
    if (ids.length >= CHARACTER_MAX_EXTRACT_IMAGES) break
  }
  return ids
}

/** 构造识图提取表单：上传文件与素材 id 合计不超过 CHARACTER_MAX_EXTRACT_IMAGES 张 */
export function buildExtractTraitsForm(input: {
  files?: readonly Blob[]
  assetIds?: readonly string[]
}): FormData {
  const form = new FormData()
  const files = (input.files ?? []).slice(0, CHARACTER_MAX_EXTRACT_IMAGES)
  const remaining = CHARACTER_MAX_EXTRACT_IMAGES - files.length
  const uniqueAssetIds = [...new Set(input.assetIds ?? [])].slice(0, Math.max(0, remaining))
  if (uniqueAssetIds.length > 0) form.append('assetIds', uniqueAssetIds.join(','))
  for (const file of files) form.append('images', file)
  return form
}

/** 合并识图结果：非空字段写入表单，模型未识别出的空字段保留用户已填内容 */
export function mergeExtractedTraits(
  current: Pick<CharacterFormValues, 'appearance' | 'wardrobe'>,
  extracted: ExtractedCharacterTraits,
): Pick<CharacterFormValues, 'appearance' | 'wardrobe'> {
  return {
    appearance: extracted.appearance.trim() || current.appearance?.trim() || '',
    wardrobe: extracted.wardrobe.trim() || current.wardrobe?.trim() || '',
  }
}

/** 视频工作室抽屉新建角色成功后，在未满上限且未重复时自动加入已选出镜角色 */
export function appendSelectedCharacterId(
  currentIds: readonly string[] | undefined,
  newId: string,
): string[] {
  const list = currentIds ? [...currentIds] : []
  if (list.includes(newId) || list.length >= VIDEO_MAX_CHARACTERS) return list
  return [...list, newId]
}

/** 表单中填写的角色设定 */
export interface CharacterFormValues {
  name?: string
  appearance?: string
  wardrobe?: string
  personality?: string
  speakingTone?: string
}

type CharacterRequestResult =
  | { ok: true; value: CreateCharacterRequest }
  | { ok: false; error: string }

/** 名称去掉换行与首尾空白，设定文字去掉首尾空白；清空的设定按空串提交，修改时也能清除 */
export function toCharacterRequest(values: CharacterFormValues): CharacterRequestResult {
  const parsed = CreateCharacterRequestSchema.safeParse({
    name: values.name?.replace(/[\r\n\t]+/g, ' ').trim() ?? '',
    appearance: values.appearance?.trim() ?? '',
    wardrobe: values.wardrobe?.trim() ?? '',
    personality: values.personality?.trim() ?? '',
    speakingTone: values.speakingTone?.trim() ?? '',
  })
  if (parsed.success) return { ok: true, value: parsed.data }
  const field = parsed.error.issues[0]?.path[0]
  const error =
    field === 'name'
      ? `请填写角色名称，最多 ${CHARACTER_MAX_NAME} 个字`
      : `每项设定最多 ${CHARACTER_MAX_TRAIT} 个字`
  return { ok: false, error }
}

/** 文字字段放在文件之前，服务端解析到文件时已经拿到用途 */
export function buildCharacterImageForm(
  file: Blob,
  role: CharacterImageRole,
  authenticity?: AssetAuthenticity,
): FormData {
  const form = new FormData()
  form.append('role', role)
  if (authenticity) form.append('authenticity', authenticity)
  form.append('image', file)
  return form
}

/** 角色卡片与选择项的一句话描述：优先外观，其次服装 */
export function characterSummary(character: Pick<Character, 'appearance' | 'wardrobe'>): string {
  return character.appearance.trim() || character.wardrobe.trim()
}
