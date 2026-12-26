'use strict';

const http = require('node:http');
const path = require('node:path');
const { readFile } = require('node:fs/promises');
const { calculateLoan } = require('./calculator');
const {
  DeepSeekError,
  extractLoanParameters,
  generateLoanExplanation
} = require('./llm');

const PUBLIC_DIRECTORY = path.join(__dirname, 'public');
const STATIC_FILES = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/index.html', ['index.html', 'text/html; charset=utf-8']],
  ['/styles.css', ['styles.css', 'text/css; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']]
]);
const MAX_BODY_BYTES = 32 * 1024;

class HttpError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.statusCode = statusCode;
  }
}

function sendJson(response, statusCode, value) {
  const body = JSON.stringify(value);
  response.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store'
  });
  response.end(body);
}

async function readJson(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) {
      throw new HttpError(413, '输入内容过长，请精简后重试');
    }
    chunks.push(chunk);
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HttpError(400, '请求必须是有效的 JSON');
  }
}

function missingResponse(extraction) {
  const labels = {
    principal: '本金',
    periods: '期数',
    monthlyRate: '月费率',
    repaymentMethod: '还款方式'
  };
  const missing = Object.keys(labels).filter((field) => extraction[field] === null);
  if (!missing.length) {
    return null;
  }

  const missingLabels = missing.map((field) => labels[field]);
  const message = missing.length === 1 && missing[0] === 'periods'
    ? '还缺少期数：请告诉我分多少期还款，例如“分 12 期”。'
    : `还缺少${missingLabels.join('、')}。请补充后重新提交。`;
  return { status: 'needs_info', missing, message };
}

function unsupportedResponse(method) {
  const messages = {
    interest_only: '暂不支持先息后本，目前仅支持等本等息或手续费分期。',
    upfront_fee: '暂不支持一次性手续费，目前仅支持按月收取手续费的等本等息或手续费分期。',
    early_repayment: '暂不支持包含提前还款的场景，目前仅支持按约定期数还款的等本等息或手续费分期。',
    other: '暂不支持这种还款方式，目前仅支持等本等息或手续费分期。'
  };
  return messages[method]
    ? { status: 'unsupported', message: messages[method] }
    : null;
}

async function handleCalculate(request, response) {
  const body = await readJson(request);
  if (!body || typeof body.text !== 'string' || !body.text.trim()) {
    throw new HttpError(400, '请输入贷款描述');
  }
  const text = body.text.trim();
  if (text.length > 2000) {
    throw new HttpError(400, '贷款描述不能超过 2000 个字符');
  }

  const extraction = await extractLoanParameters(text);
  const unsupported = unsupportedResponse(extraction.repaymentMethod);
  if (unsupported) {
    sendJson(response, 200, unsupported);
    return;
  }

  const needsInfo = missingResponse(extraction);
  if (needsInfo) {
    sendJson(response, 200, needsInfo);
    return;
  }

  const result = calculateLoan({
    principal: extraction.principal,
    periods: extraction.periods,
    monthlyRate: extraction.monthlyRate
  });

  let explanation = null;
  let explanationError = null;
  try {
    explanation = await generateLoanExplanation(result);
  } catch (error) {
    if (!(error instanceof DeepSeekError)) {
      throw error;
    }
    explanationError = 'AI 解释暂时不可用，以上测算结果不受影响。';
  }

  sendJson(response, 200, { status: 'success', result, explanation, explanationError });
}

async function serveStatic(pathname, response) {
  const file = STATIC_FILES.get(pathname);
  if (!file) {
    throw new HttpError(404, '页面不存在');
  }
  const [fileName, contentType] = file;
  try {
    const content = await readFile(path.join(PUBLIC_DIRECTORY, fileName));
    response.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': content.length,
      'X-Content-Type-Options': 'nosniff'
    });
    response.end(content);
  } catch {
    throw new HttpError(500, '页面暂时无法加载');
  }
}

function createAppServer() {
  return http.createServer(async (request, response) => {
    try {
      const pathname = new URL(request.url, 'http://localhost').pathname;
      if (pathname === '/api/calculate') {
        if (request.method !== 'POST') {
          throw new HttpError(405, '该接口仅支持 POST 请求');
        }
        await handleCalculate(request, response);
        return;
      }
      if (request.method !== 'GET') {
        throw new HttpError(405, '仅支持 GET 请求');
      }
      await serveStatic(pathname, response);
    } catch (error) {
      if (response.headersSent) {
        response.end();
        return;
      }
      const knownError = error instanceof HttpError || error instanceof DeepSeekError;
      const statusCode = knownError ? error.statusCode : 500;
      const message = knownError ? error.message : '服务暂时不可用，请稍后重试';
      sendJson(response, statusCode, { status: 'error', error: message });
    }
  });
}

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error('PORT 必须是有效的端口号');
  }
  createAppServer().listen(port, () => {
    console.log(`贷款真实成本测算助手：http://localhost:${port}`);
  });
}

module.exports = { createAppServer };
