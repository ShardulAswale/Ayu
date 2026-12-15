import { Check } from 'lucide-react';

type Programme = { name: string; price: string; duration: string; sessions: string; support: string; physiotherapy: string; featured?: boolean };

const programmes: Programme[] = [
  { name: '3-Month Programme', price: '₹20,000', duration: '3 months', sessions: 'One detailed session every 15 days', support: 'Weekly touchpoints, alternating between a brief check-in and a detailed session', physiotherapy: 'Monthly review. Your physiotherapist creates and updates the plan every month.' },
  { name: '6-Month Programme', price: '₹35,000', duration: '6 months', sessions: 'One detailed session every 15 days for six months', support: 'Reach out with questions whenever needed. No separate weekly touchpoints.', physiotherapy: 'Monthly review. Your physiotherapist creates and updates the plan every month.' },
  { name: '6-Month Intensive', price: '₹50,000', duration: '6 months', sessions: 'One detailed session every week for six months', support: 'More frequent guidance, regular progress monitoring and support to help you stay consistent', physiotherapy: 'Weekly physiotherapy session', featured: true },
];

const expertise = ['Metabolic health', 'Diabetes', 'PCOS', 'Infertility', 'Perimenopause', 'Menopause'];

export function ProgrammesSection() {
  return <>
    <section className="rates-expertise" id="expertise" aria-labelledby="expertise-title"><div className="container rates-expertise-grid">
      <div><span className="rates-section-number">02 / EXPERTISE</span><h2 id="expertise-title">Support through every stage of life</h2></div>
      <div><div className="rates-chips">{expertise.map(item => <span key={item}><Check size={14}/>{item}</span>)}</div><p><strong>Lifestyle modification and habit formation.</strong> We build a sustainable structure using foods that are already part of your kitchen, with step-by-step guidance shaped around your routine.</p></div>
    </div></section>

    <section className="rates-programmes" id="programmes" aria-labelledby="programmes-title"><div className="container">
      <div className="rates-section-heading"><div><span className="rates-section-number">03 / PROGRAMMES</span><h2 id="programmes-title">Choose your level of support</h2></div><p>All fees are in Indian Rupees (₹).</p></div>
      <div className="programme-grid">{programmes.map(programme => <article className={`programme-card${programme.featured ? ' programme-card--featured' : ''}`} key={programme.name}>
        {programme.featured && <span className="programme-badge">Most support</span>}<p className="programme-name">{programme.name}</p><p className="programme-price">{programme.price}</p>
        <dl><div><dt>Duration</dt><dd>{programme.duration}</dd></div><div><dt>Detailed sessions</dt><dd>{programme.sessions}</dd></div><div><dt>Between sessions</dt><dd>{programme.support}</dd></div><div><dt>Physiotherapy</dt><dd>{programme.physiotherapy}</dd></div></dl>
      </article>)}</div>
    </div></section>

    <section className="consultation-section"><div className="container consultation-card"><div><span className="rates-section-number">START HERE</span><h2>Want to experience how we work?</h2><p>Begin with one detailed consultation. We review your diet and give you a clear first foundation for what needs to change.</p></div><div className="consultation-price"><span>Single consultation</span><strong>₹1,500</strong></div></div></section>
  </>;
}
