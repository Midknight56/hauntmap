/**
 * The lines of a source text as the parser counts them. Babel ends a line at `\n`, `\r\n`, a lone `\r`, U+2028 (line
 * separator) and U+2029 (paragraph separator), the line terminators of ECMAScript. The source excerpts of the inspector and of
 * the comparison use this one function, so that the line an import is reported on is the line they show. A trailing line
 * break does not start a line of its own.
 */
export const LINE_BREAK = /\r\n|[\r\n\u2028\u2029]/;

export function splitLines(text: string): string[] {
  const lines = text.split(LINE_BREAK);
  if (lines.length > 1 && lines[lines.length - 1] === "") lines.pop();
  return lines;
}