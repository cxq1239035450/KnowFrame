/**
 * @file 产品三视图设定图 schema
 * @description 定义生成任务下产品三视图设定图（一张图包含正面、侧面、背面）的单个版本、当前选用版本与历史版本、确认状态，以及生成 / 重新生成、回选历史版本的请求结构；不暴露存储路径与 Agent 内部文件位置。
 */
import { z } from 'zod'
import { PRODUCT_VIEW_MAX_NOTE } from '../constants/video-studio.constants'
import { ProductViewSource, ProductViewStatus } from '../enums/video-product-view.enum'

/** 设定图的一个版本 */
export const ProductViewItemSchema = z.object({
  id: z.uuid(),
  generationId: z.uuid(),
  status: z.enum(ProductViewStatus),
  source: z.enum(ProductViewSource),
  /** 生成时附带的修改意见 */
  note: z.string().nullable(),
  /** 生成该图片的 Agent 引擎；人工上传为 null */
  engine: z.string().nullable(),
  error: z.string().nullable(),
  /** 图片地址；未生成成功时为 null */
  imageUrl: z.string().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
})
export type ProductViewItem = z.infer<typeof ProductViewItemSchema>

/** 生成任务的三视图设定图：当前选用的版本、历史版本与确认状态 */
export const ProductViewSetSchema = z.object({
  generationId: z.uuid(),
  /** 当前选用的版本；还没有时为 null */
  current: ProductViewItemSchema.nullable(),
  /** 全部版本（含当前选用的），按创建时间倒序 */
  history: z.array(ProductViewItemSchema),
  /** 当前选用的版本已经人工确认；换成其他版本后自动退回未确认 */
  confirmed: z.boolean(),
  confirmedAt: z.iso.datetime().nullable(),
  /** 生成任务正在排队或执行 */
  running: z.boolean(),
})
export type ProductViewSet = z.infer<typeof ProductViewSetSchema>

/** 生成或重新生成设定图 */
export const GenerateProductViewsRequestSchema = z.object({
  note: z.string().trim().max(PRODUCT_VIEW_MAX_NOTE).optional(),
})
export type GenerateProductViewsRequest = z.infer<typeof GenerateProductViewsRequestSchema>

/** 某个设定图版本的路径参数 */
export const ProductViewItemParamSchema = z.object({
  id: z.uuid(),
  viewId: z.uuid(),
})
export type ProductViewItemParam = z.infer<typeof ProductViewItemParamSchema>

/** 切换为历史版本 */
export const SelectProductViewRequestSchema = z.object({
  viewId: z.uuid(),
})
export type SelectProductViewRequest = z.infer<typeof SelectProductViewRequestSchema>
