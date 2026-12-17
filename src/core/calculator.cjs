'use strict';

const {normalizeRequest} = require('./command-request.cjs');

const precedence = {'+': 1, '-': 1, '*': 2, '/': 2, '^': 3};
const phrases = new Map([
  ['multiplied by', '*'], ['divided by', '/'], ['times', '*'],
  ['plus', '+'], ['minus', '-'], ['συν', '+'], ['μειον', '-'],
  ['πλην', '-'], ['επι', '*'], ['δια', '/'],
]);

function combine([a, b], [c, d], operator) {
  switch (operator) {
    case '+': return [a * d + b * c, b * d];
    case '-': return [a * d - b * c, b * d];
    case '*': return [a * c, b * d];
    case '/':
      if (c === 0n) throw new RangeError('Division by zero is undefined.');
      return c < 0n ? [-a * d, -b * c] : [a * d, b * c];
    case '^': {
      // Whole-number powers only, kept exact; "2 to the power of 0.5" is left to other tools.
      if (d !== 1n || c > 1000n || c < -1000n) throw new SyntaxError('Use a whole-number power up to 1000.');
      const n = c < 0n ? -c : c;
      if (c < 0n && a === 0n) throw new RangeError('Division by zero is undefined.');
      const [p, q] = [a ** n, b ** n];
      return c < 0n ? (p < 0n ? [-q, -p] : [q, p]) : [p, q];
    }
  }
}

function evaluate(tokens) {
  let cursor = 0;

  function value() {
    const token = tokens[cursor++];
    if (token === '+' || token === '-') {
      const [numerator, denominator] = value();
      return [token === '-' ? -numerator : numerator, denominator];
    }
    if (token === '(') {
      const result = expression(0);
      if (tokens[cursor++] !== ')') throw new SyntaxError('Check the parentheses in your calculation.');
      return result;
    }
    if (!token || !/\d/.test(token)) throw new SyntaxError('Check the numbers and operators in your calculation.');
    const [whole, decimal = ''] = token.split('.');
    return [BigInt(whole + decimal), 10n ** BigInt(decimal.length)];
  }

  function expression(minimum) {
    let result = value();
    while ((precedence[tokens[cursor]] || 0) > minimum) {
      const operator = tokens[cursor++];
      // Powers group to the right: 2^3^2 is 2^(3^2).
      result = combine(result, expression(operator === '^' ? precedence[operator] - 1 : precedence[operator]), operator);
    }
    return result;
  }

  const result = expression(0);
  if (cursor !== tokens.length) throw new SyntaxError('Check the numbers and operators in your calculation.');
  return result;
}

function display([numerator, denominator], decimalMark) {
  const magnitude = numerator < 0n ? -numerator : numerator;
  let a = magnitude;
  let b = denominator;
  while (b) [a, b] = [b, a % b];
  const divisor = denominator / a;
  const absolute = magnitude / a;
  const sign = numerator < 0n ? '-' : '';
  const whole = sign + String(absolute / divisor);
  let remainder = absolute % divisor;
  let decimals = '';
  while (remainder && decimals.length < 12) {
    remainder *= 10n;
    decimals += String(remainder / divisor);
    remainder %= divisor;
  }
  // A repeating decimal keeps the exact fraction and adds a rounded decimal: 100/7 ≈ 14.2857142857.
  if (remainder) {
    const scaled = (absolute * 10n ** 10n * 2n + divisor) / (divisor * 2n);
    const text = String(scaled).padStart(11, '0');
    const approx = (text.slice(0, -10) + decimalMark + text.slice(-10)).replace(new RegExp('\\' + decimalMark + '?0+$'), '');
    return sign + absolute + '/' + divisor + ' ≈ ' + sign + approx;
  }
  return decimals ? whole + decimalMark + decimals : whole;
}

function calculationRequest(input) {
  const request = normalizeRequest(input).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/(?:[.!?]\s*|\s+)(?:(?:answer|reply|respond) with (?:only |just )?the (?:number|result)|give me (?:only |just )?the (?:number|result))[.!?]*$/, '')
    .replace(/[.!?;]+$/, '').trim();
  const lead = /^(what(?: is|['’]s)|how much is|calculate|evaluate|compute|work out|figure out|ποσο κανει|ποσο ειναι|υπολογισε)\s+/.exec(request);
  const greek = /[α-ω]/.test(request);
  let expression = request.slice(lead?.[0].length || 0).trim();
  const calendarDate = /^(?:\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{4})$/.test(expression);
  if (calendarDate && !['calculate', 'evaluate', 'υπολογισε'].includes(lead?.[1])) return null;
  expression = expression
    .replace(/(?<=\d)\s*x\s*(?=[\d(])/g, '*')
    .replace(/\s+(?:to the power of|to the|raised to(?: the power of)?)\s+(\d+)(?:st|nd|rd|th)?(?: power)?/g, '^$1')
    .replace(/\s+squared(?!\p{L})/gu, '^2').replace(/\s+cubed(?!\p{L})/gu, '^3')
    .replace(/(?<!\p{L})(multiplied by|divided by|times|plus|minus|συν|μειον|πλην|επι|δια)(?!\p{L})/gu,
    match => phrases.get(match)).replace(/[×÷−]/g, mark => ({'×': '*', '÷': '/', '−': '-'})[mark]);
  if (greek) expression = expression.replace(/,/g, '.');
  if (!lead && !/[+*\/^-]/.test(expression)) return null;
  const tokens = expression.match(/\d+(?:\.\d+)?|\.\d+|[()+*\/^-]/g);
  if (!tokens || !/\d/.test(expression) || tokens.join('') !== expression.replace(/\s/g, '')) return null;
  if (expression.length > 160) {
    return {type: 'calculation', error: greek ? 'Χρησιμοποίησε έως 160 χαρακτήρες.' : 'Use up to 160 characters in a calculation.'};
  }
  try {
    return {type: 'calculation', result: display(evaluate(tokens), greek ? ',' : '.')};
  } catch (error) {
    if (!(error instanceof SyntaxError || error instanceof RangeError)) throw error;
    const message = greek
      ? error instanceof RangeError ? 'Η διαίρεση με το μηδέν δεν ορίζεται.' : 'Έλεγξε τους αριθμούς, τις πράξεις και τις παρενθέσεις.'
      : error.message;
    return {type: 'calculation', error: message};
  }
}

module.exports = {calculationRequest};
