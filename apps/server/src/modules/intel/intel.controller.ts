/**
 * @file 情报控制器
 * @description 提供情报资料分页查询接口。
 */
import { Controller, Get, Query } from '@nestjs/common'
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger'
import type { IntelItem, PageResult } from '@knowframe/shared'
import { IntelItemPageDto, IntelListQueryDto } from './dto/intel.dto'
import { IntelService } from './intel.service'

@ApiTags('情报中心')
@Controller('intel-items')
export class IntelController {
  constructor(private readonly intelService: IntelService) {}

  @ApiOperation({ summary: '情报资料列表' })
  @ApiOkResponse({ type: IntelItemPageDto })
  @Get()
  list(@Query() query: IntelListQueryDto): Promise<PageResult<IntelItem>> {
    return this.intelService.list(query)
  }
}
