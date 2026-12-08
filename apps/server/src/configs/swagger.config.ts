/**
 * @file Swagger 文档配置
 * @description 生成 OpenAPI 文档并挂载到 /api/docs，供前端与外部 Agent 对接。
 */
import type { INestApplication } from '@nestjs/common'
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger'
import { cleanupOpenApiDoc } from 'nestjs-zod'

export const SWAGGER_PATH = 'api/docs'

export function setupSwagger(app: INestApplication): void {
  const options = new DocumentBuilder()
    .setTitle('KnowFrame API')
    .setDescription(
      '情报中心、知识库与入库审批、视频分析、视频生成与发布接口。所有响应统一包裹为 { code, msg, data, requestId }。',
    )
    .setVersion('1.0.0')
    .build()
  const document = cleanupOpenApiDoc(SwaggerModule.createDocument(app, options))
  SwaggerModule.setup(SWAGGER_PATH, app, document, { jsonDocumentUrl: `${SWAGGER_PATH}-json` })
}
