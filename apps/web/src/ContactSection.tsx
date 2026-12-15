import React from 'react';
import { ArrowRight, Mail, MapPin, Phone } from 'lucide-react';

const contactEmail = (import.meta.env.VITE_CONTACT_EMAIL || '').trim();
const contactPhone = (import.meta.env.VITE_CONTACT_PHONE || '').trim();
const phoneHref = contactPhone ? `tel:${contactPhone.replace(/[^+\d]/g, '')}` : '';

export function ContactSection() {
  const [status, setStatus] = React.useState('');

  function sendEmail(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!contactEmail) { setStatus('Contact email is not configured yet. Please use the phone contact when available.'); return; }
    const form = new FormData(event.currentTarget);
    const name = String(form.get('name') || '').trim();
    const email = String(form.get('email') || '').trim();
    const phone = String(form.get('phone') || '').trim();
    const programme = String(form.get('programme') || '').trim();
    const message = String(form.get('message') || '').trim();
    const subject = encodeURIComponent(`Ayu programme enquiry from ${name}`);
    const body = encodeURIComponent([`Name: ${name}`, `Email: ${email}`, `Phone: ${phone || 'Not provided'}`, `Interested in: ${programme}`, '', message].join('\n'));
    window.location.href = `mailto:${contactEmail}?subject=${subject}&body=${body}`;
    setStatus('Your email application has been opened with the enquiry ready to send.');
  }

  return <section className="contact-section" id="contact" aria-labelledby="contact-title"><div className="container contact-grid">
    <div className="contact-intro"><span className="rates-section-number">05 / CONTACT</span><h2 id="contact-title">Let’s talk about your health goals.</h2><p>Share a little about what you are looking for. Your message will be prepared in your email application for you to review and send to Shruti.</p>
      <div className="contact-details">
        {contactPhone ? <a href={phoneHref}><Phone size={19}/><span><small>Call or WhatsApp</small>{contactPhone}</span></a> : <div><Phone size={19}/><span><small>Phone</small>To be confirmed</span></div>}
        {contactEmail ? <a href={`mailto:${contactEmail}`}><Mail size={19}/><span><small>Email</small>{contactEmail}</span></a> : <div><Mail size={19}/><span><small>Email</small>To be confirmed</span></div>}
        <div><MapPin size={19}/><span><small>Consultations</small>Online and by appointment</span></div>
      </div>
    </div>
    <form className="contact-form" onSubmit={sendEmail}>
      <div className="contact-form-row"><label>Full name<input name="name" type="text" autoComplete="name" maxLength={100} required /></label><label>Email address<input name="email" type="email" autoComplete="email" maxLength={160} required /></label></div>
      <div className="contact-form-row"><label>Phone number<input name="phone" type="tel" autoComplete="tel" maxLength={30} /></label><label>Interested in<select name="programme" defaultValue="Single consultation"><option>Single consultation</option><option>3-Month Programme</option><option>6-Month Programme</option><option>6-Month Intensive</option><option>Not sure yet</option></select></label></div>
      <label>How can Shruti help?<textarea name="message" rows={5} maxLength={2000} required /></label>
      <button className="contact-submit" type="submit" disabled={!contactEmail}>Prepare email <ArrowRight size={18}/></button>
      <p className="contact-privacy">Your details are not stored by this website. The final email is sent only when you approve it in your email application.</p>{status && <p className="contact-status" role="status">{status}</p>}
    </form>
  </div></section>;
}
