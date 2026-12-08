/**
 * @file 存储能力接口
 * @description 定义媒体与附件的读写接口及注入 token；key 由调用方按 taskId 组织，重复写入同一 key 视为覆盖。
 */
export const STORAGE_PORT = Symbol('STORAGE_PORT')

export interface PutObjectInput {
  key: string
  body: Buffer
  contentType: string
}

export interface StoragePort {
  put(input: PutObjectInput): Promise<{ key: string }>
  get(key: string): Promise<Buffer | null>
}
