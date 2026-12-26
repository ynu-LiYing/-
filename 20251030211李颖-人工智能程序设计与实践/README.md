# 分期 / 消费贷真实成本测算助手

一个面向普通消费者、金融学习者与产品演示者的中文单页网页应用。把“借多少钱、分几期、月费率多少”等自然语言描述，转换为清晰的月供、总手续费、每期明细和真实年化成本，帮助用户避免只比较名义费率或每月月供。

项目使用 Node.js 内置模块与原生 HTML/CSS/JavaScript，零 npm 运行依赖；数字由服务端代码计算，AI 只负责参数抽取和通俗解释。

![完整测算结果](docs/screenshots/02-result.png)

## 环境要求

- Node.js 18 或更高版本（开发与测试使用 Node.js 26）。
- 一个 DeepSeek API Key。没有密钥时，计算模块和单元测试仍可独立运行，但网页测算接口会明确提示服务端未配置密钥。

## 配置 DeepSeek

在启动服务的同一终端中设置环境变量。Windows PowerShell 示例：

```powershell
$env:DEEPSEEK_API_KEY = "请替换为你自己的 DeepSeek API Key"
```

可选配置：

```powershell
$env:DEEPSEEK_MODEL = "deepseek-flash"
$env:DEEPSEEK_BASE_URL = "https://api.deepseek.com"
```

- `DEEPSEEK_API_KEY`：必需，仅从环境变量读取，不要写入源码、README、截图或提交到 Git。
- `DEEPSEEK_MODEL`：可选，默认 `deepseek-flash`。
- `DEEPSEEK_BASE_URL`：可选，默认 `https://api.deepseek.com`，用于覆盖 API 基础地址。

## 启动与测试

在项目目录执行：

```powershell
npm start
```

然后访问 `http://localhost:3000`。可通过 `PORT` 环境变量修改端口。项目没有 npm 运行依赖，无需安装第三方包。

运行 Node.js 内置 `node:test` 单元测试：

```powershell
npm test
```

## 功能流程

1. 用户输入自然语言贷款描述，也可选择页面提供的示例。
2. 服务端请求 DeepSeek，将本金、期数、月费率和还款方式抽取为严格 JSON。
3. 服务端校验 JSON 结构、字段类型和所有数值；参数缺失时追问，不支持的场景会明确说明。
4. 独立的纯 JavaScript 计算模块生成月供、总手续费、现金流明细与利率，不信任模型进行计算。
5. DeepSeek 仅根据已经核算的数字生成中文通俗解释。
6. 页面展示结果卡、名义与有效年化、公式代入、每期明细、AI 解释和适用范围说明。

## 计算公式与口径

记：

- `P`：原始本金；
- `n`：期数；
- `r`：月费率（小数，例如 0.6% 为 0.006）；
- `M`：每月月供；
- `i`：月内部收益率（月 IRR）。

目前支持等本等息 / 手续费分期：

```text
每月本金 = P / n
每月手续费 = P × r
月供 M = P / n + P × r
总手续费 = P × r × n
总还款额 = P + 总手续费
```

月 IRR 使用初始取得本金、之后每期偿还等额月供的现金流，按下式通过数值方法求解：

```text
P = Σ [M / (1 + i)^t]，t = 1, 2, …, n
```

年化口径：

```text
名义年化 = 12 × i
有效年化 = (1 + i)^12 − 1
```

页面中的“真实年化”采用有效年化口径。由于手续费按原始本金收取，而本金逐期偿还，不能直接把月费率乘以 12 当作真实年化成本。

### 示例

输入：本金 12000 元、12 期、月费率 0.6%、等本等息。

应得：每月本金 1000 元、每月手续费 72 元、月供 1072 元、总手续费 864 元。

## 局限

- 仅支持按约定期数还款的等本等息 / 手续费分期。
- 暂不支持先息后本、一次性手续费、提前还款及其他还款方式。
- 本金、期数、月费率或还款方式缺失时需要补充；缺少期数时会明确追问。
- 结果用于理解与支持的场景内比较贷款成本，不覆盖其他费用或合同中的特殊条款。

## 演示截图

- [首页与输入区](docs/screenshots/01-home.png)
- [完整测算结果、公式、12 期明细与 AI 解释](docs/screenshots/02-result.png)
- [缺少期数时追问](docs/screenshots/03-missing-period.png)
- [先息后本场景明确提示暂不支持](docs/screenshots/04-unsupported.png)

手绘设计稿见 [docs/design-draft.jpg](docs/design-draft.jpg)，完整报告见 [报告.md](报告.md)。

## 仓库结构

```text
server.js              本地网页服务与 API 流程
calculator.js          可独立测试的贷款计算
llm.js                 DeepSeek 参数抽取与解释
public/                单页前端
test/                  自动测试
docs/                  设计稿与运行截图
test-results/          脱敏运行记录
```

