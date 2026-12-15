/**
 * @file 生成前审核图片描述类型
 * @description 图片描述缓存按图片在审核中的用途区分（同一文件作为产品原图或参考图时提示词不同），素材对照结论单独一类，按整组图片的内容摘要缓存。仅后端使用。
 */
export const ReviewImageKind = {
  PRODUCT: 'product',
  SHEET: 'sheet',
  FIRST_FRAME: 'first_frame',
  REFERENCE: 'reference',
  COMPARISON: 'comparison',
} as const
export type ReviewImageKind = (typeof ReviewImageKind)[keyof typeof ReviewImageKind]
