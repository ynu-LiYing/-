'use strict';

const MAX_PERIODS = 1200;

function validateInputs(principal, periods, monthlyRate) {
  if (!Number.isFinite(principal) || principal <= 0) {
    throw new RangeError('本金必须是大于 0 的有限数字');
  }
  if (!Number.isInteger(periods) || periods < 1 || periods > MAX_PERIODS) {
    throw new RangeError(`期数必须是 1 到 ${MAX_PERIODS} 的整数`);
  }
  if (!Number.isFinite(monthlyRate) || monthlyRate < 0) {
    throw new RangeError('月费率必须是大于或等于 0 的有限数字');
  }
}

function presentValue(payment, periods, monthlyRate) {
  if (monthlyRate === 0) {
    return payment * periods;
  }
  return payment * (1 - Math.pow(1 + monthlyRate, -periods)) / monthlyRate;
}

function solveMonthlyIRR(principal, periods, monthlyPayment) {
  const totalPayment = monthlyPayment * periods;
  if (Math.abs(totalPayment - principal) <= Number.EPSILON * principal * periods) {
    return 0;
  }
  if (totalPayment < principal) {
    throw new RangeError('等额现金流不足以覆盖本金，无法计算月 IRR');
  }

  let low = 0;
  let high = 1;
  while (presentValue(monthlyPayment, periods, high) > principal) {
    high *= 2;
    if (high > 1024) {
      throw new RangeError('月 IRR 超出可计算范围');
    }
  }

  for (let iteration = 0; iteration < 200; iteration += 1) {
    const middle = (low + high) / 2;
    if (presentValue(monthlyPayment, periods, middle) > principal) {
      low = middle;
    } else {
      high = middle;
    }
    if (high - low < 1e-13) {
      break;
    }
  }
  return (low + high) / 2;
}

function calculateLoan({ principal, periods, monthlyRate }) {
  validateInputs(principal, periods, monthlyRate);

  const monthlyPrincipal = principal / periods;
  const monthlyFee = principal * monthlyRate;
  const monthlyPayment = monthlyPrincipal + monthlyFee;
  const totalFee = principal * monthlyRate * periods;
  const totalPayment = principal + totalFee;
  const monetaryValues = [monthlyPrincipal, monthlyFee, monthlyPayment, totalFee, totalPayment];
  if (!monetaryValues.every(Number.isFinite)) {
    throw new RangeError('输入数值过大，无法得到有限的计算结果');
  }
  const monthlyIRR = monthlyRate === 0
    ? 0
    : solveMonthlyIRR(principal, periods, monthlyPayment);
  const nominalAnnualRate = 12 * monthlyIRR;
  const effectiveAnnualRate = Math.pow(1 + monthlyIRR, 12) - 1;

  const schedule = Array.from({ length: periods }, (_, index) => {
    const period = index + 1;
    return {
      period,
      principal: monthlyPrincipal,
      fee: monthlyFee,
      payment: monthlyPayment,
      remainingPrincipal: period === periods
        ? 0
        : Math.max(0, principal - monthlyPrincipal * period)
    };
  });

  return {
    input: { principal, periods, monthlyRate },
    monthlyPrincipal,
    monthlyFee,
    monthlyPayment,
    totalFee,
    totalPayment,
    monthlyIRR,
    nominalAnnualRate,
    effectiveAnnualRate,
    schedule
  };
}

module.exports = { calculateLoan, solveMonthlyIRR };
