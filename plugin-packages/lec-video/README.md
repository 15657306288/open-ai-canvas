# Lec API Videos

Lec Seedance 使用 `images` 数组承载参考图，提示词按发送顺序从 `@图片1` 开始引用。编号模型和各自的图片上限列在 `videoReferences.models`。

后端从生成的 `lec-video.yingce-plugin` 包加载，不依赖系统内置 `host:` 适配器。

完整接口见 [docs/interface.md](docs/interface.md)。
