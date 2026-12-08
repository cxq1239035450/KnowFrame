/**
 * @file 表单转换结果类型
 * @description 纯函数把表单取值转换为请求时的返回类型：成功带请求体，失败带给用户看的提示。
 */
export type BuildResult<T> = { ok: true; value: T } | { ok: false; error: string }
