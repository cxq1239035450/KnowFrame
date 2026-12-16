/**
 * @file 素材库控制器
 * @description 工作空间素材库的列表筛选（按类型，默认图片）、上传图片（multipart：文件字段 image，名称、描述、逗号分隔的标签与真实性）、上传背景音乐（multipart：文件字段 audio，名称、描述、标签与必填的授权说明）、详情、修改与归档、读取媒体（签名跳转或按 Range 流式返回）。只做参数接收与结果返回。
 */
import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common'
import { FileInterceptor } from '@nestjs/platform-express'
import {
  ApiBody,
  ApiConsumes,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger'
import type { Response } from 'express'
import {
  ASSET_MAX_AUDIO_UPLOAD_BYTES,
  ASSET_MAX_LICENSE_NOTE,
  ASSET_MAX_UPLOAD_BYTES,
  type Asset,
  AssetAuthenticity,
  type PageResult,
  type SaveAssetResult,
} from '@knowframe/shared'
import { IdParamDto } from '@dtos/id-param.dto'
import { STORAGE_PORT, type StoragePort } from '@integrations/storage/storage.port'
import { AssetLibraryService, type UploadedAssetFile } from './asset-library.service'
import { sendAssetMedia } from './asset-media'
import {
  AssetDto,
  AssetListQueryDto,
  AssetPageDto,
  SaveAssetResultDto,
  UpdateAssetRequestDto,
  UploadAssetRequestDto,
  UploadAudioAssetRequestDto,
} from './dto/asset.dto'

@ApiTags('素材库')
@Controller('assets')
export class AssetsController {
  constructor(
    private readonly assets: AssetLibraryService,
    @Inject(STORAGE_PORT) private readonly storage: StoragePort,
  ) {}

  @ApiOperation({
    summary: '素材列表：按最近更新倒序，可按类型（默认图片）、关键词、标签、真实性、来源与状态筛选',
  })
  @ApiOkResponse({ type: AssetPageDto })
  @Get()
  list(@Query() query: AssetListQueryDto): Promise<PageResult<Asset>> {
    return this.assets.list(query)
  }

  @ApiOperation({
    summary:
      '上传图片到素材库；本工作空间已有相同内容时返回已有素材且 created=false（已归档的会恢复）',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['image'],
      properties: {
        image: { type: 'string', format: 'binary', description: '图片（PNG/JPEG/WebP）' },
        name: { type: 'string', maxLength: 60 },
        description: { type: 'string', maxLength: 500 },
        tags: { type: 'string', description: '标签，用逗号分隔' },
        authenticity: { type: 'string', enum: Object.values(AssetAuthenticity) },
      },
    },
  })
  @ApiOkResponse({ type: SaveAssetResultDto })
  @HttpCode(HttpStatus.OK)
  @Post()
  @UseInterceptors(FileInterceptor('image', { limits: { fileSize: ASSET_MAX_UPLOAD_BYTES } }))
  upload(
    @Body() body: UploadAssetRequestDto,
    @UploadedFile() image: UploadedAssetFile | undefined,
  ): Promise<SaveAssetResult> {
    return this.assets.upload(image, body)
  }

  @ApiOperation({
    summary:
      '上传背景音乐到素材库（MP3/M4A/WAV/Ogg，按文件签名识别），需写明授权说明；本工作空间已有相同内容时返回已有素材且 created=false',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['audio', 'licenseNote'],
      properties: {
        audio: { type: 'string', format: 'binary', description: '音频（MP3/M4A/WAV/Ogg）' },
        name: { type: 'string', maxLength: 60 },
        description: { type: 'string', maxLength: 500 },
        tags: { type: 'string', description: '标签（如情绪、节奏），用逗号分隔' },
        licenseNote: {
          type: 'string',
          maxLength: ASSET_MAX_LICENSE_NOTE,
          description: '授权说明或来源，如曲库名称与授权编号、自有版权',
        },
      },
    },
  })
  @ApiOkResponse({ type: SaveAssetResultDto })
  @HttpCode(HttpStatus.OK)
  @Post('audio')
  @UseInterceptors(FileInterceptor('audio', { limits: { fileSize: ASSET_MAX_AUDIO_UPLOAD_BYTES } }))
  uploadAudio(
    @Body() body: UploadAudioAssetRequestDto,
    @UploadedFile() audio: UploadedAssetFile | undefined,
  ): Promise<SaveAssetResult> {
    return this.assets.uploadAudio(audio, body)
  }

  @ApiOperation({ summary: '素材详情' })
  @ApiOkResponse({ type: AssetDto })
  @Get(':id')
  get(@Param() params: IdParamDto): Promise<Asset> {
    return this.assets.get(params.id)
  }

  @ApiOperation({
    summary: '修改素材的名称、描述、标签、真实性、授权说明（仅音频），或归档 / 恢复',
  })
  @ApiOkResponse({ type: AssetDto })
  @Patch(':id')
  update(@Param() params: IdParamDto, @Body() body: UpdateAssetRequestDto): Promise<Asset> {
    return this.assets.update(params.id, body)
  }

  @ApiOperation({
    summary:
      '读取素材文件（图片或音频）：对象存储可签名时 302 跳转到短期只读链接，否则按 Range 流式返回',
  })
  @ApiProduces(
    'image/png',
    'image/jpeg',
    'image/webp',
    'audio/mpeg',
    'audio/mp4',
    'audio/wav',
    'audio/ogg',
  )
  @ApiOkResponse({ schema: { type: 'string', format: 'binary' } })
  @Get(':id/media')
  async media(
    @Param() params: IdParamDto,
    @Headers('range') range: string | undefined,
    @Res() res: Response,
  ): Promise<void> {
    await sendAssetMedia(res, this.storage, await this.assets.getMedia(params.id), range)
  }
}
