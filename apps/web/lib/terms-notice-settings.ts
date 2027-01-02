/** The new Terms of Service this installation announces to the accounts it already has. */
export interface AnnouncedTerms {
  version: string;
  /** From this moment on the notice is shown. */
  publishedAt: Date;
  /** Where the new Terms can be read. */
  url: string;
}

const VERSION = "TERMS_UPDATE_NOTICE_VERSION";
const DATE = "TERMS_UPDATE_NOTICE_DATE";
const URL_SETTING = "TERMS_UPDATE_NOTICE_URL";

const VERSION_FORMAT = /^\d{1,5}\.\d{1,5}\.\d{1,5}$/;
const DAY_FORMAT = /^\d{4}-\d{2}-\d{2}$/;
const MOMENT_FORMAT =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

type Environment = Record<string, string | undefined>;

/** A calendar day (midnight UTC), or a moment that states its time zone; null for anything else. */
function parseMoment(value: string): Date | null {
  const isDay = DAY_FORMAT.test(value);
  const isMoment = MOMENT_FORMAT.test(value);
  if (!isDay && !isMoment) return null;

  // `2027-02-31` must not silently become 3 March.
  const day = value.slice(0, 10);
  const midnight = new Date(day);
  if (Number.isNaN(midnight.getTime())) return null;
  if (midnight.toISOString().slice(0, 10) !== day) return null;

  const moment = new Date(value);
  if (Number.isNaN(moment.getTime())) return null;
  return moment;
}

function isWebAddress(value: string): boolean {
  // `https:example.com` parses too, but a browser reads it as a path of this site.
  return /^https?:\/\//i.test(value) && URL.canParse(value);
}

function read(env: Environment, name: string): string {
  return env[name]?.trim() ?? "";
}

/** The settings of the notice, and the names of those that keep it off although another one is set. */
export function readTermsNoticeSettings(env: Environment = process.env): {
  terms: AnnouncedTerms | null;
  invalid: string[];
} {
  const version = read(env, VERSION);
  const date = read(env, DATE);
  const url = read(env, URL_SETTING);

  const isOff = !version && !date && !url;
  if (isOff) return { terms: null, invalid: [] };

  const publishedAt = parseMoment(date);
  const invalid: string[] = [];
  if (!VERSION_FORMAT.test(version)) invalid.push(VERSION);
  if (!publishedAt) invalid.push(DATE);
  if (!isWebAddress(url)) invalid.push(URL_SETTING);

  if (invalid.length > 0 || !publishedAt) return { terms: null, invalid };
  return { terms: { version, publishedAt, url }, invalid: [] };
}

/** What is announced right now: null while the notice is off or its date has not come. */
export function announcedTerms(now = new Date()): AnnouncedTerms | null {
  const { terms } = readTermsNoticeSettings();
  if (!terms || terms.publishedAt > now) return null;
  return terms;
}
