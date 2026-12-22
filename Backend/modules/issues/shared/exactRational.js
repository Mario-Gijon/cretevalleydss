// Exact decimal rational arithmetic for checking native numeric evidence.
const gcd = (a, b) => b ? gcd(b, a % b) : a < 0n ? -a : a;
export const fraction = (n, d = 1n) => {
  if (!d) throw new RangeError("Zero denominator");
  if (d < 0n) { n = -n; d = -d; }
  const g = gcd(n, d);
  return [n / g, d / g];
};
export const add = ([a,b],[c,d]) => fraction(a*d+c*b,b*d);
export const mul = ([a,b],[c,d]) => fraction(a*c,b*d);
export const div = ([a,b],[c,d]) => fraction(a*d,b*c);
export const cmp = ([a,b],[c,d]) => a*d < c*b ? -1 : a*d > c*b ? 1 : 0;
export const sum = (values) => values.reduce(add, [0n,1n]);
export const encode = ([n,d]) => String(n) + "/" + String(d);
export function parseRatio(s) {
  if (typeof s !== "string" || s.length > 8192 || !/^-?\d+\/[1-9]\d*$/.test(s)) throw new TypeError("Invalid ratio");
  return fraction(...s.split("/").map(BigInt));
}
export function fromNumber(v) {
  if (!Number.isFinite(v)) throw new TypeError("Invalid number");
  const [mantissa, exponent = "0"] = String(v).toLowerCase().split("e");
  const [whole, part = ""] = mantissa.split(".");
  const power = Number(exponent) - part.length;
  const n = BigInt(whole + part);
  return power >= 0 ? fraction(n * 10n**BigInt(power)) : fraction(n, 10n**BigInt(-power));
}
export function approximate([n,d]) {
  if (!n) return 0;
  const sign = n < 0n ? -1 : 1, ns = String(n < 0n ? -n : n), ds = String(d);
  const mantissa = (s) => Number(s[0] + "." + s.slice(1, 16));
  return sign * Number((mantissa(ns)/mantissa(ds)) + "e" + (ns.length-ds.length));
}
export const close = (v, r) => Number.isFinite(v) && Math.abs(v - approximate(r)) <=
  Math.max(Number.MIN_VALUE, Math.abs(approximate(r)) * 4e-15);
