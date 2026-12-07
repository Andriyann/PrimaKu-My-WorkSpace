import {readFile} from 'node:fs/promises';

const mimeTypes = {
  html:'text/html; charset=utf-8',
  css:'text/css; charset=utf-8',
  js:'text/javascript; charset=utf-8',
  png:'image/png',
  webmanifest:'application/manifest+json'
};

export async function serveStatic(pathname, res) {
  const file = pathname === '/' ? 'index.html' : pathname.slice(1);
  const type = mimeTypes[file.split('.').at(-1)];
  if (!/^[\w.-]+$/.test(file) || !Object.hasOwn(mimeTypes,file.split('.').at(-1))) {
    res.writeHead(404);
    return res.end();
  }
  let content;
  try {
    content = await readFile(new URL('../public/' + file, import.meta.url));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    res.writeHead(404);
    return res.end();
  }
  res.setHeader('Content-Type',type);
  if (file === 'sw.js') res.setHeader('Cache-Control','no-cache');
  res.end(content);
}
