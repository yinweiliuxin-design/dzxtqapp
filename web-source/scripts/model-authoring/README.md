# 手型模型制作工具

原始 MIT 网格、许可、当前姿态参数与接触点记录位于 `assets-src/webxr-hand`。不包含真人扫描、动作捕捉或用户照片。

在应用根目录执行 `node scripts/model-authoring/build-hand-data.cjs <应用根目录绝对路径>`，可从当前已保存参数重建运行时数据。之后执行 `node scripts/build-worker.cjs`。打包器不要求 NumPy。

重新拟合姿态时才需要 Python 与 requirements.txt 中的 NumPy：先运行 fit-hand.py，再运行 fit-left-hand.py。两者读写 assets-src/webxr-hand；内部约束值不是人体实测精度。需要重选右手接触面时，使用 `node scripts/model-authoring/export-bind-contacts.mjs <应用根目录绝对路径>`，然后重新拟合并重新生成数据。

运行 `node scripts/export-technique-models.mjs <输出目录绝对路径>` 导出七个带关节动画的 GLB。修改模型后还需重新渲染教学帧并更新 MANIFEST、执行几何接触、教学和离线测试。渲染工具作为本次正式交付的 render-teaching-frames.cjs 保存，使用隔离本地预览和 Chromium。
