/**
 * @file 存储能力接口
 * @description 定义媒体读写、按字节范围流式读取、从本地文件流式写入及可选的短期只读链接能力；数据库只保存对象 key，密钥与签名链接不持久化，重复写入同一 key 视为覆盖。Buffer 读写只留给确实需要完整字节的调用方（抽帧、合成、发布），播放与上传走流式接口。
 */
import type { Readable } from 'stream'

export const STORAGE_PORT = Symbol('STORAGE_PORT')

export interface PutObjectInput {
  key: string
  body: Buffer
  contentType: string
}

export interface PutFileInput {
  key: string
  /** 本地文件路径；适配器只读取，不删除或移动该文件 */
  filePath: string
  contentType: string
}

/** 闭区间字节范围，调用方负责保证 0 <= start <= end < size */
export interface StorageByteRange {
  start: number
  end: number
}

export interface StorageObjectStat {
  size: number
}

export interface StoragePort {
  put(input: PutObjectInput): Promise<{ key: string }>
  putFile(input: PutFileInput): Promise<{ key: string }>
  get(key: string): Promise<Buffer | null>
  /** 对象不存在时返回 null */
  stat(key: string): Promise<StorageObjectStat | null>
  /** 对象不存在时返回 null；不传 range 时读取完整对象 */
  getStream(key: string, range?: StorageByteRange): Promise<Readable | null>
  /**
   * 签发短期只读链接，只有支持签名的存储（OSS）实现；返回 null 表示该对象不能通过链接访问
   * （例如迁移兼容期仍在旧本地存储中），调用方应改为流式读取。
   */
  createReadUrl?(key: string, expiresInSec?: number): Promise<string | null>
}
