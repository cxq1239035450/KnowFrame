/**
 * @file 视频渲染错误
 * @description 渲染器对外抛出的错误类型；消息为可直接展示给用户的中文说明，调用方记录到生成任务上，不做重试。
 */

export class VideoRenderError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'VideoRenderError'
  }
}
