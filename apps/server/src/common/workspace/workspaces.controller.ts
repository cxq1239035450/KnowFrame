/**
 * @file 企业工作空间目录接口
 * @description 仅返回凭据允许切换的企业摘要，画像正文和业务对象由选定空间的业务接口返回。
 */
import { Controller, Get, Headers } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger'
import { createZodDto } from 'nestjs-zod'
import { WorkspaceDirectorySchema, type WorkspaceDirectory } from '@knowframe/shared'
import type { Env } from '@configs/env.config'
import { workspaceAccess } from './workspace-access'
import { WorkspaceDirectoryService } from './workspace-directory'
import { WorkspaceRoute } from './workspace-route'

class WorkspaceDirectoryDto extends createZodDto(WorkspaceDirectorySchema) {}

@ApiTags('企业工作空间')
@Controller('workspaces')
export class WorkspacesController {
  constructor(
    private readonly directory: WorkspaceDirectoryService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  @WorkspaceRoute('directory')
  @ApiOperation({ summary: '查看当前可用工作空间和企业管理权限' })
  @ApiOkResponse({ type: WorkspaceDirectoryDto })
  @Get()
  list(@Headers('authorization') authorization?: string): Promise<WorkspaceDirectory> {
    return this.directory.directory(
      workspaceAccess(this.config.get('WORKSPACE_ACCESS_KEYS', { infer: true }), authorization),
    )
  }
}
