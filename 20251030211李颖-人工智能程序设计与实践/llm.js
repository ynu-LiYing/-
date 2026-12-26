'use strict';

const DEFAULT_BASE_URL = 'https://api.deepseek.com';
const DEFAULT_MODEL = 'deepseek-flash';
const METHODS = new Set([
  'fee_installment',
  'interest_only',
  'upfront_fee',
  'early_repayment',
  'other'
]);

class DeepSeekError extends Error {
  constructor(message, statusCode = 502) {
    super(message);
    this.name = 'DeepSeekError';
    this.statusCode = statusCode;
  }
}

function getConfig() {
  const apiKey = process.env.DEEPSEEK_API_KEY;
  if (!apiKey) {
    throw new DeepSeekError('服务端未配置 DEEPSEEK_API_KEY，暂时无法使用 AI 测算', 503);
  }
  return {
    apiKey,
    model: process.env.DEEPSEEK_MODEL || DEFAULT_MODEL,
    baseUrl: (process.env.DEEPSEEK_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, '')
  };
}

async function requestChat({ messages, json = false, temperature = 0, maxTokens = 800 }) {
  const { apiKey, model, baseUrl } = getConfig();
  const body = {
    model,
    messages,
    temperature,
    max_tokens: maxTokens
  };
  if (json) {
    body.response_format = { type: 'json_object' };
  }

  let response;
  try {
    response = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30000)
    });
  } catch {
    throw new DeepSeekError('无法连接 DeepSeek，请检查网络后重试');
  }

  if (!response.ok) {
    throw new DeepSeekError(`DeepSeek 请求失败（HTTP ${response.status}），请稍后重试`);
  }

  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new DeepSeekError('DeepSeek 返回了无法读取的响应');
  }

  const content = payload?.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content.trim()) {
    throw new DeepSeekError('DeepSeek 响应中缺少有效内容');
  }
  return content.trim();
}

function invalidExtraction() {
  return new DeepSeekError('AI 返回的参数未通过校验，请重新描述后再试');
}

function validateExtraction(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw invalidExtraction();
  }

  const fields = ['principal', 'periods', 'monthlyRate', 'repaymentMethod'];
  const keys = Object.keys(value);
  if (keys.length !== fields.length || fields.some((field) => !Object.hasOwn(value, field))) {
    throw invalidExtraction();
  }

  const { principal, periods, monthlyRate, repaymentMethod } = value;
  if (principal !== null && (!Number.isFinite(principal) || principal <= 0)) {
    throw invalidExtraction();
  }
  if (periods !== null && (!Number.isInteger(periods) || periods < 1 || periods > 1200)) {
    throw invalidExtraction();
  }
  if (monthlyRate !== null && (!Number.isFinite(monthlyRate) || monthlyRate < 0)) {
    throw invalidExtraction();
  }
  if (repaymentMethod !== null && !METHODS.has(repaymentMethod)) {
    throw invalidExtraction();
  }

  return { principal, periods, monthlyRate, repaymentMethod };
}

async function extractLoanParameters(text) {
  const content = await requestChat({
    json: true,
    maxTokens: 400,
    messages: [
      {
        role: 'system',
        content: [
          '你是贷款参数抽取器，不进行任何计算。只输出一个严格 JSON 对象，不要使用 Markdown 或补充文字。',
          'JSON 必须且只能包含 principal、periods、monthlyRate、repaymentMethod 四个字段。',
          'principal 是大于 0 的本金数字；periods 是正整数期数；monthlyRate 是月费率的小数，例如 0.6% 写成 0.006。无法确定的数字填 null，不得猜测或换算成年费率。',
          'repaymentMethod 只能取 fee_installment、interest_only、upfront_fee、early_repayment、other 或 null。',
          '等本等息、手续费分期、每月按原始本金收手续费均填 fee_installment；只提到“月费率/月手续费率”且未说明其他还款方式时，也按 fee_installment 抽取。',
          '先息后本填 interest_only；一次性手续费填 upfront_fee；涉及提前还款填 early_repayment；其他还款方式填 other；确实无法判断时才填 null。'
        ].join('\n')
      },
      { role: 'user', content: text }
    ]
  });

  let parsed;
  try {
    parsed = JSON.parse(content);
  } catch {
    throw invalidExtraction();
  }
  return validateExtraction(parsed);
}

async function generateLoanExplanation(result) {
  const money = (value) => `${value.toFixed(2)} 元`;
  const percent = (value) => `${(value * 100).toFixed(2)}%`;
  const verified = {
    本金: money(result.input.principal),
    期数: `${result.input.periods} 期`,
    月费率: percent(result.input.monthlyRate),
    每月本金: money(result.monthlyPrincipal),
    每月手续费: money(result.monthlyFee),
    月供: money(result.monthlyPayment),
    总手续费: money(result.totalFee),
    总还款额: money(result.totalPayment),
    月IRR: percent(result.monthlyIRR),
    名义年化: percent(result.nominalAnnualRate),
    有效年化: percent(result.effectiveAnnualRate)
  };

  return requestChat({
    temperature: 0.2,
    maxTokens: 800,
    messages: [
      {
        role: 'system',
        content: '你用通俗中文解释已经核算的贷款结果，不负责计算。只能使用用户提供的数字，不得修改、推测或新增任何数字。直接沿用输入中带单位的金额和百分比，不要转成小数或增加精度。用 2 至 4 个短段说明月供组成、总手续费，以及为什么有效年化明显高于“月费率 × 12”。不要输出 JSON、Markdown 表格或公式推导。'
      },
      {
        role: 'user',
        content: `以下是服务端已经算好的数字，费率字段均为小数：${JSON.stringify(verified)}`
      }
    ]
  });
}

module.exports = {
  DeepSeekError,
  extractLoanParameters,
  generateLoanExplanation,
  validateExtraction
};
