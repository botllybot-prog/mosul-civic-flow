/** Wrap text without dropping explicit line breaks or oversized words. */
export function marginLines(text: string, measure: (text: string) => number, width: number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.trim().split(/\r?\n/)) {
    let line = '';
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const candidate = line ? `${line} ${word}` : word;
      if (measure(candidate) <= width) { line = candidate; continue; }
      if (line) { lines.push(line); line = ''; }
      for (const character of word) {
        if (line && measure(line + character) > width) { lines.push(line); line = ''; }
        line += character;
      }
    }
    lines.push(line);
  }
  return lines;
}

/** Keep typed margins in the same immutable image format as handwritten margins. */
export async function typedMarginImage(text: string): Promise<string> {
  if (!text.trim()) throw new Error('اكتب نص الهامش أولاً.');
  await document.fonts.ready;
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) throw new Error('تعذر حفظ الهامش. حاول مرة أخرى.');
  const font = `28px ${getComputedStyle(document.body).fontFamily}`;
  context.font = font;
  const lines = marginLines(text, line => context.measureText(line).width, 720);
  canvas.width = 800;
  canvas.height = lines.length * 48 + 64;
  context.font = font;
  context.direction = 'rtl';
  context.textAlign = 'right';
  context.textBaseline = 'top';
  context.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--blue').trim();
  lines.forEach((line, index) => context.fillText(line, 760, 32 + index * 48));
  return canvas.toDataURL('image/png');
}