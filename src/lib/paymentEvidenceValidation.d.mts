export function validatePaymentEvidence(file: File): Promise<{ extension: 'jpg'|'png'|'webp'|'pdf'; contentType: string }>;
export function normalizeProviderReference(value: string): string | null;
