/**
 * @file 素材库展示规则
 * @description 视频工作室与素材库页面共用的素材展示配置与纯函数：Query 缓存键、真实性与来源的中文标签、上传图片校验、默认名称、上传表单构造，以及把表单填写的素材信息规整为接口请求。不发起请求。
 */
import {
  ASSET_MAX_NAME,
  ASSET_MAX_UPLOAD_BYTES,
  AssetAuthenticity,
  type AssetListQuerySchema,
  AssetSource,
  SaveToAssetLibraryRequestSchema,
  type SaveToAssetLibraryRequest,
  VIDEO_IMAGE_MIME_TYPES,
} from '@knowframe/shared'
import type { z } from 'zod'

export type AssetListParams = Omit<z.input<typeof AssetListQuerySchema>, 'page' | 'pageSize'> & {
  page: number
  pageSize: number
}

/** 两个页面共用同一组缓存键，任何一处存入或修改素材后都刷新全部素材列表 */
export const assetKeys = {
  all: ['assets'] as const,
  list: (params: AssetListParams) => ['assets', 'list', params] as const,
}

export const ASSET_AUTHENTICITY_LABELS: Record<
  AssetAuthenticity,
  { label: string; color: string }
> = {
  [AssetAuthenticity.REAL_PHOTO]: { label: '实拍', color: 'green' },
  [AssetAuthenticity.AI_GENERATED]: { label: 'AI 生成', color: 'purple' },
  [AssetAuthenticity.UNKNOWN]: { label: '未标注', color: 'default' },
}

export const ASSET_AUTHENTICITY_OPTIONS = Object.values(AssetAuthenticity).map(value => ({
  value,
  label: ASSET_AUTHENTICITY_LABELS[value].label,
}))

export const ASSET_SOURCE_LABELS: Record<AssetSource, string> = {
  [AssetSource.UPLOAD]: '直接上传',
  [AssetSource.REFERENCE_IMAGE]: '参考图存入',
  [AssetSource.PRODUCT_VIEW]: '三视图存入',
}

export const ASSET_SOURCE_OPTIONS = Object.values(AssetSource).map(value => ({
  value,
  label: ASSET_SOURCE_LABELS[value],
}))

/** 表单中填写的素材信息；名称为空表示交给服务端按来源命名 */
export interface AssetInfoValues {
  name?: string
  description?: string
  tags?: string[]
  authenticity?: AssetAuthenticity
}

const MAX_UPLOAD_MB = ASSET_MAX_UPLOAD_BYTES / 1024 / 1024

/** 返回错误提示，合法时返回 undefined */
export function validateAssetImage(file: Pick<File, 'type' | 'size'>): string | undefined {
  if (!(VIDEO_IMAGE_MIME_TYPES as readonly string[]).includes(file.type))
    return '图片只支持 PNG、JPEG、WebP'
  if (file.size > ASSET_MAX_UPLOAD_BYTES) return `图片不能超过 ${MAX_UPLOAD_MB} MB`
  return undefined
}

/** 上传时默认用文件名（去掉路径和扩展名）作为素材名称 */
export function defaultAssetName(fileName: string): string {
  const base =
    fileName
      .split(/[\\/]/)
      .at(-1)
      ?.replace(/\.(png|jpe?g|webp)$/i, '')
      .replace(/[\r\n\t]+/g, ' ')
      .trim() ?? ''
  return base
    .slice(0, ASSET_MAX_NAME)
    .replace(/[\uD800-\uDBFF]$/, '')
    .trim()
}

type AssetInfoResult = { ok: true; value: SaveToAssetLibraryRequest } | { ok: false; error: string }

/** 去掉空名称、空描述，按接口规则校验；不合法时给出第一条可读的提示 */
export function toAssetInfoRequest(values: AssetInfoValues): AssetInfoResult {
  const name = values.name?.replace(/[\r\n\t]+/g, ' ').trim()
  const description = values.description?.trim()
  const parsed = SaveToAssetLibraryRequestSchema.safeParse({
    ...(name && { name }),
    ...(description && { description }),
    ...(values.tags?.length && { tags: values.tags.map(tag => tag.trim()).filter(Boolean) }),
    ...(values.authenticity && { authenticity: values.authenticity }),
  })
  if (parsed.success) return { ok: true, value: parsed.data }
  const field = parsed.error.issues[0]?.path[0]
  const error =
    field === 'name'
      ? `名称最多 ${ASSET_MAX_NAME} 个字，且不能换行`
      : field === 'tags'
        ? '标签最多 10 个，每个不超过 20 个字，不能包含逗号或 #'
        : field === 'description'
          ? '描述最多 500 个字'
          : '素材信息不正确'
  return { ok: false, error }
}

/** 文字字段放在文件之前，服务端解析到文件时已经拿到素材信息；标签用逗号连接 */
export function buildAssetUploadForm(file: Blob, info: SaveToAssetLibraryRequest): FormData {
  const form = new FormData()
  if (info.name) form.append('name', info.name)
  if (info.description) form.append('description', info.description)
  if (info.tags?.length) form.append('tags', info.tags.join(','))
  if (info.authenticity) form.append('authenticity', info.authenticity)
  form.append('image', file)
  return form
}
