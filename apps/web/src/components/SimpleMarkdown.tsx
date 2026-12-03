import type { ReactNode } from 'react';

function renderInline(text: string): ReactNode[] {
  // Parse **bold**, *italic*, and `code` cleanly into React nodes (no dangerouslySetInnerHTML)
  const parts: ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong key={key++} className="num font-semibold text-[var(--text-hero-primary)]">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      parts.push(
        <span key={key++} className="text-[var(--text-hero-secondary)]">
          {token.slice(1, -1)}
        </span>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code
          key={key++}
          className="rounded bg-white/10 px-1 py-0.5 font-mono text-[11px] text-[var(--text-hero-primary)]"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

export function SimpleMarkdown({ content }: { content: string }) {
  const lines = content.split(/\r?\n/);
  const blocks: ReactNode[] = [];
  let listItems: string[] = [];
  let key = 0;

  const flushList = () => {
    if (listItems.length === 0) return;
    blocks.push(
      <ul key={`ul-${key++}`} className="space-y-1.5 pl-4 text-xs text-[var(--text-hero-primary)]">
        {listItems.map((item, idx) => (
          <li key={idx} className="list-disc leading-relaxed marker:text-[var(--accent-bar)]">
            {renderInline(item)}
          </li>
        ))}
      </ul>
    );
    listItems = [];
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushList();
      continue;
    }

    const bulletMatch = line.match(/^[-*•]\s+(.*)$/);
    if (bulletMatch) {
      listItems.push(bulletMatch[1]!);
      continue;
    }

    flushList();

    const headingMatch = line.match(/^#{1,4}\s+(.*)$/);
    if (headingMatch) {
      blocks.push(
        <h4
          key={`h-${key++}`}
          className="pt-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-hero-secondary)] first:pt-0"
        >
          {renderInline(headingMatch[1]!)}
        </h4>
      );
      continue;
    }

    blocks.push(
      <p key={`p-${key++}`} className="text-xs leading-relaxed text-[var(--text-hero-primary)]">
        {renderInline(line)}
      </p>
    );
  }

  flushList();

  return <div className="space-y-2">{blocks}</div>;
}
