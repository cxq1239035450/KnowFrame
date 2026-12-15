/**
 * @file 健康检查控制器
 * @description 提供兼容性健康检查、进程存活探针与有时限的依赖就绪探针。
 */
import { WorkspaceRoute } from '@common/workspace/workspace-route'
import { InjectQueue } from '@nestjs/bullmq'
import { Controller, Get, HttpStatus } from '@nestjs/common'
import { ApiOkResponse, ApiOperation, ApiServiceUnavailableResponse, ApiTags } from '@nestjs/swagger'
import { ErrorCode } from '@knowframe/shared'
import { BusinessException } from '@exceptions/business.exception'
import { SkipThrottle } from '@nestjs/throttler'
import type { Queue } from 'bullmq'
import { DataSource } from 'typeorm'
import { QueueName } from '@enums/queue.enum'

type ComponentStatus = 'up' | 'down'

export interface HealthStatus {
  status: 'ok' | 'degraded'
  database: ComponentStatus
  redis: ComponentStatus
}

@ApiTags('健康检查')
@SkipThrottle()
@Controller('health')
export class HealthController {
  constructor(
    private readonly dataSource: DataSource,
    @InjectQueue(QueueName.INTEL) private readonly queue: Queue,
  ) {}

  @ApiOperation({ summary: '检查服务与依赖状态' })
  @ApiOkResponse({ description: '包括依赖降级时的状态' })
  @WorkspaceRoute('health')
  @Get()
  async check(): Promise<HealthStatus> {
    const [database, redis] = await Promise.all([this.checkDatabase(), this.checkRedis()])
    return { status: database === 'up' && redis === 'up' ? 'ok' : 'degraded', database, redis }
  }

  @ApiOperation({ summary: '检查进程存活状态' })
  @ApiOkResponse({ description: 'API 进程正在响应' })
  @WorkspaceRoute('health')
  @Get('live')
  live(): { status: 'ok' } {
    return { status: 'ok' }
  }

  @ApiOperation({ summary: '检查服务是否已就绪' })
  @ApiOkResponse({ description: '数据库与 Redis 均可用' })
  @ApiServiceUnavailableResponse({ description: '依赖失败或超时，details 包含各组件状态' })
  @WorkspaceRoute('health')
  @Get('ready')
  async ready(): Promise<HealthStatus> {
    const [database, redis] = await Promise.all([
      this.withDeadline(this.checkDatabase()),
      this.withDeadline(this.checkRedis()),
    ])
    if (database === 'down' || redis === 'down') {
      throw new BusinessException(
        ErrorCode.INTEGRATION_FAILED,
        '依赖尚未就绪',
        HttpStatus.SERVICE_UNAVAILABLE,
        { status: 'degraded', database, redis },
      )
    }
    return { status: 'ok', database, redis }
  }

  private async withDeadline(check: Promise<ComponentStatus>): Promise<ComponentStatus> {
    let timer: NodeJS.Timeout | undefined
    const timeout = new Promise<ComponentStatus>(resolve => {
      timer = setTimeout(() => resolve('down'), 2000)
    })
    try {
      return await Promise.race([check, timeout])
    } finally {
      clearTimeout(timer)
    }
  }

  private async checkDatabase(): Promise<ComponentStatus> {
    try {
      await this.dataSource.query('SELECT 1')
      return 'up'
    } catch {
      return 'down'
    }
  }

  private async checkRedis(): Promise<ComponentStatus> {
    try {
      const client = await this.queue.client
      return (await client.runCommand('ping', [])) === 'PONG' ? 'up' : 'down'
    } catch {
      return 'down'
    }
  }
}
