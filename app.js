'use strict';
const form = document.getElementById('finance-form');
const [amount, rate, months, transactionDate] = ['amount', 'rate', 'months', 'transaction-date'].map(id => document.getElementById(id));
const [lossOutput, principalOutput, installmentsOutput, duration] = ['merchant-loss', 'principal', 'effective-months', 'duration'].map(id => document.getElementById(id));
const outputs = ['payment', 'profit', 'total'].map(id => document.getElementById(id));
const principalBar = document.getElementById('principal-bar');
const error = document.getElementById('error');
const presets = document.querySelectorAll('[data-months]');
const format = new Intl.NumberFormat('en-US', {minimumFractionDigits: 3, maximumFractionDigits: 3});
let originalMonths = months.value;

function localToday() {
  const date = new Date();
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map(part => String(part).padStart(2, '0')).join('-');
}

function parse(value) {
  const normalized = value.trim().replace(/[٠-٩]/g, c => c.charCodeAt(0) - 1632)
    .replace(/[۰-۹]/g, c => c.charCodeAt(0) - 1776).replace(/٫/g, '.');
  return /^\d+(?:\.\d+)?$/.test(normalized) ? Number(normalized) : NaN;
}

function update(showErrors = true, editingMonths = false) {
  const amountValue = parse(amount.value);
  const rateValue = parse(rate.value);
  const enteredMonths = parse(originalMonths);
  const validAmount = Number.isFinite(amountValue) && amountValue > 0;
  const validRate = Number.isFinite(rateValue) && rateValue >= 0;
  const validMonths = Number.isSafeInteger(enteredMonths) && enteredMonths > 0;
  const validDate = transactionDate.validity.valid;
  const transactionDay = validDate ? Number(transactionDate.value.slice(-2)) : 1;
  const effective = validMonths && validDate
    ? calculateFinance.effectiveMonths(enteredMonths, transactionDay)
    : NaN;
  if (!editingMonths) {
    months.value = Number.isNaN(effective) ? originalMonths : String(effective);
  }
  const loss = validAmount ? calculateFinance.merchantLoss(amountValue) : NaN;
  const principal = amountValue + loss;

  lossOutput.value = validAmount ? format.format(loss) : '—';
  principalOutput.value = validAmount ? format.format(principal) : '—';
  installmentsOutput.value = effective > 0 ? effective : '—';
  duration.value = '—';
  if (effective > 0) {
    const years = Math.floor(effective / 12);
    const remaining = effective % 12;
    duration.value = [years ? `${years} سنة` : '', remaining ? `${remaining} شهر` : ''].filter(Boolean).join(' و ');
  }
  presets.forEach(button => {
    const presetMonths = Number(button.dataset.months);
    button.textContent = calculateFinance.effectiveMonths(presetMonths, transactionDay);
    button.setAttribute('aria-pressed', String(presetMonths === enteredMonths));
  });

  const invalidFields = [
    [amount, !validAmount, 'أدخل مبلغ تمويل موجباً.'],
    [rate, !validRate, 'أدخل نسبة سنوية تساوي صفراً أو أكثر.'],
    [transactionDate, !validDate, 'أدخل تاريخ معاملة صالحاً.'],
    [months, !validMonths || effective === 0, validMonths
      ? 'بعد خصم شهر، يجب أن تبقى مدة السداد شهراً واحداً على الأقل.'
      : 'أدخل مدة بالأشهر بقيمة صحيحة موجبة.'],
  ];
  const firstError = invalidFields.find(([, invalid]) => invalid);
  invalidFields.forEach(([field, invalid]) => {
    field.setAttribute('aria-invalid', String(showErrors && invalid));
  });
  outputs.forEach(output => { output.value = '—'; });
  principalBar.style.width = '0%';
  error.textContent = '';
  if (firstError) {
    if (showErrors) error.textContent = firstError[2];
    return;
  }

  try {
    const result = calculateFinance(principal, rateValue, effective);
    outputs.forEach(output => { output.value = format.format(result[output.id]); });
    principalBar.style.width = `${principal / result.total * 100}%`;
  } catch {
    error.textContent = 'القيم أكبر من نطاق الحساب. يرجى تقليلها.';
  }
}

presets.forEach(button => button.addEventListener('click', () => {
  originalMonths = button.dataset.months;
  update();
}));
form.addEventListener('input', event => {
  const editingMonths = event.target === months;
  if (editingMonths) originalMonths = months.value;
  update(true, editingMonths);
});
months.addEventListener('change', () => update());
transactionDate.addEventListener('change', () => update());
form.addEventListener('submit', event => {
  event.preventDefault();
  update();
});
form.addEventListener('reset', event => {
  event.preventDefault();
  amount.value = '';
  originalMonths = '';
  rate.value = rate.defaultValue;
  transactionDate.value = localToday();
  update(false);
  amount.focus();
});
transactionDate.value = localToday();
update();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
