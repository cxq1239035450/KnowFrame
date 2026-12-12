/**
 * @file ComfyUI 响应校验
 * @description 仅解析队列、历史与指定输出节点；不把远端堆栈、执行参数或凭据写入业务错误。
 */
import { z } from 'zod'

const FileSchema = z.object({
  filename: z.string().min(1),
  subfolder: z.string().default(''),
  type: z.literal('output').default('output'),
})
const OutputSchema = z.object({
  images: z.array(FileSchema).optional(),
  text: z.array(z.string()).optional(),
})
export const QueueItemSchema = z
  .tuple([
    z.number(),
    z.string(),
    z.unknown(),
    z.object({ knowframe_request_id: z.string().optional() }).passthrough(),
  ])
  .rest(z.unknown())
export const QueueSchema = z.object({
  queue_running: z.array(QueueItemSchema),
  queue_pending: z.array(QueueItemSchema),
})
export const HistoryEntrySchema = z.object({
  prompt: QueueItemSchema.optional(),
  outputs: z.record(z.string(), OutputSchema).default({}),
  status: z
    .object({
      completed: z.boolean(),
      status_str: z.string(),
      messages: z.array(z.tuple([z.string(), z.unknown()])).default([]),
    })
    .optional(),
})
export const HistorySchema = z.record(z.string(), HistoryEntrySchema)
export type HistoryEntry = z.infer<typeof HistoryEntrySchema>
export const SubmitSchema = z.object({ prompt_id: z.string().min(1) })
