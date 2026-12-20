import assert from 'node:assert/strict';
import test from 'node:test';
import { restoreOwnedAssetImages } from './owned-asset-images.ts';

const own = (ext = 'png') => `https://assets.youngwon.me/blog/cover.${'a'.repeat(64)}.${ext}`;
const camo = (url) => `https://camo.githubusercontent.com/${'b'.repeat(64)}/${Buffer.from(url).toString('hex')}`;
const image = (url, src = camo(url)) => `<img src="${src}" alt="대표 &quot; 이미지" data-canonical-src="${url}" style="max-width: 100%;">`;

test('restores the GitHub Markdown API image and generated link for owned raster and SVG assets', () => {
  for (const url of [own(), own('svg'), ...[40, 64].map(length => `https://assets.youngwon.me/releases/blog-content/${'a'.repeat(length)}/images/cover.webp`)]) {
    const html = `<p dir="auto"><a target="_blank" rel="noopener noreferrer nofollow" href="${camo(url)}">${image(url)}</a></p>`;
    assert.equal(restoreOwnedAssetImages(html), html.replaceAll(camo(url), url));
  }
});

test('preserves explicit destinations, other proxied images, and existing raw URLs', () => {
  const url = own();
  const external = 'https://example.com/cover.png';
  const html = `<a href="https://example.com/article">${image(url)}</a>${image(external)}<img src="https://raw.githubusercontent.com/example/images/cover.png">`;
  assert.equal(restoreOwnedAssetImages(html), html.replace(camo(url), url));
});

test('leaves non-owned, non-content-addressed, or mismatched Camo markup unchanged', () => {
  for (const [url, src] of [
    [own().replace('assets.youngwon.me', 'assets.youngwon.me.example.com')],
    [own().replace('/blog/', '/portfolio/')],
    [own().replace('.png', '.html')],
    [own() + '?v=1'],
    [own().replace('https://', 'http://')],
    [own(), camo('https://example.com/other.png')],
    [own(), 'https://example.com/cover.png'],
  ]) {
    const html = image(url, src);
    assert.equal(restoreOwnedAssetImages(html), html);
  }
});
