export const MAX_SECTION_LENGTH = 40000;

export function canAppendSuggestion(current: string, suggestion: string): boolean {
  return current.length + (current ? 2 : 0) + suggestion.length <= MAX_SECTION_LENGTH;
}

export function checklistEditStatus(
  items: readonly { id: string; title: string }[],
  id: string,
  originalTitle: string,
  editedTitle: string,
): 'ready' | 'conflict' | 'missing' {
  const saved = items.find((item) => item.id === id);
  if (!saved) return 'missing';
  return saved.title !== originalTitle && saved.title !== editedTitle.trim() ? 'conflict' : 'ready';
}
