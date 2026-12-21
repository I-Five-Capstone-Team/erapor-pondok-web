export interface RaporSubject {
  name: string;
  arabicName: string;
  score: number | null;
  isNightKitab?: boolean;
  /** Optional original Arabic wording from a verified data source. */
  scoreArabicWords?: string;
}

export interface RaporData {
  santri: {
    nameArabic: string;
    examNumber: string;
    /** Optional Arabic-script display of exam number on the cover; canonical ID stays examNumber. */
    examNumberArabic?: string;
    classArabic: string;
    homeroomArabic: string;
    regionArabic: string;
    group: string;
    status: string;
  };
  academicYearArabic: string;
  bismillahArabic: string;
  subjects: RaporSubject[];
  summary: {
    ranking: number | null;
    alfiyahCount: number | null;
    cleanliness: number | null;
    discipline: number | null;
    behavior: number | null;
    sick: number;
    permitted: number;
    other: number;
  };
  notes: string;
  issueDateArabic: string;
  signatures: {
    parentArabic: string;
    homeroomArabic: string;
    principalArabic: string;
  };
  /** Generated and registered by your BACKEND, not by the PDF client. */
  qrHashSha256: string;
}

export interface RaporPdfOptions {
  chromiumExecutablePath: string;
  amiriFontPath: string;
  templateHtmlPath?: string;
  /** Real scanned stamp, optional until approved. Never auto-generate a fake stamp. */
  officialStampPath?: string;
  /** Optional approved logo: template originally has no logo. */
  logoPath?: string;
  /** Optional signature asset extracted from the original Word. */
  principalSignaturePath?: string;
}
export interface RaporAssets {
  fontDataUri: string;
  qrSvg: string;
  stampDataUri?: string;
  logoDataUri?: string;
  principalSignatureDataUri?: string;
}
