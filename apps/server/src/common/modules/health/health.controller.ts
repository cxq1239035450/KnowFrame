/**
 * @file 健康检查控制器
 * @description GET /health，返回服务、数据库与 Redis 状态。
 */
import { WorkspaceRoute } from '@common/workspace/workspace-route'
import { InjectQueue } from '@nestjs/bullmq'
import { Controller, Get } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'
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
  @WorkspaceRoute('health')
  @Get()
  async check(): Promise<HealthStatus> {
    const [database, redis] = await Promise.all([this.checkDatabase(), this.checkRedis()])
    return { status: database === 'up' && redis === 'up' ? 'ok' : 'degraded', database, redis }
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
