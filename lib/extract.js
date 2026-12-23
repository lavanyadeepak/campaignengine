const HOSTS = new Set(['twitter.com', 'www.twitter.com', 'x.com', 'www.x.com']);

function xLength(text) {
  const normalized = text.replace(/https?:\/\/\S+/g, 'x'.repeat(23));
  let length = 0;
  for (const character of normalized) {
    const codePoint = character.codePointAt(0);
    const light = codePoint <= 4351
      || (codePoint >= 8192 && codePoint <= 8205)
      || (codePoint >= 8208 && codePoint <= 8223)
      || (codePoint >= 8242 && codePoint <= 8247);
    length += light ? 1 : 2;
  }
  return length;
}

async function extractTweets(buffer) {
  const { getDocumentProxy } = await import('unpdf');
  const pdf = await getDocumentProxy(new Uint8Array(buffer));
  const tweets = [];
  const seen = new Set();

  try {
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
      const page = await pdf.getPage(pageNumber);
      const annotations = await page.getAnnotations();
      annotations.sort((a, b) => (b.rect?.[3] || 0) - (a.rect?.[3] || 0) || (a.rect?.[0] || 0) - (b.rect?.[0] || 0));
      for (const annotation of annotations) {
        const href = annotation.url || annotation.unsafeUrl;
        if (!href) continue;

        let url;
        try {
          url = new URL(href);
        } catch {
          continue;
        }
        if (!HOSTS.has(url.hostname) || url.pathname !== '/intent/tweet') continue;

        const text = (url.searchParams.get('text') || '').trim();
        if (!text || seen.has(text)) continue;
        seen.add(text);
        tweets.push({ text, length: xLength(text) });
      }
    }
  } finally {
    await pdf.loadingTask.destroy();
  }
  return tweets;
}

module.exports = { extractTweets, xLength };
