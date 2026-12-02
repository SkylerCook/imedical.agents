# 业务文档生成

用模板、代码、界面截图、文字说明和已有文档生成面向用户的交付材料。配置菜单介绍内置内容指引。纳标材料及其他业务文档按用户给出的模板与证据组织。

## 使用

由项目按[插件按需部署](../../docs/guides/plugin-deployment.md)接入。启用后调用 [generate-document](skills/generate-document/SKILL.md)。编辑和渲染使用宿主已有的对应文件能力。

- `$generate-document --cfm 为「〔菜单名称〕」生成配置菜单功能介绍，使用附件 Word 模板、截图和当前代码。`
- 「参考上次纳标模板，依据这次已确认的范围和验收记录生成纳标材料。」

模板按技能中的选择顺序使用。配置菜单介绍、纳标材料及其他适合通用版式的 Word 文档可共用[公司公共 Word 模板](../../vendor/word-templates/README.md)。已部署项目正常更新能力包后取得模板，落点为 `.agents/vendor/word-templates/`。
