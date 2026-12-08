/**
 * @file 视频分析上传工具
 * @description 纯函数：还原 multer 按 latin1 解出的原始文件名，并确定分析任务的标题（用户填写 > 去掉扩展名的文件名 > “参考视频 <UTC 日期>”），标题去掉控制字符、合并空白并按共享上限截断。
 */
import { VIDEO_MAX_RENDER_META } from '@knowframe/shared'

const CONTROL_CHARS = /\p{Cc}/gu

/** busboy 默认按 latin1 解析 multipart 文件名，中文文件名需要按 UTF-8 重新解码；解码失败时保留原值 */
export function decodeUploadFileName(originalName: string | undefined): string | undefined {
  if (!originalName) return undefined
  const decoded = Buffer.from(originalName, 'latin1').toString('utf8')
  return decoded.includes('\ufffd') ? originalName : decoded
}

function cleanTitle(value: string): string {
  return value
    .replace(CONTROL_CHARS, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, VIDEO_MAX_RENDER_META)
}

export function resolveAnalysisTitle(
  title: string | undefined,
  originalName: string | undefined,
  now: Date,
): string {
  const fromInput = title ? cleanTitle(title) : ''
  if (fromInput) return fromInput
  const fileName = decodeUploadFileName(originalName)
  const fromFile = fileName ? cleanTitle(fileName.replace(/\.[A-Za-z0-9]{1,5}$/, '')) : ''
  return fromFile || `参考视频 ${now.toISOString().slice(0, 10)}`
}
