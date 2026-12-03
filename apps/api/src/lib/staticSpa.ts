import { existsSync, statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import type { Context } from 'hono';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.txt': 'text/plain; charset=utf-8',
};

/**
 * Serves the compiled Vite PWA static bundle on the same origin as the API,
 * with safe path-traversal checks, immutable caching for hashed `/assets/*`,
 * and SPA fallback to `index.html`.
 */
export async function serveStaticSpa(c: Context, distDir: string): Promise<Response> {
  const root = resolve(distDir);
  const indexPath = resolve(root, 'index.html');
  if (!existsSync(indexPath)) {
    return c.text('Frontend bundle not found. Run `npm run build` first.', 404);
  }

  const reqPath = decodeURIComponent(new URL(c.req.url).pathname);
  const cleanRelative = reqPath.replace(/^\/+/, '');
  const candidate = resolve(root, cleanRelative);

  // Prevent directory traversal outside distDir
  const isInsideRoot = candidate === root || candidate.startsWith(root + sep);
  let targetFile = indexPath;

  if (isInsideRoot && cleanRelative && existsSync(candidate) && statSync(candidate).isFile()) {
    targetFile = candidate;
  }

  const content = await readFile(targetFile);
  const ext = extname(targetFile).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';

  const isHashedAsset = targetFile.includes(`${sep}assets${sep}`);
  const cacheControl = isHashedAsset
    ? 'public, max-age=31536000, immutable'
    : 'no-cache';

  return new Response(content, {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Cache-Control': cacheControl,
    },
  });
}
