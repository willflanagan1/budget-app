/**
 * Local PII & HTML sanitizer for receipt emails before sending to an external LLM.
 * Strips scripts, styles, HTML markup, tracking URLs, shipping addresses, and card numbers.
 */
export function sanitizeReceiptEmail(rawHtmlOrText: string): string {
  let text = rawHtmlOrText;

  // Remove script, style, head, and HTML comments
  text = text
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<head[\s\S]*?<\/head>/gi, ' ');

  // Convert block breaks to newlines so line items stay readable
  text = text
    .replace(/<(br|\/p|\/div|\/tr|\/li|\/h[1-6])[^>]*>/gi, '\n')
    .replace(/<td[^>]*>/gi, ' | ')
    .replace(/<[^>]+>/g, ' ');

  // Decode common HTML entities
  text = text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#\d+;/g, ' ');

  // Strip URLs and email addresses
  text = text
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email]');

  // Redact common shipping address blocks & phone numbers & card digits
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line.length > 0);

  const filtered: string[] = [];
  let skipNextLines = 0;

  for (const line of lines) {
    if (skipNextLines > 0) {
      skipNextLines -= 1;
      continue;
    }

    if (/^(ship(ping)?\s+to|deliver(y|ed)?\s+to|billing\s+address|your\s+order\s+will\s+be\s+sent\s+to)/i.test(line)) {
      skipNextLines = 3;
      continue;
    }

    // Drop lines that look like US street addresses or ZIP codes
    if (/\b\d{1,5}\s+[A-Za-z0-9.\s]+\b(st|street|ave|avenue|rd|road|blvd|ln|lane|dr|drive|ct|court|way|apt|suite)\b/i.test(line)) {
      continue;
    }
    if (/\b[A-Z]{2}\s+\d{5}(-\d{4})?\b/.test(line)) {
      continue;
    }

    // Mask potential phone numbers or 4-digit card endings
    const redacted = line
      .replace(/\b\d{3}[-.\s]?\d{3}[-.\s]?\d{4}\b/g, '[redacted]')
      .replace(/ending\s+in\s+\d{4}/gi, 'ending in [xxxx]');

    filtered.push(redacted);
  }

  // Cap payload length to keep receipt parsing fast and low-cost
  return filtered.join('\n').slice(0, 6000);
}
