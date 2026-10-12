export const median = values => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};
export const formatBytes = bytes => `${bytes.toLocaleString('en-US')} B`;
export const formatMs = ms => ms < 1000 ? `${ms.toFixed(2)} ms` : `${(ms / 1000).toFixed(2)} s`;
export function table(headers, rows) {
  const cells = [headers, ...rows].map(row => row.map(String));
  const widths = headers.map((_, index) => Math.max(...cells.map(row => row[index].length)));
  const line = row => '  ' + row.map((cell, index) => cell.padEnd(widths[index])).join('  │  ');
  return [line(cells[0]), '  ' + widths.map(width => '─'.repeat(width)).join('──┼──'), ...cells.slice(1).map(line)].join('\n');
}
export function bars(title, entries, format, width = 32) {
  const maximum = Math.max(...entries.map(entry => entry.value));
  return `\n  ${title} (lower is better)\n` + entries.map(entry => {
    const count = maximum > 0 ? Math.max(1, Math.round(entry.value / maximum * width)) : 0;
    return `  ${entry.label.padEnd(6)} │ ${'█'.repeat(count).padEnd(width)} ${format(entry.value)}`;
  }).join('\n');
}
