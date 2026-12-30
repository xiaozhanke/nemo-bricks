# 尼莫 · 积木工坊

一个基于 Three.js + React 构建的 3D 交互式尼莫积木网页（4,087 块实体级咬合积木，10 步逐层组装），支持新年礼盒开箱、逐层零悬置拼搭、语义结构爆炸拆解、3D 零件盘点、物理推倒复原与纪念卡/透明图导出。

![尼莫成品预览](./docs/preview.png)

## 本地运行

需要 Node.js 22+（支持 `--experimental-strip-types` 运行校验脚本）。

```bash
npm install
npm run dev
```

启动后按终端提示地址在浏览器打开（默认 `http://localhost:5173/`）。

## 常用命令

```bash
npm run build            # 生产构建（输出至 dist/）
npm run preview          # 预览生产构建
npm run verify:blueprint # 校验 3D 蓝图结构连通性与对称性
npm run verify:plan      # 校验 10 步 / 106 节拼搭计划零悬空
```
