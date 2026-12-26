'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { calculateLoan, solveMonthlyIRR } = require('../calculator');

function closeTo(actual, expected, tolerance = 1e-9) {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `expected ${actual} to be within ${tolerance} of ${expected}`
  );
}

test('12000 元、12 期、月费率 0.6% 的示例结果正确', () => {
  const result = calculateLoan({ principal: 12000, periods: 12, monthlyRate: 0.006 });

  closeTo(result.monthlyPrincipal, 1000);
  closeTo(result.monthlyFee, 72);
  closeTo(result.monthlyPayment, 1072);
  closeTo(result.totalFee, 864);
  closeTo(result.totalPayment, 12864);
  assert.equal(result.schedule.length, 12);
  assert.equal(result.schedule[0].period, 1);
  closeTo(result.schedule[0].remainingPrincipal, 11000);
  closeTo(result.schedule[11].remainingPrincipal, 0);
});

test('月 IRR 使等额还款现金流的现值等于本金', () => {
  const result = calculateLoan({ principal: 12000, periods: 12, monthlyRate: 0.006 });
  const presentValue = result.schedule.reduce((sum, entry) => {
    return sum + entry.payment / Math.pow(1 + result.monthlyIRR, entry.period);
  }, 0);

  closeTo(presentValue, 12000, 1e-7);
  closeTo(result.nominalAnnualRate, result.monthlyIRR * 12);
  closeTo(result.effectiveAnnualRate, Math.pow(1 + result.monthlyIRR, 12) - 1);
  assert.ok(result.effectiveAnnualRate > result.nominalAnnualRate);
  assert.ok(result.monthlyIRR > 0.006);
});

test('零费率时无手续费且 IRR 为零', () => {
  const result = calculateLoan({ principal: 10000, periods: 7, monthlyRate: 0 });

  closeTo(result.monthlyPayment, 10000 / 7);
  closeTo(result.totalFee, 0);
  closeTo(result.totalPayment, 10000);
  assert.equal(result.monthlyIRR, 0);
  assert.equal(result.nominalAnnualRate, 0);
  assert.equal(result.effectiveAnnualRate, 0);
});

test('单期现金流的月 IRR 等于月费率', () => {
  const result = calculateLoan({ principal: 5000, periods: 1, monthlyRate: 0.012 });

  closeTo(result.monthlyPayment, 5060);
  closeTo(result.monthlyIRR, 0.012);
  closeTo(result.nominalAnnualRate, 0.144);
  closeTo(result.effectiveAnnualRate, Math.pow(1.012, 12) - 1);
});

test('每期本金和手续费之和等于月供，期末本金归零', () => {
  const result = calculateLoan({ principal: 9876, periods: 13, monthlyRate: 0.0045 });
  let principalSum = 0;
  let feeSum = 0;

  for (const entry of result.schedule) {
    closeTo(entry.principal + entry.fee, entry.payment);
    closeTo(entry.payment, result.monthlyPayment);
    principalSum += entry.principal;
    feeSum += entry.fee;
  }
  closeTo(principalSum, 9876);
  closeTo(feeSum, result.totalFee);
  assert.equal(result.schedule.at(-1).remainingPrincipal, 0);
});

test('拒绝无效本金、期数和月费率', () => {
  const invalidInputs = [
    { principal: 0, periods: 12, monthlyRate: 0.006 },
    { principal: -100, periods: 12, monthlyRate: 0.006 },
    { principal: Number.NaN, periods: 12, monthlyRate: 0.006 },
    { principal: 12000, periods: 0, monthlyRate: 0.006 },
    { principal: 12000, periods: 12.5, monthlyRate: 0.006 },
    { principal: 12000, periods: 1201, monthlyRate: 0.006 },
    { principal: 12000, periods: 12, monthlyRate: -0.001 },
    { principal: 12000, periods: 12, monthlyRate: Number.POSITIVE_INFINITY },
    { principal: Number.MAX_VALUE, periods: 12, monthlyRate: 1 }
  ];

  invalidInputs.forEach((input) => {
    assert.throws(() => calculateLoan(input), RangeError);
  });
});

test('IRR 求解器拒绝不能覆盖本金的现金流', () => {
  assert.throws(() => solveMonthlyIRR(1000, 12, 80), RangeError);
});
