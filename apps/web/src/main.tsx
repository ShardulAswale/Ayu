import React from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowRight, CalendarDays, CheckCircle2, HeartPulse, LockKeyhole, Menu, ShieldCheck, Sparkles, UtensilsCrossed } from 'lucide-react';
import './styles.css';
import { BrandLogo } from './BrandLogo';
import { ContactSection } from './ContactSection';
import { ProgrammesSection } from './ProgrammesSection';

const features = [
  { icon: UtensilsCrossed, title: 'Personalised nutrition', text: 'Thoughtful guidance designed around your food preferences, health goals and daily routine.' },
  { icon: HeartPulse, title: 'Sustainable progress', text: 'Practical habit-building with regular reviews and support that evolves with you.' },
  { icon: ShieldCheck, title: 'Dietitian-led care', text: 'Evidence-informed nutrition support from an experienced dietitian and lifestyle coach.' },
];

function App() {
  const [menuOpen, setMenuOpen] = React.useState(false);
  const closeMenu = () => setMenuOpen(false);

  return <>
    <header className="header"><div className="container header-inner">
      <a className="brand brand-signature" href="#home" aria-label="Ayu by Shruti Kulkarni home"><BrandLogo compact/></a>
      <nav className={menuOpen ? 'nav open' : 'nav'} aria-label="Main navigation"><a href="#approach" onClick={closeMenu}>Approach</a><a href="#expertise" onClick={closeMenu}>Expertise</a><a href="#programmes" onClick={closeMenu}>Programmes &amp; rates</a><a href="#about" onClick={closeMenu}>About</a><a href="#contact" onClick={closeMenu}>Contact</a></nav>
      <a className="header-contact" href="#contact">Contact Shruti</a><button className="menu-button" onClick={()=>setMenuOpen(v=>!v)} aria-label="Toggle navigation" aria-expanded={menuOpen}><Menu size={23}/></button>
    </div></header>
    <main id="home">
      <section className="hero"><div className="container hero-grid">
        <div className="hero-copy"><div className="eyebrow"><Sparkles size={15}/> Nutrition <span className="eyebrow-divider">|</span> Wellness</div><h1>Personalised nutrition.<br/><em>Lasting wellness.</em></h1><p className="hero-lede">Ayu is a nutrition and wellness practice by <strong>Shruti Kulkarni</strong>, dietitian, lifestyle coach and certified diabetes educator. Practical, personalised guidance to help you build healthier habits that fit real life.</p><div className="hero-actions"><a className="primary-button" href="#programmes">View programmes <ArrowRight size={18}/></a><a className="hero-secondary-link" href="#contact">Contact Shruti</a></div><div className="hero-footnote"><LockKeyhole size={15}/> Personal nutrition care, supported by experience.</div></div>
        <figure className="hero-profile"><div className="profile-backdrop" aria-hidden="true"><span className="profile-sun"/><span className="profile-arc"/></div><div className="profile-portrait-frame"><img src="/shruti-kulkarni.webp" alt="Portrait of Shruti Kulkarni, dietitian and lifestyle coach" width="240" height="240" decoding="async" fetchPriority="high"/></div><figcaption className="profile-identity"><span className="profile-kicker">Meet your dietitian</span><strong>Shruti Kulkarni</strong><span>Dietitian · Lifestyle Coach</span><small>Certified Diabetes Educator</small></figcaption><div className="profile-experience"><strong>12+</strong><span>years of clinical and<br/>coaching experience</span></div></figure>
      </div></section>
      <section className="intro" id="approach"><div className="container intro-grid"><span className="section-kicker">01 / OUR PHILOSOPHY</span><div><h2>Health is personal.<br/><em>Nutrition should be too.</em></h2><p>Lasting progress comes from understanding the person, not just the numbers. Ayu combines compassionate clinical guidance with practical everyday tools and foods that already belong in your life.</p></div></div></section>
      <ProgrammesSection/>
      <section className="features"><div className="container"><div className="section-heading"><div><span className="section-kicker">04 / THE AYU APPROACH</span><h2>Support for the<br/><em>whole journey.</em></h2></div><p>Thoughtful guidance that adapts as your needs and habits evolve.</p></div><div className="feature-grid">{features.map(({icon:Icon,title,text},i)=><article className="feature-card" key={title}><div className="feature-top"><span>0{i+1}</span><Icon size={25}/></div><h3>{title}</h3><p>{text}</p><span className="feature-arrow"><ArrowRight size={18}/></span></article>)}</div></div></section>
      <section className="about" id="about"><div className="container about-inner"><div className="about-icon"><CalendarDays size={30}/></div><div><span className="section-kicker">ABOUT SHRUTI KULKARNI</span><h2>Experience with care.<br/><em>Nutrition with purpose.</em></h2><p>Shruti Kulkarni is a dietitian, lifestyle coach and Certified Diabetes Educator with 12+ years of clinical and coaching experience. Her approach connects evidence-informed guidance with practical, sustainable daily habits.</p><p>Her work spans diabetes and metabolic health, heart disease, women’s health and PCOS, therapeutic nutrition, CGM-informed coaching, nutrigenomics and corporate wellness. She is a Certified Nutrigenomics Counsellor and a lifetime member of the Indian Dietetic Association.</p></div><div className="about-tag"><CheckCircle2 size={18}/> Dietitian-led</div></div></section>
      <ContactSection/>
    </main>
    <footer className="footer"><div className="container footer-inner"><a className="brand" href="#home" aria-label="Ayu home"><BrandLogo compact inverse/></a><p>By Shruti Kulkarni · Nutrition | Wellness</p><span>© {new Date().getFullYear()} Shardul Aswale. All rights reserved. · Developed by Shardul Aswale</span></div></footer>
  </>;
}

createRoot(document.getElementById('root')!).render(<React.StrictMode><App/></React.StrictMode>);
