/** Internal exact binary64 arithmetic shared by bounded planning kernels. */
const buffer=new DataView(new ArrayBuffer(8));
export function next(value:number,up:boolean):number{
 if(value===0)return up?Number.MIN_VALUE:-Number.MIN_VALUE;
 buffer.setFloat64(0,value,false);let bits=buffer.getBigUint64(0,false);
 bits+=(value>0)===up?1n:-1n;buffer.setBigUint64(0,bits,false);return buffer.getFloat64(0,false);
}
export interface Dyad {n:bigint;e:number}
export function dyad(value:number):Dyad{
 if(value===0)return {n:0n,e:0};
 buffer.setFloat64(0,value,false);const bits=buffer.getBigUint64(0,false),exponent=Number((bits>>52n)&2047n);
 const mantissa=(bits&((1n<<52n)-1n))|(exponent?1n<<52n:0n);
 return {n:(bits>>63n)?-mantissa:mantissa,e:exponent?exponent-1075:-1074};
}
export function dadd(a:Dyad,b:Dyad):Dyad{if(a.n===0n)return b;if(b.n===0n)return a;const e=Math.min(a.e,b.e);return {n:(a.n<<BigInt(a.e-e))+(b.n<<BigInt(b.e-e)),e}}
export function compare(a:Dyad,b:Dyad):number{const d=dadd(a,{n:-b.n,e:b.e}).n;return d<0n?-1:d>0n?1:0}
export function display(value:Dyad):number{
 if(value.n===0n)return 0;const sign=value.n<0n?-1:1,n=value.n<0n?-value.n:value.n;
 const bits=n.toString(2).length,shift=Math.max(0,bits-53,-1074-value.e);
 let q=n>>BigInt(shift);
 if(shift){const rem=n-(q<<BigInt(shift)),half=1n<<BigInt(shift-1);if(rem>half||(rem===half&&(q&1n)!==0n))q++}
 return q===0n?0:sign*Number(q)*2**(value.e+shift);
}
