/**
 * @file 产品三视图设定图控制器
 * @description 生成任务下产品三视图设定图（一张图内画出正面、侧面、背面）的查询、生成 / 重新生成（异步，客户端轮询 running）、人工上传替换（multipart）、切换历史版本、人工确认、存入素材库与读取图片（签名跳转或流式返回）。只做参数接收与结果返回。
 */
import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common'
import { FileInterceptor } from '@nestjs/platform-express'
import {
  ApiAcceptedResponse,
  ApiBody,
  ApiConsumes,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger'
import type { Response } from 'express'
import { type ProductViewSet, type SaveAssetResult, VIDEO_MAX_IMAGE_BYTES } from '@knowframe/shared'
import { IdParamDto } from '@dtos/id-param.dto'
import {
  ConfirmProductViewsRequestDto,
  GenerateProductViewsRequestDto,
  ProductViewItemParamDto,
  ProductViewSetDto,
  SelectProductViewRequestDto,
} from '../dto/video-product-view.dto'
import { SaveAssetResultDto, SaveToAssetLibraryRequestDto } from '../dto/video-reference.dto'
import { MediaDeliveryService } from '../studio/media-delivery.service'
import { ProductViewService, type UploadedViewImage } from './product-view.service'

@ApiTags('视频工作室')
@Controller('video-generations/:id/product-views')
export class ProductViewsController {
  constructor(
    private readonly productViews: ProductViewService,
    private readonly mediaDelivery: MediaDeliveryService,
  ) {}

  @ApiOperation({ summary: '三视图设定图：当前选用的版本、历史版本、确认状态与是否生成中' })
  @ApiOkResponse({ type: ProductViewSetDto })
  @Get()
  get(@Param() params: IdParamDto): Promise<ProductViewSet> {
    return this.productViews.getSet(params.id)
  }

  @ApiOperation({
    summary:
      '生成或重新生成三视图设定图（可附修改意见，在当前选用的版本上调整）；轮询直到 running=false，生成中返回 409',
  })
  @ApiAcceptedResponse({ type: ProductViewSetDto })
  @HttpCode(HttpStatus.ACCEPTED)
  @Post()
  generate(
    @Param() params: IdParamDto,
    @Body() body: GenerateProductViewsRequestDto,
  ): Promise<ProductViewSet> {
    return this.productViews.generate(params.id, body)
  }

  @ApiOperation({
    summary:
      '确认当前选用的设定图（可附页面所见 viewId），或传入 skipped=true 确认无需三视图；图片已切换、缺失或生成中返回 409',
  })
  @ApiBody({ type: ConfirmProductViewsRequestDto, required: false })
  @ApiOkResponse({ type: ProductViewSetDto })
  @HttpCode(HttpStatus.OK)
  @Post('confirmation')
  confirm(
    @Param() params: IdParamDto,
    @Body() body: ConfirmProductViewsRequestDto,
  ): Promise<ProductViewSet> {
    return this.productViews.confirm(params.id, body)
  }

  @ApiOperation({
    summary: '读取一个设定图版本：对象存储可签名时 302 跳转到短期只读链接，否则流式返回',
  })
  @ApiProduces('image/png', 'image/jpeg', 'image/webp')
  @ApiOkResponse({ schema: { type: 'string', format: 'binary' } })
  @Get('items/:viewId/image')
  async image(
    @Param() params: ProductViewItemParamDto,
    @Headers('range') rangeHeader: string | undefined,
    @Res() res: Response,
  ): Promise<void> {
    await this.mediaDelivery.send(
      res,
      await this.productViews.getImage(params.id, params.viewId),
      rangeHeader,
    )
  }

  @ApiOperation({
    summary:
      '把一个设定图版本存入素材库（Agent 生成的版本标注为 AI 生成）；已有相同内容时返回已有素材且 created=false',
  })
  @ApiOkResponse({ type: SaveAssetResultDto })
  @HttpCode(HttpStatus.OK)
  @Post('items/:viewId/library')
  saveToLibrary(
    @Param() params: ProductViewItemParamDto,
    @Body() body: SaveToAssetLibraryRequestDto,
  ): Promise<SaveAssetResult> {
    return this.productViews.saveToLibrary(params.id, params.viewId, body)
  }

  @ApiOperation({ summary: '上传图片替换设定图并立即选用；生成中返回 409' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        image: { type: 'string', format: 'binary', description: '图片（PNG/JPEG/WebP）' },
      },
      required: ['image'],
    },
  })
  @ApiOkResponse({ type: ProductViewSetDto })
  @Put()
  @UseInterceptors(FileInterceptor('image', { limits: { fileSize: VIDEO_MAX_IMAGE_BYTES } }))
  upload(
    @Param() params: IdParamDto,
    @UploadedFile() image: UploadedViewImage | undefined,
  ): Promise<ProductViewSet> {
    return this.productViews.upload(params.id, image)
  }

  @ApiOperation({ summary: '切换为一个已生成成功的历史版本；生成中返回 409' })
  @ApiOkResponse({ type: ProductViewSetDto })
  @Put('selection')
  select(
    @Param() params: IdParamDto,
    @Body() body: SelectProductViewRequestDto,
  ): Promise<ProductViewSet> {
    return this.productViews.select(params.id, body.viewId)
  }
}
