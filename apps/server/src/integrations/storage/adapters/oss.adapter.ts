/**
 * @file 阿里云 OSS 存储适配器
 * @description 统一保存 KnowFrame 媒体并签发短期只读链接；使用私有对象、V4 签名、确定性 key，厂商错误与签名信息不透传。上传文件由 SDK 按路径流式读取，按范围读取使用带 Range 头的流式 GET，不把对象整体读入内存。
 */
import { Readable } from 'stream'
import OSS from 'ali-oss'
import { z } from 'zod'
import { IntegrationError } from '../../integration.error'
import type {
  PutFileInput,
  PutObjectInput,
  StorageByteRange,
  StorageObjectStat,
  StoragePort,
} from '../storage.port'

export interface OssStorageOptions {
  region: string
  bucket: string
  endpoint?: string
  accessKeyId: string
  accessKeySecret: string
  stsToken?: string
  prefix: string
  timeoutMs: number
  signedUrlTtlSec: number
}

/** 测试替身只实现项目实际需要的 SDK 调用，不把厂商类型泄露到业务模块。 */
export interface OssClient {
  /** body 为字符串时 SDK 视为本地文件路径并流式上传 */
  put(
    key: string,
    body: Buffer | string,
    options: { headers: Record<string, string>; mime?: string },
  ): Promise<unknown>
  get(key: string): Promise<unknown>
  getObjectMeta(key: string): Promise<unknown>
  getStream(key: string, options: { headers?: Record<string, string> }): Promise<unknown>
  signatureUrlV4(method: 'GET', expires: number, request: undefined, key: string): Promise<string>
}

const ResponseSchema = z.object({ res: z.object({ status: z.number().int().min(200).max(299) }) })
const GetResponseSchema = ResponseSchema.extend({ content: z.instanceof(Buffer) })
// HeadObject 会因 gzip 丢失真实大小，SDK 建议用 GetObjectMeta 读取 Content-Length
const MetaResponseSchema = z.object({
  res: z.object({
    status: z.number().int().min(200).max(299),
    headers: z.object({ 'content-length': z.coerce.number().int().min(0) }),
  }),
})
const StreamResponseSchema = z.object({
  stream: z.instanceof(Readable),
  res: z.object({ status: z.union([z.literal(200), z.literal(206)]) }),
})
const ErrorSchema = z.object({
  code: z.string().optional(),
  status: z.number().optional(),
  name: z.string().optional(),
})

function createSdkClient(options: OssStorageOptions): OssClient {
  // @types/ali-oss 未声明 SDK 已提供的 getObjectMeta，其余方法签名与 OssClient 一致
  return new OSS({
    region: options.region,
    bucket: options.bucket,
    endpoint: options.endpoint,
    accessKeyId: options.accessKeyId,
    accessKeySecret: options.accessKeySecret,
    stsToken: options.stsToken,
    secure: true,
    authorizationV4: true,
    timeout: options.timeoutMs,
  }) as unknown as OssClient
}

export class OssStorageAdapter implements StoragePort {
  private readonly client: OssClient

  constructor(
    private readonly options: OssStorageOptions,
    client?: OssClient,
  ) {
    this.client = client ?? createSdkClient(options)
  }

  async put(input: PutObjectInput): Promise<{ key: string }> {
    const key = this.objectKey(input.key)
    try {
      const raw = await this.client.put(key, input.body, {
        headers: {
          'Content-Type': input.contentType,
          'x-oss-object-acl': 'private',
        },
      })
      if (!ResponseSchema.safeParse(raw).success) throw this.invalidResponse()
      return { key: input.key }
    } catch (error) {
      throw this.convertError(error, '写入')
    }
  }

  async putFile(input: PutFileInput): Promise<{ key: string }> {
    const key = this.objectKey(input.key)
    try {
      const raw = await this.client.put(key, input.filePath, {
        mime: input.contentType,
        headers: {
          'Content-Type': input.contentType,
          'x-oss-object-acl': 'private',
        },
      })
      if (!ResponseSchema.safeParse(raw).success) throw this.invalidResponse()
      return { key: input.key }
    } catch (error) {
      throw this.convertError(error, '写入')
    }
  }

  async stat(key: string): Promise<StorageObjectStat | null> {
    const objectKey = this.objectKey(key)
    try {
      const parsed = MetaResponseSchema.safeParse(await this.client.getObjectMeta(objectKey))
      if (!parsed.success) throw this.invalidResponse()
      return { size: parsed.data.res.headers['content-length'] }
    } catch (error) {
      if (this.isMissing(error)) return null
      throw this.convertError(error, '读取')
    }
  }

  async getStream(key: string, range?: StorageByteRange): Promise<Readable | null> {
    const objectKey = this.objectKey(key)
    try {
      const raw = await this.client.getStream(
        objectKey,
        range ? { headers: { Range: `bytes=${range.start}-${range.end}` } } : {},
      )
      const parsed = StreamResponseSchema.safeParse(raw)
      if (!parsed.success) {
        const stream = z.object({ stream: z.instanceof(Readable) }).safeParse(raw)
        if (stream.success) stream.data.stream.destroy()
        throw this.invalidResponse()
      }
      // 请求了范围却得到完整内容时，调用方按 206 写出的长度会与实际字节不符
      if (range && parsed.data.res.status !== 206) {
        parsed.data.stream.destroy()
        throw this.invalidResponse()
      }
      return parsed.data.stream
    } catch (error) {
      if (this.isMissing(error)) return null
      throw this.convertError(error, '读取')
    }
  }

  async get(key: string): Promise<Buffer | null> {
    const objectKey = this.objectKey(key)
    try {
      const parsed = GetResponseSchema.safeParse(await this.client.get(objectKey))
      if (!parsed.success) throw this.invalidResponse()
      return parsed.data.content
    } catch (error) {
      if (this.isMissing(error)) return null
      throw this.convertError(error, '读取')
    }
  }

  async createReadUrl(key: string, expiresInSec = this.options.signedUrlTtlSec): Promise<string> {
    const objectKey = this.objectKey(key)
    if (!Number.isInteger(expiresInSec) || expiresInSec < 60 || expiresInSec > 3600)
      throw new IntegrationError('storage', '签名链接有效期必须为 60–3600 秒', false)
    try {
      const parsed = z
        .url()
        .safeParse(await this.client.signatureUrlV4('GET', expiresInSec, undefined, objectKey))
      if (!parsed.success || new URL(parsed.data).protocol !== 'https:')
        throw this.invalidResponse()
      return parsed.data
    } catch (error) {
      throw this.convertError(error, '签发只读链接')
    }
  }

  private objectKey(key: string): string {
    for (const value of [key, this.options.prefix].filter(Boolean)) {
      if (
        value
          .split('/')
          .some(
            part =>
              !part ||
              part === '.' ||
              part === '..' ||
              /[\\:]/.test(part) ||
              [...part].some(char => char.charCodeAt(0) < 32),
          )
      )
        throw new IntegrationError('storage', '存储对象 key 或前缀无效', false)
    }
    if (!key) throw new IntegrationError('storage', '存储对象 key 不能为空', false)
    return [this.options.prefix, key].filter(Boolean).join('/')
  }

  /** Bucket 不存在与权限错误不应伪装成对象缺失 */
  private isMissing(error: unknown): boolean {
    const parsed = ErrorSchema.safeParse(error)
    return parsed.success && parsed.data.code === 'NoSuchKey'
  }

  private invalidResponse(): IntegrationError {
    return new IntegrationError('storage', 'OSS 响应格式不符', false)
  }

  private convertError(error: unknown, action: string): IntegrationError {
    if (error instanceof IntegrationError) return error
    const parsed = ErrorSchema.safeParse(error)
    const details = parsed.success ? parsed.data : {}
    const retryable =
      (details.status ?? 0) >= 500 ||
      details.status === 429 ||
      ['ETIMEDOUT', 'ECONNRESET', 'EAI_AGAIN', 'ENOTFOUND', 'ECONNREFUSED'].includes(
        details.code ?? '',
      ) ||
      ['RequestTimeoutError', 'ConnectionTimeoutError', 'ResponseTimeoutError'].includes(
        details.name ?? '',
      )
    return new IntegrationError('storage', `OSS ${action}失败，请检查连接与 Bucket 权限`, retryable)
  }
}
