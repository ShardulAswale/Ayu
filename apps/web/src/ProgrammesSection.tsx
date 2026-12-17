import { programmes } from './portfolio/content';

export function ProgrammesSection() {
  return <>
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
