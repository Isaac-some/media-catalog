# 影视资源库的历史回归检查

本次核对以公开仓库从首次提交到 `dc5be87` 的 8 次提交为界。依据包括提交说明、代码差异、旧测试和当前测试。首次提交已经包含部分修复，无法从 Git 反推出更早的全部故障。下表记录能从现有材料确认的规则变动，功能新增与缺陷修复分别说明。

在项目根目录运行 `node tests/properties.mjs`。默认种子为 `20261230`。失败信息包含规则名、种子、输入和差异，设置 `PROPERTY_SEED` 可复现同一批生成数据。脚本在本地 Chrome 中使用真实网页脚本与本地 SQLite 查询接口，禁止向外部平台发起请求。输出的数字是断言执行次数，同一属性可以检查多条记录。

| 提交 | 行为变动 | 属性测试中的核对方法和代表性检查名 |
| --- | --- | --- |
| b591126 | 奠定按词条检索、同一文件满足全部条件、统一选版和手选字段的规则 | 按源记录重算尺寸、格式、缺集和版本，逐一试选同一规格，随机抽取字段核对 CSV 与 JSON。见 `single-file conditions`、`uniform version and no fallback`、`CSV chosen fields only`。 |
| 5b1ae3a | 修正单集配图和封面回退，图片改为按需加载 | 遍历各集，封面只能来自本集剧照。没有剧照时标记整剧封面。检查缩略图交给延迟加载逻辑。见 `episode still belongs to episode`、`lazy thumbnail and marked fallback`。 |
| e8ff697 | 单集文件核对与整季选版分离，新增内网样本模式 | 对比剧、季及特别篇的各版缺集，核对未核实总数时不能宣称齐全。构造同名演员和同编号的电影、剧，校验外部资料编号与预览地址隔离。见 `API vs browser coverage`、`checkOffline`。 |
| 2c7f4e3 | 纠正默认勾选和导出范围，扩大到整剧须确认 | 生成资料层级、视图、分页和勾选组合。独立重算选取范围、原件、用途和父级。只有确认扩大才加入未命中内容，恢复后与最初一致。见 `scope follows visible selection`、`restore exact selection`、`reference closure`。 |
| 9f70b61 | 合并新作品，电影和剧按身份区分，站外链接独立展示 | 遍历作品名称和别名索引，校验同名词条仍指向所选作品。检查所有来源记录无误，不能当作文件。见 `title index`、`identity survives same-name selection`、`external links stay references`。 |
| 5b52264 | 首页和旧入口默认展示全部作品，取消单独的新入库列表 | 从旧链接进入，反复切换电影、剧和全部，按原始作品编号逐一对照。见 `full shelf on legacy link`、`shelf partition`。 |
| 1e9f302 | 曾以本地目录提供片段，后由在线播放取代 | 继续验证按作品类型加编号关联、浏览时不创建播放器、预览和交付地址隔离。目录选择与清单解析已删除，旧目录测试不再适用。见 `no directory or player on browse`、`stream and export separated`。 |
| dc5be87 | 作品预览可检索和导出。演员检索直接包含参演作品的公共素材 | 全量核对每部新增作品只有一条模拟片段。按演员表和客串名单重算海报、背景图、标志、片段、剧照和正片，比较连写、加号、词条和分类。见 `one preview per imported work`、`cast vs original lists`、`adding a category only narrows`。 |

## 本次发现的反例

- 输入「教父 1972」时，旧规则把四位年份误当成编号。现在对所有带日期作品同时测试裸年份和带“年”的形式。
- 某些 5 秒演示视频有 MP4 格式，却没有核实原件规格。原先检索不命中，覆盖统计仍可能算作达标。现在逐条检查、跨季核对，并和本地接口比较。
- 在另一次检索中勾选，返回之前的检索后再选中并取消同一项，之前的累计选择可能丢失。现在分别检查返回上一步和连续切换超过 50 次两条路径。

## 验证边界

生成测试会随机抽取演员、筛选条件、明细和字段，在全部现有季集和作品上检查若干固定属性。外部平台可播放性、真实生产数据的字段含义和所有可能输入均超出这组检查的结论范围。保留 `server/tests.mjs`、`browser.mjs`、`batch.mjs` 和 `work-previews.mjs` 检查接口、实际点击、下载和播放器释放。
