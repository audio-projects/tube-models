// Above 40 the correction to x is smaller than double precision can represent.
export const softplus = (x: number): number => x > 40 ? x : Math.log1p(Math.exp(x));
