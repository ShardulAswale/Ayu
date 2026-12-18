import React from 'react';
import { ArrowUp, Menu, X } from 'lucide-react';
import { BrandLogo } from '../BrandLogo';
import { navigation, site } from './content';

export function Header({ activePath }: { activePath: string }) {
  const [menuOpen, setMenuOpen] = React.useState(false);
  const [scrolled, setScrolled] = React.useState(false);
  const [scrollProgress, setScrollProgress] = React.useState(0);
  const menuRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const update = () => {
      setScrolled(window.scrollY > 30);
      const distance = document.documentElement.scrollHeight - window.innerHeight;
      setScrollProgress(distance > 0 ? Math.min(window.scrollY / distance, 1) : 0);
    };
    update(); window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, []);
  React.useEffect(() => {
    document.body.classList.toggle('menu-open', menuOpen);
    if (!menuOpen) return () => document.body.classList.remove('menu-open');
    const previousFocus = document.activeElement as HTMLElement | null;
    const focusable = menuRef.current?.querySelectorAll<HTMLElement>('a[href], button:not([disabled])');
    focusable?.[0]?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
      if (event.key !== 'Tab' || !focusable?.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.classList.remove('menu-open');
      previousFocus?.focus();
    };
  }, [menuOpen]);
  const close = () => setMenuOpen(false);
  return <header className={`portfolio-header${scrolled ? ' is-scrolled' : ''}`}>
    <div className="portfolio-nav-shell">
      <a className="portfolio-logo" href="/" aria-label="AYU home"><BrandLogo compact/></a>
      <nav className="desktop-nav" aria-label="Main navigation">{navigation.map(item => <a className={activePath === item.href ? 'is-active' : ''} href={item.href} key={item.href}>{item.label}</a>)}</nav>
      <div className="nav-actions"><a className="nav-book" href="/contact">Book a consultation</a><a className="nav-login" href="/signin">Client login</a></div>
      <button className="mobile-menu-trigger" type="button" onClick={() => setMenuOpen(true)} aria-label="Open navigation" aria-controls="mobile-navigation" aria-expanded={menuOpen}><Menu/></button>
    </div>
    <div ref={menuRef} id="mobile-navigation" className={`mobile-menu${menuOpen ? ' is-open' : ''}`} role="dialog" aria-modal="true" aria-label="Site navigation" aria-hidden={!menuOpen}>
      <div className="mobile-menu-top"><BrandLogo compact/><button type="button" onClick={close} aria-label="Close navigation"><X/></button></div>
      <nav aria-label="Mobile navigation">{navigation.map((item, index) => <a tabIndex={menuOpen ? 0 : -1} href={item.href} onClick={close} key={item.href}><span>0{index + 1}</span>{item.label}</a>)}</nav>
      <div className="mobile-menu-actions"><a tabIndex={menuOpen ? 0 : -1} href="/contact" onClick={close}>Book a consultation</a><a tabIndex={menuOpen ? 0 : -1} href="/signin" onClick={close}>Client login</a></div>
    </div>
    <span className="page-scroll-progress" style={{ transform: `scaleX(${scrollProgress})` }} aria-hidden="true"/>
  </header>;
}

export function Footer() {
  return <footer className="portfolio-footer"><div className="portfolio-container footer-grid">
    <div className="footer-brand"><BrandLogo compact inverse/><p>{site.description}</p></div>
    <div><span className="footer-label">Explore</span>{navigation.slice(1).map(item => <a href={item.href} key={item.href}>{item.label}</a>)}</div>
    <div><span className="footer-label">Visit</span><a href="/contact">Contact</a><a href="/privacy">Privacy policy</a><a href="/terms">Terms &amp; disclaimer</a></div>
    <button className="back-to-top" type="button" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}><ArrowUp/><span>Back to top</span></button>
  </div><div className="portfolio-container footer-bottom"><span>© {new Date().getFullYear()} AYU by Shruti Kulkarni</span><span>Nutrition information is educational and does not replace individual medical care.</span></div></footer>;
}

export function PageShell({ activePath, children }: { activePath: string; children: React.ReactNode }) {
  React.useEffect(() => { window.scrollTo(0, 0); }, [activePath]);
  return <div className="portfolio-site"><a className="skip-link" href="#portfolio-content">Skip to main content</a><div className="page-curtain" aria-hidden="true"><span/></div><Header activePath={activePath}/><div id="portfolio-content">{children}</div><Footer/></div>;
}
