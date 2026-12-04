/** The public legal documents, each at /<name>. */
export const LEGAL_PAGES = ['terms', 'privacy', 'dpa'] as const;
export type LegalPageName = (typeof LEGAL_PAGES)[number];
