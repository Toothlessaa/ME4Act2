export type FolderBiddingMeta = {
  currency: 'PHP';
  amount: number;
};

const BIDDING_LINE_PREFIX = '[FILEFLOW_BIDDING_PHP]:';
const PHP_CURRENCY_FORMATTER = new Intl.NumberFormat('en-PH', {
  style: 'currency',
  currency: 'PHP',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function toMoneyAmount(value: number): number {
  return Math.round(value * 100) / 100;
}

export function sanitizeBidPriceInput(value: string): string {
  const cleaned = String(value || '').replace(/[^\d.,]/g, '').replace(/,/g, '');
  const [whole, ...decimalParts] = cleaned.split('.');

  if (decimalParts.length === 0) {
    return whole;
  }

  return `${whole}.${decimalParts.join('').slice(0, 2)}`;
}

export function parsePhpBidPrice(value: string): number | null {
  const sanitized = sanitizeBidPriceInput(value).trim();
  if (!sanitized) {
    return null;
  }

  const parsed = Number(sanitized);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return null;
  }

  return toMoneyAmount(parsed);
}

export function formatPhpBidPrice(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) {
    return 'PHP 0.00';
  }

  return PHP_CURRENCY_FORMATTER.format(toMoneyAmount(amount));
}

export function stripFolderBiddingMetadata(description?: string | null): string {
  if (typeof description !== 'string') {
    return '';
  }

  const baseLines = description
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter((line) => !line.trim().toLowerCase().startsWith(BIDDING_LINE_PREFIX.toLowerCase()));

  return baseLines.join('\n').trim();
}

export function buildFolderBiddingDescription(amount: number, baseDescription?: string | null): string {
  const normalizedAmount = toMoneyAmount(amount);
  const biddingLine = `${BIDDING_LINE_PREFIX}${normalizedAmount.toFixed(2)}`;
  const cleanedBaseDescription = stripFolderBiddingMetadata(baseDescription);

  return cleanedBaseDescription ? `${cleanedBaseDescription}\n${biddingLine}` : biddingLine;
}

export function parseFolderBiddingMetadata(description?: string | null): FolderBiddingMeta | null {
  if (typeof description !== 'string' || !description.trim()) {
    return null;
  }

  const lines = description.split(/\r?\n/);

  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const line = lines[index].trim();
    if (!line.toLowerCase().startsWith(BIDDING_LINE_PREFIX.toLowerCase())) {
      continue;
    }

    const amountText = line.slice(BIDDING_LINE_PREFIX.length).trim();
    const parsedAmount = Number(amountText);

    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      return null;
    }

    return {
      currency: 'PHP',
      amount: toMoneyAmount(parsedAmount),
    };
  }

  return null;
}
