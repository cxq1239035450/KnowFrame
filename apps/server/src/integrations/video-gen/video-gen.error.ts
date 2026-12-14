/**
 * @file 视频生成提交拒绝错误
 * @description 拒绝错误仅在服务明确拒绝入队时使用；素材错误表示提交工作流之前就已失败；其他网络错误与不完整响应必须视为提交结果未知。
 */
import { IntegrationError } from '../integration.error'

export class VideoGenSubmissionRejectedError extends IntegrationError {
  constructor(message = 'ComfyUI 拒绝工作流入队，请核对节点与输入后重新生成。') {
    super('video-gen', message, false)
  }
}

/** 提交工作流之前准备素材（如上传首帧）失败：此时一定还没有创建付费任务，可以安全地重新提交 */
export class VideoGenAssetError extends IntegrationError {
  constructor(message: string, retryable: boolean) {
    super('video-gen', message, retryable)
  }
}
