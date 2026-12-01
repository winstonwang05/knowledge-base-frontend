export function parseDocumentTags(value?: string | string[] | null): string[] {
  const tags = Array.isArray(value) ? value : value?.split(',') ?? [];
  return [...new Set(tags.map((tag) => tag.trim()).filter(Boolean))];
}

export function validateDocumentTagInput(value: string): string | null {
  return /[,，]/.test(value) ? '标签不能包含逗号' : null;
}
