import React from 'react';
import { ContactSection } from '../ContactSection';
import { ProgrammesSection } from '../ProgrammesSection';
import { approachStages, insightTopics, services, site, verifiedQualifications } from './content';
import { PageShell } from './Chrome';
import { Reveal } from './Reveal';
import { Seo } from './Seo';

function EditorialHero({ eyebrow, title, italic, copy }: { eyebrow: string; title: string; italic?: string; copy: string }) {
  return <section className="page-hero"><div className="portfolio-container"><Reveal><span className="editorial-kicker">{eyebrow}</span><h1>{title}<br/>{italic && <em>{italic}</em>}</h1><p>{copy}</p></Reveal></div></section>;
}

function CredentialsStrip() {
  return <section className="credibility-strip" aria-label="Professional credibility"><div className="portfolio-container credibility-grid">
    <Reveal className="credibility-lead"><strong>12<sup>+</sup></strong><span>Years of clinical and<br/>coaching experience</span></Reveal>
    <Reveal delay={90}><strong className="word-stat">Personal</strong><span>Guidance shaped around<br/>real lives and routines</span></Reveal>
    <Reveal delay={180}><strong className="word-stat">Practical</strong><span>Habits designed for<br/>lasting change</span></Reveal>
  </div></section>;
}

function ExpertiseShowcase({ compact = false }: { compact?: boolean }) {
  const [active, setActive] = React.useState(0);
  const selected = services[active];
  return <section className={`expertise-showcase${compact ? ' compact' : ''}`}><div className="portfolio-container">
    <Reveal className="section-intro"><span className="editorial-kicker">AREAS OF EXPERTISE</span><h2>Care that sees the<br/><em>whole person.</em></h2></Reveal>
    <div className="expertise-layout"><div className="expertise-list" role="list">{services.map((service, index) => <button className={index === active ? 'is-active' : ''} type="button" onMouseEnter={() => setActive(index)} onFocus={() => setActive(index)} onClick={() => setActive(index)} aria-expanded={index === active} key={service.id}><span>{String(index + 1).padStart(2, '0')}</span><strong>{service.title}</strong><i aria-hidden="true"/></button>)}</div>
      <div className="expertise-visual" aria-live="polite"><div className="expertise-orbit" aria-hidden="true"><span/><span/></div><span className="expertise-index">{String(active + 1).padStart(2, '0')}</span><div><h3>{selected.title}</h3><p>{selected.summary}</p><p className="expertise-detail">{selected.detail}</p></div></div>
    </div>
  </div></section>;
}

function ApproachStory({ preview = false }: { preview?: boolean }) {
  const stages = preview ? approachStages.slice(0, 3) : approachStages;
  return <section className="approach-story"><div className="portfolio-container approach-layout">
    <div className="approach-sticky"><span className="editorial-kicker">THE AYU APPROACH</span><h2>Small changes.<br/><em>Meaningful progress.</em></h2><p>Care unfolds as a conversation—not a rigid prescription. Every stage brings the recommendation closer to real life.</p>{preview && <a className="text-link" href="/approach">Explore the complete approach</a>}<div className="approach-progress" aria-hidden="true"><span style={{ height: `${stages.length / approachStages.length * 100}%` }}/></div></div>
    <div className="approach-steps">{stages.map((stage, index) => <Reveal className="approach-step" key={stage.title}><span>{String(index + 1).padStart(2, '0')}</span><div><h3>{stage.title}</h3><p>{stage.text}</p></div></Reveal>)}</div>
  </div></section>;
}

function SignatureVisual() {
  return <section className="signature-visual"><div className="signature-botanical" aria-hidden="true"><span/><span/><span/></div><div className="portfolio-container"><Reveal><span>Food · routine · culture · context</span><blockquote>“Healthy living should<br/><em>fit your life.</em>”</blockquote></Reveal></div></section>;
}

function EditorialRibbon() {
  const items = ['Personalised nutrition', 'Metabolic health', 'Women’s wellness', 'Sustainable habits'];
  return <div className="editorial-ribbon" aria-label="AYU areas of practice"><div className="editorial-ribbon-track">{[...items, ...items].map((item, index) => <React.Fragment key={`${item}-${index}`}><span>{item}</span><i aria-hidden="true">✦</i></React.Fragment>)}</div></div>;
}

function InsightsPreview() {
  return <section className="insights-preview"><div className="portfolio-container"><Reveal className="section-intro horizontal"><div><span className="editorial-kicker">NUTRITION NOTES</span><h2>Ideas for a more<br/><em>considered everyday.</em></h2></div><a className="text-link" href="/insights">Browse future resources</a></Reveal>
    <div className="insight-editorial-grid">{insightTopics.slice(0, 3).map((topic, index) => <Reveal className={index === 0 ? 'insight-featured' : 'insight-supporting'} delay={index * 80} key={topic.title}><article><span>{topic.category} · Coming soon</span><h3>{topic.title}</h3><p>{topic.description}</p></article></Reveal>)}</div>
  </div></section>;
}

function ConsultationBanner() {
  return <section className="consultation-banner"><div className="portfolio-container"><Reveal><span className="editorial-kicker">BEGIN A CONVERSATION</span><h2>Let’s build a healthier<br/><em>relationship with food.</em></h2><p>Start with a consultation to discuss your goals, routines and the kind of support that may fit.</p><a className="light-button" href="/contact">Book a consultation</a></Reveal></div></section>;
}

export function HomePage() {
  return <PageShell activePath="/"><Seo title="Personalised Nutrition & Wellness" description={site.description}/><main>
    <section className="portfolio-hero"><div className="portfolio-container hero-editorial-grid"><div className="hero-editorial-copy"><span className="editorial-kicker hero-line-1">AYU — PERSONALISED NUTRITION &amp; WELLNESS</span><h1><span className="hero-line-2">Nutrition that</span><br/><em className="hero-line-3">understands you.</em></h1><p className="hero-line-4">{site.description}</p><div className="hero-editorial-actions hero-line-4"><a className="dark-button" href="/contact">Book a consultation</a><a className="text-link" href="/approach">Discover my approach</a></div><div className="hero-identity hero-line-4"><strong>Shruti Kulkarni</strong><span>{site.designation}</span></div></div>
      <figure className="hero-editorial-portrait"><div className="portrait-mask"><img src="/shruti-kulkarni-cutout.webp" alt="Shruti Kulkarni, dietitian, lifestyle coach and certified diabetes educator" width="1254" height="1254" fetchPriority="high"/></div><figcaption>Nutrition that begins with listening.</figcaption></figure><a className="scroll-cue" href="#credibility"><span/>Scroll to explore</a>
    </div></section>
    <div id="credibility"><CredentialsStrip/></div>
    <section className="home-about"><div className="portfolio-container home-about-grid"><Reveal className="home-about-portrait"><img src="/shruti-kulkarni-cutout.webp" alt="Shruti Kulkarni" width="1254" height="1254" loading="lazy"/></Reveal><Reveal className="home-about-copy"><span className="editorial-kicker">MEET SHRUTI</span><h2>Making nutrition<br/><em>personal again.</em></h2><p className="lead">For more than twelve years, Shruti has worked at the meeting point of clinical nutrition, education and sustainable lifestyle change.</p><p>Her approach brings together evidence-informed thinking, compassionate listening and practical recommendations grounded in familiar food, culture and daily routines.</p><a className="text-link" href="/about">More about Shruti</a></Reveal></div></section>
    <ExpertiseShowcase compact/>
    <ApproachStory preview/>
    <SignatureVisual/>
    <EditorialRibbon/>
    <ProgrammesSection/>
    <InsightsPreview/>
    <ConsultationBanner/>
  </main></PageShell>;
}

export function AboutPage() {
  return <PageShell activePath="/about"><Seo title="About Shruti" description="Meet Shruti Kulkarni, dietitian, lifestyle coach and certified diabetes educator behind AYU."/><main><EditorialHero eyebrow="ABOUT SHRUTI" title="Clinical insight." italic="Human understanding." copy="A personal approach to nutrition built on experience, curiosity and respect for the realities of everyday life."/>
    <section className="about-story"><div className="portfolio-container about-story-grid"><Reveal><div className="tall-portrait"><img src="/shruti-kulkarni-cutout.webp" alt="Portrait of Shruti Kulkarni" width="1254" height="1254"/></div></Reveal><Reveal className="about-story-copy"><span className="editorial-kicker">A PRACTICE ROOTED IN LISTENING</span><h2>Care begins with the<br/><em>person, not the plan.</em></h2><p className="lead">Shruti is a dietitian, lifestyle coach and Certified Diabetes Educator with 12+ years of clinical and coaching experience.</p><p>Her work spans diabetes and metabolic health, heart health, women’s health and PCOS, therapeutic nutrition, continuous glucose monitoring–informed conversations, nutrigenomics and corporate wellness.</p><p>She believes sustainable change is rarely created by stricter rules. It grows from understanding context, reducing friction and building a structure that feels possible on ordinary days.</p><blockquote>“The best nutrition plan is one that respects your health needs—and still belongs in your life.”</blockquote></Reveal></div></section>
    <section className="qualifications"><div className="portfolio-container"><span className="editorial-kicker">VERIFIED PROFESSIONAL DETAILS</span><div className="qualification-list">{verifiedQualifications.map((item, index) => <Reveal key={item} delay={index * 60}><span>{String(index + 1).padStart(2, '0')}</span><p>{item}</p></Reveal>)}</div><p className="source-note">Employment dates and organisation-specific responsibilities will be published after the professional CV is supplied and verified.</p></div></section><ConsultationBanner/></main></PageShell>;
}

export function ServicesPage() {
  return <PageShell activePath="/services"><Seo title="Nutrition Services" description="Explore personalised nutrition, metabolic health, women’s health, clinical nutrition and lifestyle coaching services from AYU."/><main><EditorialHero eyebrow="NUTRITION SERVICES" title="Expert guidance." italic="Made personal." copy="Choose support that considers health information, food preferences, culture, daily routines and the pace of real life."/><ExpertiseShowcase/><ProgrammesSection/><ConsultationBanner/></main></PageShell>;
}

export function ApproachPage() {
  return <PageShell activePath="/approach"><Seo title="The AYU Approach" description="Discover AYU’s five-stage personalised nutrition approach: understand, assess, personalise, support and sustain."/><main><EditorialHero eyebrow="THE AYU APPROACH" title="Structured with care." italic="Flexible by design." copy="A collaborative process that turns relevant information into practical, personalised action without losing sight of everyday life."/><ApproachStory/><SignatureVisual/><section className="approach-principles"><div className="portfolio-container"><Reveal className="section-intro"><span className="editorial-kicker">WHAT GUIDES THE WORK</span><h2>Science, context<br/><em>and compassion.</em></h2></Reveal><div className="principle-grid"><Reveal><h3>Evidence-informed</h3><p>Recommendations are grounded in established nutrition principles and relevant clinical information.</p></Reveal><Reveal delay={80}><h3>Culturally familiar</h3><p>Everyday foods and Indian meal patterns are treated as a foundation, not an obstacle.</p></Reveal><Reveal delay={160}><h3>Designed to evolve</h3><p>Progress is reviewed and recommendations adapt as needs, routines and confidence change.</p></Reveal></div></div></section><ConsultationBanner/></main></PageShell>;
}

export function InsightsPage() {
  return <PageShell activePath="/insights"><Seo title="Nutrition Insights" description="Upcoming evidence-informed nutrition resources from AYU on Indian nutrition, metabolic health, women’s health and sustainable habits."/><main><EditorialHero eyebrow="NUTRITION INSIGHTS" title="Read slowly." italic="Use thoughtfully." copy="A future editorial library for practical nutrition ideas, familiar food and the habits that shape health over time."/><section className="insights-library"><div className="portfolio-container"><div className="insight-notice"><strong>Editorial library in preparation</strong><p>These are planned resource themes, not published clinical guidance. Articles will be reviewed before release.</p></div><div className="insights-list">{insightTopics.map((topic, index) => <Reveal key={topic.title} delay={index * 60}><article><span>{String(index + 1).padStart(2, '0')}</span><div><small>{topic.category}</small><h2>{topic.title}</h2><p>{topic.description}</p></div><b>Coming soon</b></article></Reveal>)}</div></div></section><ConsultationBanner/></main></PageShell>;
}

export function ContactPage() {
  return <PageShell activePath="/contact"><Seo title="Contact & Consultation" description="Contact Shruti Kulkarni to enquire about an AYU personalised nutrition consultation."/><main><EditorialHero eyebrow="CONTACT & CONSULTATION" title="Start with a" italic="conversation." copy="Tell Shruti what you are hoping to work on and which kind of support you are considering."/><ContactSection/></main></PageShell>;
}

export function LegalPage({ kind }: { kind: 'privacy' | 'terms' }) {
  const privacy = kind === 'privacy';
  return <PageShell activePath=""><Seo title={privacy ? 'Privacy Policy' : 'Terms & Disclaimer'} description={`${privacy ? 'Privacy information' : 'Terms and nutrition disclaimer'} for the AYU public website.`}/><main><EditorialHero eyebrow="AYU INFORMATION" title={privacy ? 'Privacy policy.' : 'Terms & disclaimer.'} copy={privacy ? 'A plain-language summary of how this public portfolio handles enquiries.' : 'Important information about using this website and its nutrition content.'}/><section className="legal-copy"><div className="portfolio-container"><h2>{privacy ? 'Public website privacy' : 'Educational information only'}</h2>{privacy ? <><p>This public website does not create patient accounts or store contact-form entries. The current enquiry form opens your email application, where you control whether the message is sent.</p><p>Do not include urgent, highly sensitive or emergency medical information in an email enquiry. Contact details displayed on this site are public business contact details.</p><p>When analytics or a direct contact service is introduced, this policy must be updated before that service is enabled.</p></> : <><p>Information on this website is general and educational. It is not a medical diagnosis, emergency service or substitute for care from a qualified clinician who understands your individual circumstances.</p><p>Programme suitability and recommendations are determined through an appropriate consultation. If you have urgent symptoms or concerns, contact local emergency or medical services.</p><p>Prices and programme details may change; current terms should be confirmed before purchase.</p></>}</div></section></main></PageShell>;
}
