/**
 * @file Agent 调用记录控制器
 * @description 提供企业内逻辑调用、执行尝试及业务反馈的只读查询，禁止客户端直接写入或改写归因。
 */
import { Controller, Get, Param, Query } from '@nestjs/common'
import { ApiTags, ApiOperation, ApiOkResponse } from '@nestjs/swagger'
import type { AgentCallDetail, AgentCallPage } from '@knowframe/shared'
import { IdParamDto } from '@dtos/id-param.dto'
import { AgentCallService } from './agent-call.service'
import { AgentCallDetailDto, AgentCallQueryDto, AgentCallPageDto } from './dto/agent-call.dto'

@ApiTags('Agent 调用记录')
@Controller('agent-calls')
export class AgentCallController {
  constructor(private readonly calls: AgentCallService) {}

  @Get()
  @ApiOperation({ summary: '按能力、最近执行状态或业务对象分页查询调用' })
  @ApiOkResponse({ type: AgentCallPageDto })
  list(@Query() query: AgentCallQueryDto): Promise<AgentCallPage> {
    return this.calls.list(query)
  }

  @Get(':id')
  @ApiOperation({ summary: '查询单次逻辑调用的历次尝试与归因反馈' })
  @ApiOkResponse({ type: AgentCallDetailDto })
  detail(@Param() params: IdParamDto): Promise<AgentCallDetail> {
    return this.calls.detail(params.id)
  }
}
