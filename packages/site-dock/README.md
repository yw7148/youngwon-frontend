# Youngwon navigation and design tokens

Portfolio, Blog and DevHub render the same `siteMenu` from `links.ts`, SVG paths
from `icons.ts`, and the fonts and tokens in `dock.css`. React uses `SiteDock.tsx`.
The [Astro header](../../apps/blog/src/components/SiteHeader.astro) uses native HTML.
Both adapters attach `bindDock` for keyboard, pointer and preference changes.

## Preferences

`preferences.js` runs synchronously in the head. Next and Astro inline it. Vite
emits a same-origin script so Ethos can keep its existing content security policy.

Only the three exact HTTPS origins use the domain preferences `yw_theme`
(`light`, `dark`, `system`) and `yw_locale` (`ko`, `en`). These Secure, SameSite=Lax
cookies last one year. The Portfolio locale in the URL selects the return links
on the Korean-only Blog and DevHub. Account and login state stay origin-specific.

A valid shared theme wins. Without one, the first valid local `theme` is migrated.
An unset preference follows the device without writing a default. Each origin
keeps a local fallback. With both stores unavailable, changes last for the page.
Preview and development hosts only use local storage.

## Local regression

Build the apps with Node 24. Run the Portfolio production server on port 3000,
Astro dev on 4321 and DevHub Vite preview on 4173. From the workspace root run
`node packages/site-dock/browser.mjs`. Override the ports with `PORTFOLIO_PORT`,
`BLOG_PORT` and `DEVHUB_PORT`. Optional `CAPTURE_DIR` saves desktop and mobile views.

Playwright intercepts app URLs in fresh Chromium and WebKit contexts and serves
them from loopback to exercise actual subdomain cookie behavior. The tests use
synthetic public notes and require the public blog collection and image CDN.

## Licenses

- [Pretendard 1.3.9](https://github.com/orioncactus/pretendard/tree/v1.3.9), [SIL OFL 1.1](licenses/Pretendard-OFL.txt). The regular variable WOFF2 matches the approved board and the published release.
- [Fraunces](https://github.com/google/fonts/tree/main/ofl/fraunces), [SIL OFL 1.1](licenses/Fraunces-OFL.txt). The regular variable font matches the approved board and Google Fonts distribution.
- [Lucide](https://github.com/lucide-icons/lucide), [ISC and Feather MIT attribution](licenses/Lucide.txt).
- [GitHub mark from Octicons](https://github.com/primer/octicons/blob/main/icons/mark-github-16.svg), [MIT](licenses/Octicons-MIT.txt). GitHub owns its marks.
