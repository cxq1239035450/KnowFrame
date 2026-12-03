/**
 * @file Jest 配置
 * @description 单元测试放在各模块的 __test__ 目录，文件以 .spec.ts 结尾；路径别名与 tsconfig 保持一致。
 */
import type { Config } from 'jest'

const config: Config = {
  rootDir: '.',
  testEnvironment: 'node',
  moduleFileExtensions: ['ts', 'js', 'json'],
  testMatch: ['<rootDir>/src/**/__test__/**/*.spec.ts'],
  transform: { '^.+\\.ts$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.json' }] },
  moduleNameMapper: {
    '^@common/(.*)$': '<rootDir>/src/common/$1',
    '^@configs/(.*)$': '<rootDir>/src/configs/$1',
    '^@decorators/(.*)$': '<rootDir>/src/common/decorators/$1',
    '^@dtos/(.*)$': '<rootDir>/src/common/dtos/$1',
    '^@enums/(.*)$': '<rootDir>/src/enums/$1',
    '^@exceptions/(.*)$': '<rootDir>/src/common/exceptions/$1',
    '^@filters/(.*)$': '<rootDir>/src/common/filters/$1',
    '^@guards/(.*)$': '<rootDir>/src/common/guards/$1',
    '^@integrations/(.*)$': '<rootDir>/src/integrations/$1',
    '^@interceptors/(.*)$': '<rootDir>/src/common/interceptors/$1',
    '^@middlewares/(.*)$': '<rootDir>/src/common/middlewares/$1',
    '^@modules/(.*)$': '<rootDir>/src/modules/$1',
    '^@pipes/(.*)$': '<rootDir>/src/common/pipes/$1',
    '^@utils/(.*)$': '<rootDir>/src/utils/$1',
  },
  collectCoverageFrom: ['src/**/*.ts', '!src/**/__test__/**', '!src/migrations/**', '!src/main.ts', '!src/worker.ts'],
  coverageDirectory: 'coverage',
}

export default config
