/**
 * Text about the loom: row names such as H and U2 stand out, and weaving terms
 * marked with <em> are in italics.
 */
export function WeavingText({ text }: { text: string }) {
  return text.split(/(<em>.*?<\/em>|\b(?:H1|U2|U3|H|U)\b)/).map((part, i) => {
    if (i % 2 === 0) return part;
    const key = `${i}${part}`;
    return part.startsWith("<em>") ? (
      <em key={key}>{part.slice(4, -5)}</em>
    ) : (
      <strong key={key} className="font-semibold">
        {part}
      </strong>
    );
  });
}
