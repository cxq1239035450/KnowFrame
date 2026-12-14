/**
 * @file 素材拓展控制器
 * @description 生成任务下素材拓展的需求清单查询、请 Agent 按脚本分析需求（异步，客户端轮询 proposing）、保存待确认需求、确认生成（异步，逐张排队，客户端轮询状态）、删除一项，以及已完成素材的继续优化（异步生成新版本）、采用版本、删除版本与读取版本图片。只做参数接收与结果返回。
 */
import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Res,
} from '@nestjs/common'
import {
  ApiAcceptedResponse,
  ApiBody,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger'
import type { Response } from 'express'
import { VIDEO_MAX_MATERIAL_VERSIONS, type VideoMaterialNeedSet } from '@knowframe/shared'
import { IdParamDto } from '@dtos/id-param.dto'
import {
  GenerateVideoMaterialNeedsRequestDto,
  ProposeVideoMaterialNeedsRequestDto,
  RefineVideoMaterialNeedRequestDto,
  SaveVideoMaterialNeedsRequestDto,
  VideoMaterialNeedParamDto,
  VideoMaterialNeedSetDto,
  VideoMaterialVersionParamDto,
} from '../dto/video-material.dto'
import { MediaDeliveryService } from '../studio/media-delivery.service'
import { MaterialNeedService } from './material-need.service'
import { MaterialVersionService } from './material-version.service'

@ApiTags('视频工作室')
@Controller('video-generations/:id/material-needs')
export class MaterialNeedsController {
  constructor(
    private readonly materials: MaterialNeedService,
    private readonly versions: MaterialVersionService,
    private readonly mediaDelivery: MediaDeliveryService,
  ) {}

  @ApiOperation({ summary: '素材拓展需求清单（按顺序）、是否正在分析与最近一次分析失败原因' })
  @ApiOkResponse({ type: VideoMaterialNeedSetDto })
  @Get()
  get(@Param() params: IdParamDto): Promise<VideoMaterialNeedSet> {
    return this.materials.getSet(params.id)
  }

  @ApiOperation({
    summary:
      '请 Agent 按脚本分析需要的画面参考图（替换未生成的 Agent 建议项，保留手动新增与已生成项）；轮询直到 proposing=false。没有脚本、脚本生成中或正在分析时返回 409',
  })
  @ApiBody({ type: ProposeVideoMaterialNeedsRequestDto, required: false })
  @ApiAcceptedResponse({ type: VideoMaterialNeedSetDto })
  @HttpCode(HttpStatus.ACCEPTED)
  @Post('proposals')
  propose(
    @Param() params: IdParamDto,
    @Body() body: ProposeVideoMaterialNeedsRequestDto,
  ): Promise<VideoMaterialNeedSet> {
    return this.materials.propose(params.id, body)
  }

  @ApiOperation({
    summary:
      '保存待确认需求：整体替换全部待确认与失败项。目标镜头必须存在且不能是需实拍分镜，未完成的需求最多 8 项',
  })
  @ApiOkResponse({ type: VideoMaterialNeedSetDto })
  @Put()
  save(
    @Param() params: IdParamDto,
    @Body() body: SaveVideoMaterialNeedsRequestDto,
  ): Promise<VideoMaterialNeedSet> {
    return this.materials.save(params.id, body)
  }

  @ApiOperation({
    summary:
      '确认生成选中的待确认或失败项：逐张排队由本机 Agent 生成，完成后作为 AI 生成的参考图加入并绑定到目标镜头；任务执行中或参考图将超过上限时返回 409',
  })
  @ApiAcceptedResponse({ type: VideoMaterialNeedSetDto })
  @HttpCode(HttpStatus.ACCEPTED)
  @Post('generation')
  generate(
    @Param() params: IdParamDto,
    @Body() body: GenerateVideoMaterialNeedsRequestDto,
  ): Promise<VideoMaterialNeedSet> {
    return this.materials.generate(params.id, body)
  }

  @ApiOperation({
    summary: '从清单中删除一项（已加入的参考图与分镜绑定保留）；排队或生成中返回 409',
  })
  @ApiOkResponse({ type: VideoMaterialNeedSetDto })
  @Delete(':needId')
  remove(@Param() params: VideoMaterialNeedParamDto): Promise<VideoMaterialNeedSet> {
    return this.materials.remove(params.id, params.needId)
  }

  @ApiOperation({
    summary: `继续优化：在当前采用的版本上按修改说明由本机 Agent 生成一个新版本（异步，轮询 versions 状态；完成后不自动采用）。素材未完成、参考图已删除、已有版本在生成中或版本已达 ${VIDEO_MAX_MATERIAL_VERSIONS} 个时返回 409`,
  })
  @ApiAcceptedResponse({ type: VideoMaterialNeedSetDto })
  @HttpCode(HttpStatus.ACCEPTED)
  @Post(':needId/refinements')
  refine(
    @Param() params: VideoMaterialNeedParamDto,
    @Body() body: RefineVideoMaterialNeedRequestDto,
  ): Promise<VideoMaterialNeedSet> {
    return this.versions.refine(params.id, params.needId, body)
  }

  @ApiOperation({
    summary:
      '采用一个已完成的版本：替换该素材参考图的内容（参考图 id 与分镜绑定不变，已有审核与镜头请求随之失效）；重复采用同一版本直接返回。任务执行中或版本未完成时返回 409',
  })
  @ApiOkResponse({ type: VideoMaterialNeedSetDto })
  @HttpCode(HttpStatus.OK)
  @Post(':needId/versions/:versionId/adoption')
  adopt(@Param() params: VideoMaterialVersionParamDto): Promise<VideoMaterialNeedSet> {
    return this.versions.adopt(params.id, params.needId, params.versionId)
  }

  @ApiOperation({ summary: '删除一个未采用的版本；当前采用或生成中的版本返回 409' })
  @ApiOkResponse({ type: VideoMaterialNeedSetDto })
  @Delete(':needId/versions/:versionId')
  removeVersion(@Param() params: VideoMaterialVersionParamDto): Promise<VideoMaterialNeedSet> {
    return this.versions.removeVersion(params.id, params.needId, params.versionId)
  }

  @ApiOperation({
    summary: '读取一个版本的图片：对象存储可签名时 302 跳转到短期只读链接，否则流式返回',
  })
  @ApiProduces('image/png', 'image/jpeg', 'image/webp')
  @ApiOkResponse({ schema: { type: 'string', format: 'binary' } })
  @Get(':needId/versions/:versionId/image')
  async versionImage(
    @Param() params: VideoMaterialVersionParamDto,
    @Headers('range') rangeHeader: string | undefined,
    @Res() res: Response,
  ): Promise<void> {
    await this.mediaDelivery.send(
      res,
      await this.versions.getVersionImage(params.id, params.needId, params.versionId),
      rangeHeader,
    )
  }
}
