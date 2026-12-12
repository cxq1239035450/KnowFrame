/**
 * @file 企业工作空间上下文
 * @description 每个请求与队列任务各自持有企业 ID。目录仅供新建企业使用，普通无上下文的执行不能读取任何企业数据。
 */
import { AsyncLocalStorage } from 'node:async_hooks'
import { WorkspaceIdSchema } from '@knowframe/shared'

const scope = new AsyncLocalStorage<{ id?: string; creating?: boolean }>()

export function currentWorkspaceId(): string | undefined {
  return scope.getStore()?.id
}

export function isCreatingWorkspace(): boolean {
  return scope.getStore()?.creating === true
}

export function runInWorkspace<T>(id: string, work: () => T): T {
  return scope.run({ id: WorkspaceIdSchema.parse(id).toLowerCase() }, work)
}

export function runCreatingWorkspace<T>(work: () => T): T {
  return scope.run({ creating: true }, work)
}
