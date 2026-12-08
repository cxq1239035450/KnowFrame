/**
 * @file Remotion 示例根组件
 * @description 注册示例合成，供 `npm run dev` 打开 Remotion Studio 时使用。
 */
import { MyComposition } from "./Composition";

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <MyComposition />
    </>
  );
};
