/**
 * @file 镜头视频响应读取器
 * @description 两种生成通道共用流式体积限制和 MP4 文件头校验，不保存临时下载地址。
 */
import { IntegrationError } from '../integration.error'
export async function readVideoResult(response: Response, maxVideoBytes: number): Promise<Buffer> {
  if (!response.body) throw new IntegrationError('video-gen', '视频下载为空', true)
  const chunks: Uint8Array[] = []
  let length = 0
  const reader = response.body.getReader()
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      length += value.byteLength
      if (length > maxVideoBytes)
        throw new IntegrationError('video-gen', '视频超过下载体积上限', false)
      chunks.push(value)
    }
  } catch (error) {
    await reader.cancel().catch(() => undefined)
    if (error instanceof IntegrationError) throw error
    throw new IntegrationError('video-gen', '视频下载中断，可重试下载', true)
  } finally {
    reader.releaseLock()
  }
  const video = Buffer.concat(chunks)
  if (video.length < 12 || video.toString('ascii', 4, 8) !== 'ftyp') {
    throw new IntegrationError('video-gen', '生成文件没有有效 MP4 文件头', false)
  }
  return video
}
