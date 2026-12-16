/**
 * @file 首页助手消息控制器
 * @description 重新回答会话中最后一条失败或中断的回答，记录用户在对话中确认执行旧版建议操作后的状态与摘要，确认或取消 L2 待确认单，以及记录草稿修改提案的处理结果。只做参数接收与结果返回。
 */
import { Body, Controller, HttpCode, HttpStatus, Param, Patch, Post } from '@nestjs/common'
import { ApiAcceptedResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger'
import type { AssistantConversationDetail } from '@knowframe/shared'
import { IdParamDto } from '@dtos/id-param.dto'
import {
  AssistantActionParamDto,
  AssistantConversationDetailDto,
  AssistantToolCallParamDto,
  ConfirmAssistantToolCallRequestDto,
  RecordAssistantActionExecutionRequestDto,
  RecordAssistantProposalRequestDto,
} from '../dto/home.dto'
import { AssistantService } from './assistant.service'

@ApiTags('首页')
@Controller('assistant-messages')
export class AssistantMessagesController {
  constructor(private readonly assistantService: AssistantService) {}

  @ApiOperation({
    summary: '重新回答（只限会话中最后一条失败或中断的回答）；执行中或已完成时返回 409',
  })
  @ApiAcceptedResponse({ type: AssistantConversationDetailDto })
  @HttpCode(HttpStatus.ACCEPTED)
  @Post(':id/retries')
  retry(@Param() params: IdParamDto): Promise<AssistantConversationDetail> {
    return this.assistantService.retry(params.id)
  }

  @ApiOperation({
    summary: '记录用户在对话中确认执行某条建议操作后的状态与结果摘要',
  })
  @ApiOkResponse({ type: AssistantConversationDetailDto })
  @Patch(':id/actions/:actionIndex')
  recordActionExecution(
    @Param() params: AssistantActionParamDto,
    @Body() body: RecordAssistantActionExecutionRequestDto,
  ): Promise<AssistantConversationDetail> {
    return this.assistantService.recordActionExecution(params.id, params.actionIndex, body)
  }

  @ApiOperation({
    summary:
      '确认执行或取消回答中的 L2 待确认单（审批入库候选、渲染成片、发布成片）；同一张单并发确认只执行一次，已执行的单不能取消',
  })
  @ApiOkResponse({ type: AssistantConversationDetailDto })
  @HttpCode(HttpStatus.OK)
  @Post(':id/tool-calls/:toolCallId/confirm')
  confirmToolCall(
    @Param() params: AssistantToolCallParamDto,
    @Body() body: ConfirmAssistantToolCallRequestDto,
  ): Promise<AssistantConversationDetail> {
    return this.assistantService.confirmToolCall(params.id, params.toolCallId, body)
  }

  @ApiOperation({
    summary:
      '记录用户对创作助手草稿修改提案的处理结果（全部或部分应用、放弃）；草稿需先通过视频草稿保存接口写入，这里只记录应用了哪些修改项与保存后的草稿版本。已处理或已被新提案取代的提案返回 409',
  })
  @ApiOkResponse({ type: AssistantConversationDetailDto })
  @Patch(':id/tool-calls/:toolCallId/proposal')
  recordProposal(
    @Param() params: AssistantToolCallParamDto,
    @Body() body: RecordAssistantProposalRequestDto,
  ): Promise<AssistantConversationDetail> {
    return this.assistantService.recordProposal(params.id, params.toolCallId, body)
  }
}
