export const LEGAL_SOURCE_URL = "https://raw.githubusercontent.com/alexwohlbruck/parchment/main/docs/native/store";

export const LEGAL_FILES = {
  privacy: "privacy-policy.md",
  terms: "terms-of-service.md",
} as const;

export type LegalDoc = keyof typeof LEGAL_FILES;
export type LegalDocuments = Record<LegalDoc, string>;

export async function fetchLegalDocument(doc: LegalDoc, fetcher: typeof fetch = fetch): Promise<string> {
  const url = `${LEGAL_SOURCE_URL}/${LEGAL_FILES[doc]}`;
  const response = await fetcher(url);
  if (!response.ok) throw new Error(`Fetching ${url} failed: ${response.status} ${response.statusText}`);
  const text = await response.text();
  if (!/^# /m.test(text)) throw new Error(`${url} is not a Markdown document`);
  return text;
}

export async function fetchLegalDocuments(fetcher: typeof fetch = fetch): Promise<LegalDocuments> {
  const [privacy, terms] = await Promise.all([fetchLegalDocument("privacy", fetcher), fetchLegalDocument("terms", fetcher)]);
  return { privacy, terms };
}
