/**
 * @file 企业工作空间 HTTP 拦截器
 * @description 先确定凭据允许的范围，再核对选择的企业。请求的异步调用和入队操作共用同一上下文，不接受客户端传入的任意归属。
 */
import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { Reflector } from '@nestjs/core'
import type { Request, Response } from 'express'
import { Observable } from 'rxjs'
import { WORKSPACE_HEADER } from '@knowframe/shared'
import type { Env } from '@configs/env.config'
import {
  assertLocalAccess,
  forbiddenWorkspace,
  selectWorkspace,
  workspaceAccess,
} from './workspace-access'
import { runCreatingWorkspace, runInWorkspace } from './workspace-context'
import { WorkspaceDirectoryService } from './workspace-directory'
import { mediaWorkspace } from './workspace-media'
import { WorkspaceRoute } from './workspace-route'

@Injectable()
export class WorkspaceInterceptor implements NestInterceptor {
  constructor(
    private readonly directory: WorkspaceDirectoryService,
    private readonly config: ConfigService<Env, true>,
    private readonly reflector: Reflector,
  ) {}

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    const route = this.reflector.get(WorkspaceRoute, context.getHandler())
    if (route === 'health') return next.handle()
    const req = context.switchToHttp().getRequest<Request>()
    const res = context.switchToHttp().getResponse<Response>()
    res.setHeader('Cache-Control', 'private, no-store')
    res.vary(WORKSPACE_HEADER)
    res.vary('Authorization')
    const chosen = req.header(WORKSPACE_HEADER)
    const keys = this.config.get('WORKSPACE_ACCESS_KEYS', { infer: true })
    if (!keys) {
      assertLocalAccess(
        this.config.get('NODE_ENV', { infer: true }) === 'production',
        req.socket.remoteAddress,
        req.header('x-forwarded-for'),
      )
    }
    const signed =
      (req.method === 'GET' || req.method === 'HEAD') && !req.headers.authorization
        ? mediaWorkspace(req.originalUrl.split('?')[0]!, req.query)
        : undefined
    const access = signed ? [signed] : workspaceAccess(keys, req.headers.authorization)
    if (route === 'directory') return next.handle()
    if ((route === 'create' || route === 'delete') && access !== '*') throw forbiddenWorkspace()
    if (route === 'create') {
      return new Observable(subscriber =>
        runCreatingWorkspace(() => next.handle().subscribe(subscriber)),
      )
    }

    const ids = await this.directory.listIds(access)
    const id = selectWorkspace(chosen ?? signed, ids)
    if (req.query.workspaceId !== undefined && req.query.workspaceId !== id)
      throw forbiddenWorkspace()
    // Nest 的下一层在订阅时才调用。只在 next.handle() 外包上下文会丢掉异步处理时的归属。
    return new Observable(subscriber =>
      runInWorkspace(id, () => next.handle().subscribe(subscriber)),
    )
  }
}
