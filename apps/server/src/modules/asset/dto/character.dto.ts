/**
 * @file 角色卡 DTO
 * @description 基于共享 schema 生成角色卡接口（列表、创建与修改、从图片提取外观与服装、图片上传与素材库选取、调整与删除图片、生成与确认设定图）的路径参数、查询参数、表单字段、请求与响应 DTO，用于参数校验与 OpenAPI 文档。
 */
import { createZodDto } from 'nestjs-zod'
import {
  AddCharacterImageFromAssetRequestSchema,
  CharacterImageParamSchema,
  CharacterListQuerySchema,
  CharacterPageSchema,
  CharacterSchema,
  ConfirmCharacterSheetRequestSchema,
  CreateCharacterRequestSchema,
  ExtractCharacterTraitsRequestSchema,
  ExtractedCharacterTraitsSchema,
  GenerateCharacterSheetRequestSchema,
  UpdateCharacterImageRequestSchema,
  UpdateCharacterRequestSchema,
  UploadCharacterImageRequestSchema,
} from '@knowframe/shared'

export class CharacterDto extends createZodDto(CharacterSchema) {}

export class CharacterPageDto extends createZodDto(CharacterPageSchema) {}

export class CharacterListQueryDto extends createZodDto(CharacterListQuerySchema) {}

export class CreateCharacterRequestDto extends createZodDto(CreateCharacterRequestSchema) {}

export class UpdateCharacterRequestDto extends createZodDto(UpdateCharacterRequestSchema) {}

export class UploadCharacterImageRequestDto extends createZodDto(
  UploadCharacterImageRequestSchema,
) {}

export class AddCharacterImageFromAssetRequestDto extends createZodDto(
  AddCharacterImageFromAssetRequestSchema,
) {}

export class UpdateCharacterImageRequestDto extends createZodDto(
  UpdateCharacterImageRequestSchema,
) {}

export class GenerateCharacterSheetRequestDto extends createZodDto(
  GenerateCharacterSheetRequestSchema,
) {}

export class ConfirmCharacterSheetRequestDto extends createZodDto(
  ConfirmCharacterSheetRequestSchema,
) {}

export class CharacterImageParamDto extends createZodDto(CharacterImageParamSchema) {}

export class ExtractCharacterTraitsRequestDto extends createZodDto(
  ExtractCharacterTraitsRequestSchema,
) {}

export class ExtractedCharacterTraitsDto extends createZodDto(ExtractedCharacterTraitsSchema) {}
