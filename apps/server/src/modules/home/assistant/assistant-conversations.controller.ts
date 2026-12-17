/**
 * @file 首页助手会话控制器
 * @description 首页 Agent 对话的会话列表、新建会话（同时发送第一条消息）、打开视频生成任务的创作助手会话、新建脚本会话（新建、保存脚本要点、任务创建后转为该任务的创作助手会话）、会话详情、删除会话与在会话中发送消息；Agent 在后台回答，接口立即返回会话详情，客户端轮询直到回答完成。只做参数接收与结果返回。
 */
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common'
import {
  ApiAcceptedResponse,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger'
import type {
  AssistantConversation,
  AssistantConversationDetail,
  PageResult,
} from '@knowframe/shared'
import { IdParamDto } from '@dtos/id-param.dto'
import {
  AssistantConversationDetailDto,
  AssistantConversationDto,
  AssistantConversationListQueryDto,
  AssistantConversationPageDto,
  ConvertAssistantConversationScopeRequestDto,
  CreateVideoBriefConversationRequestDto,
  SendAssistantMessageRequestDto,
  UpdateVideoBriefRequestDto,
  VideoGenerationConversationParamDto,
} from '../dto/home.dto'
import { AssistantService } from './assistant.service'

@ApiTags('首页')
@Controller('assistant-conversations')
export class AssistantConversationsController {
  constructor(private readonly assistantService: AssistantService) {}

  @ApiOperation({ summary: '助手会话列表，按最近一条消息的时间倒序' })
  @ApiOkResponse({ type: AssistantConversationPageDto })
  @Get()
  list(
    @Query() query: AssistantConversationListQueryDto,
  ): Promise<PageResult<AssistantConversation>> {
    return this.assistantService.list(query)
  }

  @ApiOperation({
    summary:
      '新建会话并发送第一条消息；Agent 在后台回答，轮询会话详情直到回答 status=completed 或 failed',
  })
  @ApiAcceptedResponse({ type: AssistantConversationDetailDto })
  @HttpCode(HttpStatus.ACCEPTED)
  @Post()
  create(@Body() body: SendAssistantMessageRequestDto): Promise<AssistantConversationDetail> {
    return this.assistantService.create(body)
  }

  @ApiOperation({
    summary:
      '打开视频生成任务的创作助手会话：同一任务只有一个会话，没有时新建；之后通过 :id/messages 发送消息',
  })
  @ApiOkResponse({ type: AssistantConversationDetailDto })
  @Put('scopes/video-generations/:generationId')
  openForVideoGeneration(
    @Param() params: VideoGenerationConversationParamDto,
  ): Promise<AssistantConversationDetail> {
    return this.assistantService.getOrCreateForVideoGeneration(params.generationId)
  }

  @ApiOperation({
    summary:
      '新建一个新建脚本会话（没有消息，标题为“新建脚本”直到发送第一条消息），可带入表单中已填的脚本要点；之后通过 :id/messages 发送消息',
  })
  @ApiCreatedResponse({ type: AssistantConversationDetailDto })
  @Post('scopes/video-briefs')
  createForVideoBrief(
    @Body() body: CreateVideoBriefConversationRequestDto,
  ): Promise<AssistantConversationDetail> {
    return this.assistantService.createForVideoBrief(body)
  }

  @ApiOperation({
    summary: '保存用户在要点卡片上的修改，不触发回答；只限新建脚本会话，回答执行中时返回 409',
  })
  @ApiOkResponse({ type: AssistantConversationDto })
  @Put(':id/brief')
  updateBrief(
    @Param() params: IdParamDto,
    @Body() body: UpdateVideoBriefRequestDto,
  ): Promise<AssistantConversation> {
    return this.assistantService.updateBrief(params.id, body.brief)
  }

  @ApiOperation({
    summary:
      '任务创建后把新建脚本会话转为该任务的创作助手会话（消息保留）；只能转换一次，任务不存在返回 404，该任务已有创作助手会话返回 409',
  })
  @ApiOkResponse({ type: AssistantConversationDto })
  @Patch(':id/scope')
  convertScope(
    @Param() params: IdParamDto,
    @Body() body: ConvertAssistantConversationScopeRequestDto,
  ): Promise<AssistantConversation> {
    return this.assistantService.convertScope(params.id, body)
  }

  @ApiOperation({ summary: '会话详情，消息按时间升序（含回答是否执行中与是否中断）' })
  @ApiOkResponse({ type: AssistantConversationDetailDto })
  @Get(':id')
  get(@Param() params: IdParamDto): Promise<AssistantConversationDetail> {
    return this.assistantService.get(params.id)
  }

  @ApiOperation({ summary: '删除会话及其中的消息' })
  @ApiOkResponse({ schema: { type: 'null' } })
  @Delete(':id')
  remove(@Param() params: IdParamDto): Promise<void> {
    return this.assistantService.remove(params.id)
  }

  @ApiOperation({
    summary:
      '在会话中发送一条消息；上一条回答仍在执行时返回 409。新建脚本会话可附带 brief（要点卡片的当前内容，先保存再回答），其他会话附带 brief 返回 400',
  })
  @ApiAcceptedResponse({ type: AssistantConversationDetailDto })
  @HttpCode(HttpStatus.ACCEPTED)
  @Post(':id/messages')
  send(
    @Param() params: IdParamDto,
    @Body() body: SendAssistantMessageRequestDto,
  ): Promise<AssistantConversationDetail> {
    return this.assistantService.send(params.id, body)
  }
}
