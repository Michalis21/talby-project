'use strict';

const {normalizeRequest} = require('./command-request.cjs');

const precedence = {'+': 1, '-': 1, '*': 2, '/': 2};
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
      result = combine(result, expression(precedence[operator]), operator);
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
  if (remainder) return sign + absolute + '/' + divisor;
  return decimals ? whole + decimalMark + decimals : whole;
}

function calculationRequest(input) {
  const request = normalizeRequest(input).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/(?:[.!?]\s*|\s+)(?:(?:answer|reply|respond) with (?:only |just )?the (?:number|result)|give me (?:only |just )?the (?:number|result))[.!?]*$/, '')
    .replace(/[.!?;]+$/, '').trim();
  const lead = /^(what(?: is|['’]s)|how much is|calculate|evaluate|ποσο κανει|ποσο ειναι|υπολογισε)\s+/.exec(request);
  const greek = /[α-ω]/.test(request);
  let expression = request.slice(lead?.[0].length || 0).trim();
  const calendarDate = /^(?:\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{4})$/.test(expression);
  if (calendarDate && !['calculate', 'evaluate', 'υπολογισε'].includes(lead?.[1])) return null;
  expression = expression.replace(/(?<!\p{L})(multiplied by|divided by|times|plus|minus|συν|μειον|πλην|επι|δια)(?!\p{L})/gu,
    match => phrases.get(match)).replace(/[×÷−]/g, mark => ({'×': '*', '÷': '/', '−': '-'})[mark]);
  if (greek) expression = expression.replace(/,/g, '.');
  if (!lead && !/[+*\/-]/.test(expression)) return null;
  const tokens = expression.match(/\d+(?:\.\d+)?|\.\d+|[()+*\/-]/g);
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
