export function renderMarkdown(md: string): string {
  return md
    .replace(/^## (.+)$/gm, '<h2 class="mt-6 text-lg font-bold text-gray-900">$1</h2>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/^Last updated: (.+)$/gm, '<p class="text-sm text-gray-500 mb-2">Last updated: $1</p>')
    .split(/\n\n+/)
    .map((block) => {
      if (block.startsWith('<h2') || block.startsWith('<p')) return block;
      return `<p class="mt-2 text-sm leading-relaxed text-gray-600">${block.replace(/\n/g, '<br/>')}</p>`;
    })
    .join('');
}
