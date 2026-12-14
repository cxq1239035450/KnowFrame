/**
 * @file 参考图改名接口参数校验测试
 * @description 用全局 ZodValidationPipe 校验改名接口的路径参数与请求体：名称会去掉首尾空白，超长、含换行或制表符、缺字段以及非法 ID 均被拒绝；校验通过后控制器原样转交服务。
 */
import type { ArgumentMetadata } from '@nestjs/common'
import { ZodValidationPipe } from 'nestjs-zod'
import { VIDEO_MAX_REFERENCE_NAME } from '@knowframe/shared'
import {
  RenameVideoReferenceImageRequestDto,
  VideoReferenceImageParamDto,
} from '../dto/video-reference.dto'
import { ReferenceImagesController } from '../references/reference-images.controller'
import type { ReferenceImageService } from '../references/reference-image.service'
import type { MediaDeliveryService } from '../studio/media-delivery.service'

const GENERATION_ID = '00000000-0000-4000-8000-000000000001'
const IMAGE_ID = '00000000-0000-4000-8000-000000000002'
const pipe = new ZodValidationPipe()
const body: ArgumentMetadata = { type: 'body', metatype: RenameVideoReferenceImageRequestDto }
const param: ArgumentMetadata = { type: 'param', metatype: VideoReferenceImageParamDto }

describe('参考图改名接口参数校验', () => {
  it('名称去掉首尾空白，空字符串表示清除名称', () => {
    expect(pipe.transform({ name: '  阀门正面  ' }, body)).toEqual({ name: '阀门正面' })
    expect(pipe.transform({ name: '' }, body)).toEqual({ name: '' })
  })

  it.each([
    ['超长', { name: '字'.repeat(VIDEO_MAX_REFERENCE_NAME + 1) }],
    ['含换行', { name: '阀门\n正面' }],
    ['含制表符', { name: '阀门\t正面' }],
    ['缺少名称', {}],
    ['类型错误', { name: 1 }],
  ])('%s时拒绝', (_label, value) => {
    expect(() => pipe.transform(value, body)).toThrow()
  })

  it('路径参数必须是 uuid', () => {
    expect(pipe.transform({ id: GENERATION_ID, imageId: IMAGE_ID }, param)).toEqual({
      id: GENERATION_ID,
      imageId: IMAGE_ID,
    })
    expect(() => pipe.transform({ id: GENERATION_ID, imageId: '../x' }, param)).toThrow()
  })

  it('校验后的参数原样交给服务', async () => {
    const rename = jest.fn().mockResolvedValue({ generationId: GENERATION_ID })
    const controller = new ReferenceImagesController(
      { rename } as unknown as ReferenceImageService,
      {} as MediaDeliveryService,
    )
    const params = pipe.transform({ id: GENERATION_ID, imageId: IMAGE_ID }, param)
    const input = pipe.transform({ name: ' 球阀 ' }, body)
    await controller.rename(params, input)
    expect(rename).toHaveBeenCalledWith(GENERATION_ID, IMAGE_ID, '球阀')
  })
})
