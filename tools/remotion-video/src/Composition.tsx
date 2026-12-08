/**
 * @file Remotion 示例合成
 * @description Remotion 项目自带的空白示例合成，供 Remotion Studio 预览；KnowFrame 的渲染任务不使用它，每个任务在 jobs/<jobKey>/ 下生成独立入口。
 */
import { CalculateMetadataFunction, Composition } from "remotion";

type Props = {};

const calculateMetadata: CalculateMetadataFunction<Props> = () => {
  return {};
};

export const MyComposition = () => {
  return (
    <Composition
      id="MyComp"
      component={MyComponent}
      durationInFrames={60}
      fps={30}
      width={1280}
      height={720}
      calculateMetadata={calculateMetadata}
    />
  );
};

export const MyComponent: React.FC<Props> = () => {
  return null;
};
