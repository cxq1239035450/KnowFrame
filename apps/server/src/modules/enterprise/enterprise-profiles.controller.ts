/**
 * @file 企业画像控制器
 * @description 企业画像的列表和详情仅返回当前企业。管理员可创建新企业和删除空工作空间，其余接口在当前企业编辑、重新生成或提交入库审批；只做参数接收与结果返回，由画像创建行业采集配置的接口位于情报模块。
 */
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common'
import { WorkspaceRoute } from '@common/workspace/workspace-route'
import { ApiAcceptedResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger'
import type { EnterpriseProfile, PageResult } from '@knowframe/shared'
import { IdParamDto } from '@dtos/id-param.dto'
import {
  CreateEnterpriseProfileRequestDto,
  EnterpriseProfileDto,
  EnterpriseProfileListQueryDto,
  EnterpriseProfilePageDto,
  RegenerateEnterpriseProfileRequestDto,
  UpdateEnterpriseProfileRequestDto,
} from './dto/enterprise.dto'
import { EnterpriseProfileService } from './profiles/enterprise-profile.service'

@ApiTags('企业画像')
@Controller('enterprise-profiles')
export class EnterpriseProfilesController {
  constructor(private readonly profileService: EnterpriseProfileService) {}

  @ApiOperation({ summary: '仅列出当前企业画像。可切换的企业摘要由 GET /api/v1/workspaces 返回' })
  @ApiOkResponse({ type: EnterpriseProfilePageDto })
  @Get()
  list(@Query() query: EnterpriseProfileListQueryDto): Promise<PageResult<EnterpriseProfile>> {
    return this.profileService.list(query)
  }

  @ApiOperation({
    summary: '管理员新建企业工作空间并异步生成画像。同一官网域名已有画像时返回 409',
  })
  @ApiAcceptedResponse({ type: EnterpriseProfileDto })
  @HttpCode(HttpStatus.ACCEPTED)
  @WorkspaceRoute('create')
  @Post()
  create(@Body() body: CreateEnterpriseProfileRequestDto): Promise<EnterpriseProfile> {
    return this.profileService.create(body)
  }

  @ApiOperation({ summary: '企业画像详情' })
  @ApiOkResponse({ type: EnterpriseProfileDto })
  @Get(':id')
  get(@Param() params: IdParamDto): Promise<EnterpriseProfile> {
    return this.profileService.get(params.id)
  }

  @ApiOperation({
    summary:
      '人工编辑企业画像：整体替换可编辑内容（置信度与依据保留），内容版本加 1；生成中或还没有内容时返回 409',
  })
  @ApiOkResponse({ type: EnterpriseProfileDto })
  @Put(':id')
  update(
    @Param() params: IdParamDto,
    @Body() body: UpdateEnterpriseProfileRequestDto,
  ): Promise<EnterpriseProfile> {
    return this.profileService.update(params.id, body)
  }

  @ApiOperation({
    summary: '删除没有业务数据的空企业工作空间',
  })
  @ApiOkResponse({ schema: { type: 'null' } })
  @WorkspaceRoute('delete')
  @Delete(':id')
  remove(@Param() params: IdParamDto): Promise<void> {
    return this.profileService.remove(params.id)
  }

  @ApiOperation({
    summary: '重新生成企业画像（可更新补充说明），生成完成前保留原内容；生成任务仍在执行时返回 409',
  })
  @ApiAcceptedResponse({ type: EnterpriseProfileDto })
  @HttpCode(HttpStatus.ACCEPTED)
  @Post(':id/regenerate')
  regenerate(
    @Param() params: IdParamDto,
    @Body() body: RegenerateEnterpriseProfileRequestDto,
  ): Promise<EnterpriseProfile> {
    return this.profileService.regenerate(params.id, body)
  }

  @ApiOperation({
    summary: '把当前内容版本提交到入库审批；同一版本重复提交返回已有候选',
  })
  @ApiOkResponse({ type: EnterpriseProfileDto })
  @HttpCode(HttpStatus.OK)
  @Post(':id/candidates')
  submitCandidate(@Param() params: IdParamDto): Promise<EnterpriseProfile> {
    return this.profileService.submitCandidate(params.id)
  }
}
