export function calculateKesAmount(
  providerCostUsd: string,
  ladoFeeUsd: string,
  exchangeRate: string,
): number {
  const providerCost = toScaledInteger(providerCostUsd, 4);
  const ladoFee = toScaledInteger(ladoFeeUsd, 4);
  const rate = toScaledInteger(exchangeRate, 6);
  if (providerCost < 0n || ladoFee < 0n || rate <= 0n) {
    throw new Error(
      'Pricing values must be non-negative and the rate positive',
    );
  }
  const numerator = (providerCost + ladoFee) * rate;
  const denominator = 10_000_000_000n;
  return safeAmount((numerator + denominator - 1n) / denominator);
}

export function calculateKesFloorAmount(
  amountUsd: string,
  exchangeRate: string,
): number {
  const amount = toScaledInteger(amountUsd, 4);
  const rate = toScaledInteger(exchangeRate, 6);
  return safeAmount((amount * rate) / 10_000_000_000n);
}

export function toScaledInteger(value: string, scale: number): bigint {
  const match = new RegExp(`^(\\d+)(?:\\.(\\d{1,${scale}}))?$`).exec(value);
  if (!match) throw new Error(`Invalid decimal value: ${value}`);
  const fraction = (match[2] ?? '').padEnd(scale, '0');
  return BigInt(match[1]) * 10n ** BigInt(scale) + BigInt(fraction || '0');
}

export function kenyaDate(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Nairobi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

function safeAmount(value: bigint): number {
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error('KES amount exceeds the safe integer range');
  }
  return Number(value);
}
