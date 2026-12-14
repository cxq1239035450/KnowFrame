/**
 * @file 视频参考图控制器
 * @description 生成任务下首帧图与参考图的查询、上传（multipart：图片文件字段 image、用途字段 role 与可选名称 name）、从素材库添加、改名、删除、存入素材库与读取图片（签名跳转或流式返回）。只做参数接收与结果返回。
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
  Patch,
  Post,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common'
import { FileInterceptor } from '@nestjs/platform-express'
import {
  ApiBody,
  ApiConsumes,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger'
import type { Response } from 'express'
import {
  type SaveAssetResult,
  VIDEO_MAX_IMAGE_BYTES,
  VIDEO_MAX_REFERENCE_IMAGES,
  type VideoReferenceImageSet,
  VideoReferenceRole,
} from '@knowframe/shared'
import { IdParamDto } from '@dtos/id-param.dto'
import {
  AttachAssetReferenceRequestDto,
  RenameVideoReferenceImageRequestDto,
  SaveAssetResultDto,
  SaveToAssetLibraryRequestDto,
  UploadVideoReferenceImageRequestDto,
  VideoReferenceImageParamDto,
  VideoReferenceImageSetDto,
} from '../dto/video-reference.dto'
import { MediaDeliveryService } from '../studio/media-delivery.service'
import { ReferenceImageService, type UploadedReferenceImage } from './reference-image.service'

@ApiTags('视频工作室')
@Controller('video-generations/:id/reference-images')
export class ReferenceImagesController {
  constructor(
    private readonly referenceImages: ReferenceImageService,
    private readonly mediaDelivery: MediaDeliveryService,
  ) {}

  @ApiOperation({ summary: '首帧图与参考图（参考图按上传时间正序）' })
  @ApiOkResponse({ type: VideoReferenceImageSetDto })
  @Get()
  get(@Param() params: IdParamDto): Promise<VideoReferenceImageSet> {
    return this.referenceImages.getSet(params.id)
  }

  @ApiOperation({
    summary: `上传首帧图（只保留一张，再次上传替换）或参考图（最多 ${VIDEO_MAX_REFERENCE_IMAGES} 张，超出返回 409）`,
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        image: { type: 'string', format: 'binary', description: '图片（PNG/JPEG/WebP）' },
        role: {
          type: 'string',
          enum: Object.values(VideoReferenceRole),
          description: 'first_frame 首帧图，reference 参考图',
        },
        name: { type: 'string', maxLength: 40, description: '图片名称（可选）' },
      },
      required: ['image', 'role'],
    },
  })
  @ApiCreatedResponse({ type: VideoReferenceImageSetDto })
  @Post()
  @UseInterceptors(FileInterceptor('image', { limits: { fileSize: VIDEO_MAX_IMAGE_BYTES } }))
  upload(
    @Param() params: IdParamDto,
    @Body() body: UploadVideoReferenceImageRequestDto,
    @UploadedFile() image: UploadedReferenceImage | undefined,
  ): Promise<VideoReferenceImageSet> {
    return this.referenceImages.upload(params.id, body.role, image, body.name)
  }

  @ApiOperation({
    summary:
      '从素材库添加首帧图或参考图（与上传的限制相同）；素材已归档或超过参考图大小上限返回错误',
  })
  @ApiCreatedResponse({ type: VideoReferenceImageSetDto })
  @Post('from-asset')
  attachFromAsset(
    @Param() params: IdParamDto,
    @Body() body: AttachAssetReferenceRequestDto,
  ): Promise<VideoReferenceImageSet> {
    return this.referenceImages.attachFromAsset(params.id, body)
  }

  @ApiOperation({
    summary: '把一张首帧图或参考图存入素材库；本工作空间已有相同内容时返回已有素材且 created=false',
  })
  @ApiOkResponse({ type: SaveAssetResultDto })
  @HttpCode(HttpStatus.OK)
  @Post(':imageId/library')
  saveToLibrary(
    @Param() params: VideoReferenceImageParamDto,
    @Body() body: SaveToAssetLibraryRequestDto,
  ): Promise<SaveAssetResult> {
    return this.referenceImages.saveToLibrary(params.id, params.imageId, body)
  }

  @ApiOperation({ summary: '修改首帧图或参考图的名称，空字符串清除名称' })
  @ApiOkResponse({ type: VideoReferenceImageSetDto })
  @Patch(':imageId')
  rename(
    @Param() params: VideoReferenceImageParamDto,
    @Body() body: RenameVideoReferenceImageRequestDto,
  ): Promise<VideoReferenceImageSet> {
    return this.referenceImages.rename(params.id, params.imageId, body.name)
  }

  @ApiOperation({ summary: '删除一张首帧图或参考图' })
  @ApiOkResponse({ type: VideoReferenceImageSetDto })
  @Delete(':imageId')
  remove(@Param() params: VideoReferenceImageParamDto): Promise<VideoReferenceImageSet> {
    return this.referenceImages.remove(params.id, params.imageId)
  }

  @ApiOperation({
    summary: '读取一张首帧图或参考图：对象存储可签名时 302 跳转到短期只读链接，否则流式返回',
  })
  @ApiProduces('image/png', 'image/jpeg', 'image/webp')
  @ApiOkResponse({ schema: { type: 'string', format: 'binary' } })
  @Get(':imageId/image')
  async image(
    @Param() params: VideoReferenceImageParamDto,
    @Headers('range') rangeHeader: string | undefined,
    @Res() res: Response,
  ): Promise<void> {
    await this.mediaDelivery.send(
      res,
      await this.referenceImages.getImage(params.id, params.imageId),
      rangeHeader,
    )
  }
}
