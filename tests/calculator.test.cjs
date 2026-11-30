const test = require('node:test');
const assert = require('node:assert/strict');
const calculate = require('../calculator.js');
const close = (a,b,tolerance=1e-8)=>assert.ok(Math.abs(a-b)<tolerance,`${a} != ${b}`);
test('zero interest: exact principal and zero profit',()=>{const x=calculate(10000,0,60);close(x.payment,10000/60);assert.equal(x.total,10000);assert.equal(x.profit,0);});
test('6.5% reducing balance agrees with iterative amortization',()=>{const x=calculate(10000,6.5,60);let balance=10000,interest=0;for(let i=0;i<60;i++){const charge=balance*0.065/12;interest+=charge;balance+=charge-x.payment;}close(balance,0);close(x.profit,interest);close(x.total,11739.688931237126,1e-6);});
test('one month and arbitrary integer month counts',()=>{close(calculate(1000,12,1).payment,1010);for(const n of [7,37,121,10001]){const x=calculate(7000,6.5,n);close(x.payment*n,x.total);}});
test('very small rates remain stable',()=>close(calculate(10000,1e-12,60).payment,10000/60));
test('reject invalid inputs',()=>{for(const args of [[0,6.5,60],[-1,6.5,60],[1000,-1,60],[1000,1,0],[1000,1,1.5],[NaN,1,60],[1000,Infinity,60],[1000,1,Number.MAX_SAFE_INTEGER+1]]) assert.throws(()=>calculate(...args),RangeError);});

test('merchant loss changes at exactly 10,000 KWD', () => {
  for (const [amount, loss] of [[5500, 55], [8000, 80], [9999, 99.99], [10000, 50], [15000, 50]]) {
    assert.equal(calculate.merchantLoss(amount), loss);
  }
});

test('effective term discounts one month after day 15', () => {
  for (const [months, day, effective] of [[60, 1, 60], [60, 15, 60], [60, 16, 59], [42, 20, 41], [1, 31, 0]]) {
    assert.equal(calculate.effectiveMonths(months, day), effective);
  }
  assert.throws(() => calculate(10050, 6.5, calculate.effectiveMonths(1, 16)), RangeError);
});

test('form updates financing and resets all fields and results', () => {
  const fs = require('node:fs');
  const vm = require('node:vm');
  const html = fs.readFileSync(require.resolve('../index.html'), 'utf8');
  const elements = new Map();
  for (const [tag, attribute, identifier, textContent] of html.matchAll(/<[^>]+\b(id|data-months)="([^"]+)"[^>]*>([^<]*)/g)) {
    const id = attribute === 'id' ? identifier : `preset-${identifier}`;
    const value = tag.match(/\svalue="([^"]*)"/)?.[1] ?? '';
    elements.set(id, {
      id,
      value,
      defaultValue: value,
      textContent,
      style: {},
      attributes: {},
      listeners: {},
      dataset: {months: tag.match(/data-months="([^"]+)"/)?.[1]},
      get validity() { return {valid: /^\d{4}-\d{2}-\d{2}$/.test(this.value)}; },
      addEventListener(type, listener) { this.listeners[type] = listener; },
      setAttribute(name, value) { this.attributes[name] = value; },
      focus() { this.focused = true; },
    });
  }
  const element = id => elements.get(id);
  const presets = [...elements.values()].filter(element => element.dataset.months);
  const presetLabels = ['12', '24', '30', '36', '42', '48', '54', '60'];
  class FixedDate extends Date {
    constructor() { super(2026, 10, 30, 23, 45); }
  }
  vm.runInNewContext(fs.readFileSync(require.resolve('../app.js'), 'utf8'), {
    document: {getElementById: element, querySelectorAll: () => presets},
    navigator: {},
    Date: FixedDate,
    calculateFinance: calculate,
  });

  const form = element('finance-form');
  const input = (id, value) => {
    const target = element(id);
    target.value = value;
    form.listeners.input({target});
    target.listeners.change?.();
  };
  assert.equal(element('transaction-date').value, '2026-11-30');
  element('preset-60').listeners.click();
  assert.equal(element('preset-60').attributes['aria-pressed'], 'true');
  assert.deepEqual(presets.map(button => button.textContent), presetLabels);
  assert.equal(element('effective-months').value, 59);
  assert.equal(element('months').value, '59');
  input('transaction-date', '2026-11-15');
  assert.equal(element('effective-months').value, 60);
  input('amount', '٩٩٩٩');
  assert.equal(element('merchant-loss').value, '99.990');
  input('amount', '10000');
  assert.equal(element('merchant-loss').value, '50.000');
  assert.equal(element('principal').value, '10,050.000');
  input('transaction-date', '2026-11-16');
  assert.equal(element('effective-months').value, 59);

  const format = new Intl.NumberFormat('en-US', {minimumFractionDigits: 3, maximumFractionDigits: 3});
  for (const preset of presets) {
    preset.listeners.click();
    const original = Number(preset.dataset.months);
    for (const day of [15, 16, 15, 16, 15, 16]) {
      input('transaction-date', `2026-11-${day}`);
      const effective = original - (day === 16 ? 1 : 0);
      assert.equal(element('months').value, String(effective));
      assert.equal(element('effective-months').value, effective);
      assert.deepEqual(presets.map(button => button.textContent), presetLabels);
      assert.equal(preset.attributes['aria-pressed'], 'true');
      assert.equal(presets.filter(button => button.attributes['aria-pressed'] === 'true').length, 1);
      const result = calculate(10050, 6.5, effective);
      for (const id of ['payment', 'profit', 'total']) {
        assert.equal(element(id).value, format.format(result[id]));
      }
    }
  }

  input('months', '1');
  assert.equal(element('months').value, '0');
  assert.equal(element('effective-months').value, '—');
  assert.equal(element('payment').value, '—');
  assert.equal(element('months').attributes['aria-invalid'], 'true');
  input('months', '42');
  for (const [day, effective] of [[16, 41], [15, 42], [16, 41], [15, 42], [16, 41]]) {
    input('transaction-date', `2026-11-${day}`);
    assert.equal(element('months').value, String(effective));
    assert.equal(element('effective-months').value, effective);
  }
  input('rate', '8');
  input('transaction-date', '2026-11-20');
  assert.equal(element('effective-months').value, 41);
  assert.equal(element('payment').value, format.format(calculate(10050, 8, 41).payment));

  assert.match(html, /<button[^>]+type="reset">حسبة جديدة<\/button>/);
  let resetIntercepted = false;
  form.listeners.reset({preventDefault() { resetIntercepted = true; }});
  assert.equal(resetIntercepted, true);
  assert.equal(element('amount').value, '');
  assert.equal(element('amount').focused, true);
  assert.equal(element('months').value, '');
  assert.equal(element('rate').value, '6.5');
  assert.equal(element('transaction-date').value, '2026-11-30');
  assert.equal(element('error').textContent, '');
  for (const id of ['merchant-loss', 'principal', 'effective-months', 'payment', 'profit', 'total', 'duration']) {
    assert.equal(element(id).value, '—');
  }
});
