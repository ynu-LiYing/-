'use strict';

const form = document.querySelector('#loan-form');
const input = document.querySelector('#loan-input');
const submitButton = document.querySelector('#submit-button');
const submitLabel = document.querySelector('#submit-label');
const exampleButtons = [...document.querySelectorAll('.example-button')];
const loading = document.querySelector('#loading');
const errorBox = document.querySelector('#error');
const followUpBox = document.querySelector('#follow-up');
const results = document.querySelector('#results');

const currencyFormatter = new Intl.NumberFormat('zh-CN', {
  style: 'currency',
  currency: 'CNY',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
});

function money(value) {
  return currencyFormatter.format(value);
}

function percent(value, maximumFractionDigits = 2) {
  return new Intl.NumberFormat('zh-CN', {
    style: 'percent',
    maximumFractionDigits
  }).format(value);
}

function clearFeedback() {
  errorBox.hidden = true;
  followUpBox.hidden = true;
  errorBox.textContent = '';
  followUpBox.textContent = '';
}

function setLoading(isLoading) {
  loading.hidden = !isLoading;
  submitButton.disabled = isLoading;
  exampleButtons.forEach((button) => {
    button.disabled = isLoading;
  });
  submitLabel.textContent = isLoading ? '正在测算…' : '算出真实成本';
}

function showNotice(element, message) {
  element.textContent = message;
  element.hidden = false;
}

function appendCell(row, text) {
  const cell = document.createElement('td');
  cell.textContent = text;
  row.append(cell);
}

function renderBasis(result) {
  const { principal, periods, monthlyRate } = result.input;
  const items = [
    `每月本金 = P ÷ n = ${money(principal)} ÷ ${periods} = ${money(result.monthlyPrincipal)}`,
    `每月手续费 = P × r = ${money(principal)} × ${percent(monthlyRate, 4)} = ${money(result.monthlyFee)}`,
    `月供 = 每月本金 + 每月手续费 = ${money(result.monthlyPrincipal)} + ${money(result.monthlyFee)} = ${money(result.monthlyPayment)}`,
    `总手续费 = P × r × n = ${money(principal)} × ${percent(monthlyRate, 4)} × ${periods} = ${money(result.totalFee)}`,
    `月 IRR：${money(principal)} = Σ [${money(result.monthlyPayment)} ÷ (1 + i)^t]，t = 1…${periods}`,
    `名义年化 = 12 × ${percent(result.monthlyIRR, 4)} = ${percent(result.nominalAnnualRate)}`,
    `有效年化 = (1 + ${percent(result.monthlyIRR, 4)})^12 − 1 = ${percent(result.effectiveAnnualRate)}`
  ];
  const list = document.querySelector('#calculation-basis');
  list.replaceChildren();
  items.forEach((text) => {
    const item = document.createElement('li');
    item.textContent = text;
    list.append(item);
  });
}

function renderSchedule(schedule) {
  const body = document.querySelector('#schedule-body');
  const fragment = document.createDocumentFragment();
  schedule.forEach((entry) => {
    const row = document.createElement('tr');
    appendCell(row, `第 ${entry.period} 期`);
    appendCell(row, money(entry.principal));
    appendCell(row, money(entry.fee));
    appendCell(row, money(entry.payment));
    appendCell(row, money(entry.remainingPrincipal));
    fragment.append(row);
  });
  body.replaceChildren(fragment);
  document.querySelector('#schedule-count').textContent = `共 ${schedule.length} 期`;
}

function renderExplanation(explanation, explanationError) {
  const container = document.querySelector('#ai-explanation');
  const error = document.querySelector('#explanation-error');
  container.replaceChildren();
  error.hidden = true;
  error.textContent = '';

  if (explanation) {
    explanation.split(/\n+/).filter(Boolean).forEach((paragraph) => {
      const element = document.createElement('p');
      element.textContent = paragraph;
      container.append(element);
    });
    return;
  }
  showNotice(error, explanationError || 'AI 解释暂时不可用。');
}

function renderResults(result, explanation, explanationError) {
  document.querySelector('#monthly-payment').textContent = money(result.monthlyPayment);
  document.querySelector('#monthly-composition').textContent = `本金 ${money(result.monthlyPrincipal)} + 手续费 ${money(result.monthlyFee)}`;
  document.querySelector('#total-fee').textContent = money(result.totalFee);
  document.querySelector('#total-payment').textContent = `总还款 ${money(result.totalPayment)}`;
  document.querySelector('#effective-rate').textContent = percent(result.effectiveAnnualRate);
  document.querySelector('#nominal-rate').textContent = percent(result.nominalAnnualRate);
  document.querySelector('#effective-rate-detail').textContent = percent(result.effectiveAnnualRate);
  document.querySelector('#monthly-irr').textContent = percent(result.monthlyIRR, 4);
  renderBasis(result);
  renderSchedule(result.schedule);
  renderExplanation(explanation, explanationError);
  results.hidden = false;
}

exampleButtons.forEach((button) => {
  button.addEventListener('click', () => {
    input.value = button.dataset.example;
    clearFeedback();
    results.hidden = true;
    input.focus();
  });
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const text = input.value.trim();
  clearFeedback();
  results.hidden = true;
  if (!text) {
    showNotice(errorBox, '请先输入贷款描述。');
    input.focus();
    return;
  }

  setLoading(true);
  try {
    const response = await fetch('/api/calculate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text })
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data) {
      throw new Error(data?.error || '服务暂时不可用，请稍后重试。');
    }

    if (data.status === 'needs_info' || data.status === 'unsupported') {
      showNotice(followUpBox, data.message);
      input.focus();
      return;
    }
    if (data.status !== 'success' || !data.result) {
      throw new Error('服务返回了无法识别的结果，请重试。');
    }
    renderResults(data.result, data.explanation, data.explanationError);
    results.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (error) {
    showNotice(errorBox, error.message || '网络连接失败，请稍后重试。');
  } finally {
    setLoading(false);
  }
});
