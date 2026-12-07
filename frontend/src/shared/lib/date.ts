// Dates as the app shows and sends them. "Today" is the calendar day in Europe/Warsaw, as on
// the server, so a date input's maximum matches the server's "not in the future" rule.

const APP_TIME_ZONE = 'Europe/Warsaw';

/** Today as an ISO date (YYYY-MM-DD) in the app's time zone. */
export function todayIso(): string {
    return new Intl.DateTimeFormat('en-CA', { timeZone: APP_TIME_ZONE }).format(new Date());
}

/** An ISO timestamp as a short local date and time, e.g. "6 Dec 2026, 11:15". */
export function formatDateTime(isoTimestamp: string): string {
    return new Intl.DateTimeFormat('en-GB', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: APP_TIME_ZONE,
    }).format(new Date(isoTimestamp));
}
