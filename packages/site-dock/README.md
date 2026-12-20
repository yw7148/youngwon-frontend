# Youngwon navigation and design tokens

Portfolio, DevHub and Blog share the sky palette, local fonts and navigation
styles in `dock.css` and public destinations in `links.ts`. The two React apps
use `SiteDock.tsx` with `next-themes`. The Astro blog uses native markup in
[`SiteHeader.astro`](../../apps/blog/src/components/SiteHeader.astro) and applies
the same `dark` class before first paint. Each origin stores its own theme.

## Licenses

- [Pretendard 1.3.9](https://github.com/orioncactus/pretendard/tree/v1.3.9), [SIL OFL 1.1](licenses/Pretendard-OFL.txt). The regular variable WOFF2 matches the approved board and the published release.
- [Fraunces](https://github.com/google/fonts/tree/main/ofl/fraunces), [SIL OFL 1.1](licenses/Fraunces-OFL.txt). The regular variable font matches the approved board and Google Fonts distribution.
- [Lucide](https://github.com/lucide-icons/lucide), [ISC and Feather MIT attribution](licenses/Lucide.txt).
- [GitHub mark from Octicons](https://github.com/primer/octicons/blob/main/icons/mark-github-16.svg), [MIT](licenses/Octicons-MIT.txt). GitHub owns its marks.
