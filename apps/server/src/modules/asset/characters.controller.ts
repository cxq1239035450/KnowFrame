/**
 * @file 角色卡控制器
 * @description 工作空间角色卡的列表（按名称搜索，默认只列可用角色）、创建、从参考图片自动提取外观与服装草稿、详情、修改与归档 / 恢复，图片的上传（multipart：文件字段 image，用途与真实性）、从素材库添加、调整用途与顺序、删除，以及提交 Agent 生成设定图与确认设定图。生成接口立即返回角色，页面按 sheetGeneration.running 轮询。只做参数接收与结果返回。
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
  UploadedFile,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common'
import { FileInterceptor, FilesInterceptor } from '@nestjs/platform-express'
import { ApiBody, ApiConsumes, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger'
import {
  ASSET_MAX_UPLOAD_BYTES,
  AssetAuthenticity,
  type Character,
  CHARACTER_MAX_EXTRACT_IMAGES,
  CharacterImageRole,
  type ExtractedCharacterTraits,
  type PageResult,
} from '@knowframe/shared'
import { IdParamDto } from '@dtos/id-param.dto'
import type { UploadedAssetFile } from './asset-library.service'
import { CharacterLibraryService } from './characters/character-library.service'
import { CharacterTraitExtractService } from './characters/character-trait-extract.service'
import {
  AddCharacterImageFromAssetRequestDto,
  CharacterDto,
  CharacterImageParamDto,
  CharacterListQueryDto,
  CharacterPageDto,
  ConfirmCharacterSheetRequestDto,
  CreateCharacterRequestDto,
  ExtractCharacterTraitsRequestDto,
  ExtractedCharacterTraitsDto,
  GenerateCharacterSheetRequestDto,
  UpdateCharacterImageRequestDto,
  UpdateCharacterRequestDto,
  UploadCharacterImageRequestDto,
} from './dto/character.dto'

@ApiTags('角色卡')
@Controller('characters')
export class CharactersController {
  constructor(
    private readonly characters: CharacterLibraryService,
    private readonly traitExtractor: CharacterTraitExtractService,
  ) {}

  @ApiOperation({ summary: '角色列表：按最近更新倒序，可按名称搜索，默认只列可用角色' })
  @ApiOkResponse({ type: CharacterPageDto })
  @Get()
  list(@Query() query: CharacterListQueryDto): Promise<PageResult<Character>> {
    return this.characters.list(query)
  }

  @ApiOperation({ summary: '创建角色；可用角色名称在工作空间内唯一，重名返回 409' })
  @ApiOkResponse({ type: CharacterDto })
  @HttpCode(HttpStatus.OK)
  @Post()
  create(@Body() body: CreateCharacterRequestDto): Promise<Character> {
    return this.characters.create(body)
  }

  @ApiOperation({
    summary: `从 1–${CHARACTER_MAX_EXTRACT_IMAGES} 张角色图片（上传文件或素材库图片）识别可见外观与服装描述草稿`,
  })
  @ApiConsumes('multipart/form-data', 'application/json')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        images: {
          type: 'array',
          maxItems: CHARACTER_MAX_EXTRACT_IMAGES,
          items: { type: 'string', format: 'binary' },
          description: '上传的角色参考图片（PNG/JPEG/WebP）',
        },
        assetIds: {
          type: 'string',
          description: '素材库中的图片 id（逗号分隔或 JSON 数组），与上传文件合计不超过上限',
        },
      },
    },
  })
  @ApiOkResponse({ type: ExtractedCharacterTraitsDto })
  @HttpCode(HttpStatus.OK)
  @Post('extract-traits')
  @UseInterceptors(
    FilesInterceptor('images', CHARACTER_MAX_EXTRACT_IMAGES, {
      limits: { fileSize: ASSET_MAX_UPLOAD_BYTES },
    }),
  )
  extractTraits(
    @Body() body: ExtractCharacterTraitsRequestDto,
    @UploadedFiles() images: UploadedAssetFile[] | undefined,
  ): Promise<ExtractedCharacterTraits> {
    return this.traitExtractor.extract(images, body)
  }

  @ApiOperation({ summary: '角色详情（含图片与最近一次设定图生成）' })
  @ApiOkResponse({ type: CharacterDto })
  @Get(':id')
  get(@Param() params: IdParamDto): Promise<Character> {
    return this.characters.get(params.id)
  }

  @ApiOperation({
    summary:
      '修改角色设定、音色 id，或归档 / 恢复；已选用该角色的生成任务保留名称快照，写脚本时读取最新设定',
  })
  @ApiOkResponse({ type: CharacterDto })
  @Patch(':id')
  update(@Param() params: IdParamDto, @Body() body: UpdateCharacterRequestDto): Promise<Character> {
    return this.characters.update(params.id, body)
  }

  @ApiOperation({
    summary: '上传角色图片：文件存入素材库（同内容去重）后登记到角色，每个角色最多 8 张',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['image'],
      properties: {
        image: { type: 'string', format: 'binary', description: '图片（PNG/JPEG/WebP）' },
        role: { type: 'string', enum: Object.values(CharacterImageRole) },
        authenticity: { type: 'string', enum: Object.values(AssetAuthenticity) },
      },
    },
  })
  @ApiOkResponse({ type: CharacterDto })
  @HttpCode(HttpStatus.OK)
  @Post(':id/images')
  @UseInterceptors(FileInterceptor('image', { limits: { fileSize: ASSET_MAX_UPLOAD_BYTES } }))
  uploadImage(
    @Param() params: IdParamDto,
    @Body() body: UploadCharacterImageRequestDto,
    @UploadedFile() image: UploadedAssetFile | undefined,
  ): Promise<Character> {
    return this.characters.uploadImage(params.id, image, body)
  }

  @ApiOperation({ summary: '从素材库添加一张图片到角色（素材需未归档且不超过参考图大小上限）' })
  @ApiOkResponse({ type: CharacterDto })
  @HttpCode(HttpStatus.OK)
  @Post(':id/images/from-asset')
  addFromAsset(
    @Param() params: IdParamDto,
    @Body() body: AddCharacterImageFromAssetRequestDto,
  ): Promise<Character> {
    return this.characters.addFromAsset(params.id, body)
  }

  @ApiOperation({ summary: '修改角色图片的用途或顺序' })
  @ApiOkResponse({ type: CharacterDto })
  @Patch(':id/images/:imageId')
  updateImage(
    @Param() params: CharacterImageParamDto,
    @Body() body: UpdateCharacterImageRequestDto,
  ): Promise<Character> {
    return this.characters.updateImage(params.id, params.imageId, body)
  }

  @ApiOperation({ summary: '从角色中删除图片；素材保留在素材库，删除已确认的设定图时清空确认' })
  @ApiOkResponse({ type: CharacterDto })
  @Delete(':id/images/:imageId')
  removeImage(@Param() params: CharacterImageParamDto): Promise<Character> {
    return this.characters.removeImage(params.id, params.imageId)
  }

  @ApiOperation({
    summary:
      '提交 Agent 生成角色设定图（正面、侧面、背面全身像画在一张横图上）；有修改意见时在已确认的设定图基础上调整。立即返回，按 sheetGeneration.running 轮询',
  })
  @ApiOkResponse({ type: CharacterDto })
  @HttpCode(HttpStatus.OK)
  @Post(':id/sheet-generations')
  generateSheet(
    @Param() params: IdParamDto,
    @Body() body: GenerateCharacterSheetRequestDto,
  ): Promise<Character> {
    return this.characters.generateSheet(params.id, body)
  }

  @ApiOperation({ summary: '确认一张角色图片为设定图（写脚本时优先绑定），imageId 为 null 时取消' })
  @ApiOkResponse({ type: CharacterDto })
  @Put(':id/confirmed-sheet')
  confirmSheet(
    @Param() params: IdParamDto,
    @Body() body: ConfirmCharacterSheetRequestDto,
  ): Promise<Character> {
    return this.characters.confirmSheet(params.id, body)
  }
}
