'use client';

import { useEffect, useRef } from 'react';
import { bindDock } from './behavior';
import { icons } from './icons';
import { siteMenu, type DockOptions } from './links';

function Icon({ name }: { name: keyof typeof icons }) {
  return <svg aria-hidden="true" data-icon={name} viewBox={name === 'github' ? '0 0 16 16' : '0 0 24 24'}>
    <path d={icons[name]} />
  </svg>;
}

export function SiteDock(options: DockOptions) {
  const menu = siteMenu(options);
  const nav = useRef<HTMLElement>(null);
  useEffect(() => bindDock(nav.current!, options.site === 'portfolio'), [options.site]);

  const panelLinks = (links: typeof menu.links) => links.map(link =>
    <li key={link.href}><a href={link.href} hrefLang={link.lang} aria-current={link.current}>
      <Icon name={link.icon} /><span lang={link.lang}>{link.label}</span>
    </a></li>
  );
  return <header className="site-header">
    <nav className="site-dock" aria-label={menu.label} ref={nav}>
      {menu.top.map(link =>
        <a key={link.icon} className="dock-item" href={link.href} aria-current={link.current}
          {...(link.externalLabel && { target: '_blank', rel: 'noopener noreferrer', 'aria-label': link.externalLabel })}>
          <Icon name={link.icon} /><span>{link.label}</span>
        </a>
      )}
      <details className="dock-more">
        <summary className="dock-item"><Icon name="more" /><span>{menu.more}</span></summary>
        <ul className="dock-panel">
          {panelLinks(menu.links)}
          <li><button type="button" data-theme-toggle><Icon name="moon" /><Icon name="sun" />{menu.theme}</button></li>
          <li><button type="button" data-theme-system><Icon name="system" />{menu.system}</button></li>
          {panelLinks(menu.account)}
        </ul>
      </details>
    </nav>
  </header>;
}
