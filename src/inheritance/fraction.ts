/** Exact fractions (BigInt), so shares like 13/96 never turn into 0.135416… with rounding errors. */
const gcd = (a: bigint, b: bigint): bigint => { a = a < 0n ? -a : a; b = b < 0n ? -b : b; while (b) [a, b] = [b, a % b]; return a || 1n; };

export class Frac {
  readonly n: bigint;
  readonly d: bigint;
  constructor(n: bigint | number, d: bigint | number = 1n) {
    let N = BigInt(n), D = BigInt(d);
    if (D === 0n) throw new RangeError('zero denominator');
    if (D < 0n) { N = -N; D = -D; }
    const g = gcd(N, D);
    this.n = N / g; this.d = D / g;
  }
  static of(n: number, d = 1) { return new Frac(BigInt(n), BigInt(d)); }
  static readonly ZERO = new Frac(0n);
  static readonly ONE = new Frac(1n);
  add(o: Frac) { return new Frac(this.n * o.d + o.n * this.d, this.d * o.d); }
  sub(o: Frac) { return new Frac(this.n * o.d - o.n * this.d, this.d * o.d); }
  mul(o: Frac | number) { const f = typeof o === 'number' ? Frac.of(o) : o; return new Frac(this.n * f.n, this.d * f.d); }
  div(o: Frac | number) { const f = typeof o === 'number' ? Frac.of(o) : o; return new Frac(this.n * f.d, this.d * f.n); }
  cmp(o: Frac) { const x = this.n * o.d - o.n * this.d; return x < 0n ? -1 : x > 0n ? 1 : 0; }
  isZero() { return this.n === 0n; }
  eq(o: Frac) { return this.cmp(o) === 0; }
  toNumber() { return Number(this.n) / Number(this.d); }
  toString() { return this.d === 1n ? String(this.n) : `${this.n}/${this.d}`; }
}
export const sum = (l: Frac[]) => l.reduce((a, b) => a.add(b), Frac.ZERO);
/** The smallest common denominator of a list (for "মোট N ভাগের M ভাগ"). */
export const lcmDen = (l: Frac[]) => l.reduce((a, f) => (a * f.d) / gcd(a, f.d), 1n);
