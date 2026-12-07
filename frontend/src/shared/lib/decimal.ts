// Exact decimal arithmetic for money and quantities: decimal strings become integers of minor
// units (bigint), never floats.

const DECIMAL = /^(-?)(\d+)(?:\.(\d+))?$/;

/** The number of digits after the decimal point of a decimal string ("12.50" → 2, "7" → 0). */
export function fractionDigits(value: string): number {
    const dot = value.indexOf('.');
    return dot < 0 ? 0 : value.length - dot - 1;
}

/** "12.5" with 2 digits → 1250n; null when the text is not a decimal or has too many digits. */
export function toMinorUnits(value: string, digits: number): bigint | null {
    const match = DECIMAL.exec(value.trim());
    if (match === null) {
        return null;
    }
    const [, sign = '', whole = '0', fraction = ''] = match;
    if (fraction.length > digits) {
        return null;
    }
    const minor = BigInt(whole + fraction.padEnd(digits, '0'));
    return sign === '-' ? -minor : minor;
}

/** 1250n with 2 digits → "12.50"; -5n with 2 digits → "-0.05". */
export function formatMinorUnits(minor: bigint, digits: number): string {
    const negative = minor < 0n;
    const text = (negative ? -minor : minor).toString().padStart(digits + 1, '0');
    const whole = digits === 0 ? text : text.slice(0, -digits);
    const fraction = digits === 0 ? '' : `.${text.slice(-digits)}`;
    return `${negative ? '-' : ''}${whole}${fraction}`;
}
