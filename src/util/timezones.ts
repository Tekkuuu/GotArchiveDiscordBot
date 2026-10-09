/**
 * Curated IANA zones offered in the timezone select. Keep in sync with the
 * website's `TIME_ZONE_OPTIONS` (`$lib/api/schedule/timezone`).
 */
export const TIME_ZONE_OPTIONS = [
  "UTC",
  "Europe/Warsaw",
  "Europe/London",
  "Europe/Berlin",
  "Europe/Helsinki",
  "Europe/Moscow",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "America/Sao_Paulo",
  "Asia/Dubai",
  "Asia/Tokyo",
  "Asia/Seoul",
  "Asia/Singapore",
  "Australia/Sydney",
  "Pacific/Auckland",
] as const;

/** Zone used when the command is invoked without a `timezone` option. */
export const DEFAULT_TIME_ZONE = "Europe/London";
