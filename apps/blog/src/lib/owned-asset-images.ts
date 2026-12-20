// GitHub's Markdown API proxies non-GitHub images through Camo. Restore only the
// blog's own content-addressed assets; leave all other sanitized markup intact.
const ownedImageUrl = /^https:\/\/assets\.youngwon\.me\/(?:blog\/[a-zA-Z0-9_-]+\.[a-f0-9]{64}|releases\/blog-content\/[a-f0-9]{40}(?:[a-f0-9]{24})?\/images\/[a-zA-Z0-9_-]+)\.(?:png|svg|jpe?g|webp|avif|gif)$/;
const camoUrl = /^https:\/\/camo\.githubusercontent\.com\/[a-f0-9]+\/([a-f0-9]+)$/;

export function restoreOwnedAssetImages(html: string) {
  const restored = new Map<string, string>();
  const images = html.replace(/<img\b[^>]*>/g, (tag) => {
    const canonical = /\sdata-canonical-src="([^"]*)"/.exec(tag)?.[1];
    const src = /\ssrc="([^"]*)"/.exec(tag)?.[1];
    if (!canonical || !src || !ownedImageUrl.test(canonical)) return tag;
    const encoded = camoUrl.exec(src)?.[1];
    const expected = Array.from(new TextEncoder().encode(canonical), (byte) => byte.toString(16).padStart(2, '0')).join('');
    if (encoded !== expected) return tag;

    restored.set(src, canonical);
    return tag.replace(/\ssrc="[^"]*"/, ` src="${canonical}"`);
  });

  // GitHub wraps standalone images in links to the Camo URL. Restore those
  // same image links too, but preserve unrelated/explicit destination links.
  return images.replace(/<a\b[^>]*>/g, (tag) => {
    const href = /\shref="([^"]*)"/.exec(tag)?.[1];
    const canonical = href && restored.get(href);
    return canonical ? tag.replace(/\shref="[^"]*"/, ` href="${canonical}"`) : tag;
  });
}
