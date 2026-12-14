/**
 * @file HappyWan 已完成任务下载恢复
 * @description 保存节点失败时仅查询既有厂商任务；通过受限的百炼 OSS 地址取回视频，绝不包含生成节点或记录签名链接。
 */
import { setTimeout as delay } from 'timers/promises'
import { z } from 'zod'
import { IntegrationError } from '../integration.error'
import { HistorySchema, SubmitSchema, type HistoryEntry } from './comfyui-response'
import { HAPPY_WAN_OUTPUT_NODE, HAPPY_WAN_TASK_NODE } from './happywan-workflow'

const ExecutionErrorSchema = z.object({ node_id: z.string() })

export function isHappyWanDownloadFailure(entry: HistoryEntry | undefined): boolean {
  if (entry?.status?.status_str !== 'error' || !entry.outputs[HAPPY_WAN_TASK_NODE]?.text?.[0])
    return false
  const errors = entry.status.messages.filter(([kind]) => kind === 'execution_error')
  return (
    errors.length > 0 &&
    errors.every(([, raw]) => {
      const parsed = ExecutionErrorSchema.safeParse(raw)
      return parsed.success && parsed.data.node_id === HAPPY_WAN_OUTPUT_NODE
    })
  )
}

interface RecoveryIo {
  json(path: string, init?: RequestInit): Promise<unknown>
  timeoutMs: number
}

const recoveryError = (message: string, retryable: boolean): IntegrationError =>
  new IntegrationError('video-gen', message, retryable)

export async function recoverHappyWanVideo(taskId: string, io: RecoveryIo): Promise<Response> {
  // 此工作流仅查询已有任务；重复查询不会创建新的生成任务。
  const raw = await io.json('/prompt', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt: {
        '1': {
          class_type: 'HappyWan Preview Query Task',
          inputs: { task_id: taskId, wait_for_completion: false },
        },
        '2': { class_type: 'PreviewAny', inputs: { source: ['1', 0] } },
        '3': { class_type: 'PreviewAny', inputs: { source: ['1', 1] } },
      },
      extra_data: { knowframe_operation: 'recover-existing-task' },
    }),
  })
  const submitted = SubmitSchema.safeParse(raw)
  if (!submitted.success) throw recoveryError('原任务查询响应无效，可重试查询', true)
  const deadline = Date.now() + io.timeoutMs
  while (Date.now() < deadline) {
    const history = HistorySchema.safeParse(
      await io.json(`/history/${encodeURIComponent(submitted.data.prompt_id)}`),
    )
    if (!history.success) throw recoveryError('原任务查询历史格式不符', false)
    const entry = history.data[submitted.data.prompt_id]
    if (entry?.status?.status_str === 'error') throw recoveryError('原任务查询节点失败', true)
    if (entry?.status?.completed && entry.status.status_str === 'success') {
      const status = entry.outputs['2']?.text?.[0]
      if (status !== 'SUCCEEDED')
        throw recoveryError('原云任务尚无可下载结果，请核对任务状态', status !== 'FAILED')
      return downloadHappyWanResult(entry.outputs['3']?.text?.[0], io.timeoutMs)
    }
    await delay(Math.min(500, Math.max(1, deadline - Date.now())))
  }
  throw recoveryError('原任务查询等待超时，可继续查询，不会重新生成', true)
}

export async function downloadHappyWanResult(raw: unknown, timeoutMs: number): Promise<Response> {
  const parsed = z.url().safeParse(raw)
  if (!parsed.success) throw recoveryError('原任务未返回有效视频地址', false)
  const url = new URL(parsed.data)
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.port ||
    (!/^dashscope-[a-z0-9]+\.oss-accelerate\.aliyuncs\.com$/.test(url.hostname) &&
      !/^dashscope-result-[a-z0-9]+\.oss-[a-z0-9-]+\.aliyuncs\.com$/.test(url.hostname)) ||
    !url.pathname.toLowerCase().endsWith('.mp4')
  )
    throw recoveryError('原任务视频地址不在允许的百炼下载域名内', false)
  try {
    const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(timeoutMs) })
    if (!response.ok) {
      await response.body?.cancel()
      throw recoveryError('原视频下载失败，可重新查询有效下载地址', true)
    }
    return response
  } catch (error) {
    if (error instanceof IntegrationError) throw error
    throw recoveryError('原视频下载连接失败或超时，可重试下载', true)
  }
}
