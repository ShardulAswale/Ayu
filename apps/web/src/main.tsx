import React from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { ActivatePage } from './ActivatePage';
import { DashboardPage } from './DashboardPage';
import { LoginPage } from './LoginPage';
import { isDashboardPath } from './role-routing.mjs';
import { AboutPage, ApproachPage, ContactPage, HomePage, InsightsPage, LegalPage, ServicesPage } from './portfolio/PublicPages';

function SignInRedirect() {
  React.useEffect(() => { window.location.replace('/signin'); }, []);
  return <main className="route-status"><p>Redirecting to <a href="/signin">client login</a>…</p></main>;
}

function NotFoundPage() {
  return <main className="route-status"><span>404</span><h1>That page could not be found.</h1><a href="/">Return to AYU home</a></main>;
}

const publicRoutes: Record<string, React.ReactNode> = {
  '/': <HomePage/>,
  '/about': <AboutPage/>,
  '/services': <ServicesPage/>,
  '/approach': <ApproachPage/>,
  '/insights': <InsightsPage/>,
  '/contact': <ContactPage/>,
  '/privacy': <LegalPage kind="privacy"/>,
  '/terms': <LegalPage kind="terms"/>,
};

function App() {
  const [route, setRoute] = React.useState(window.location.hash);
  React.useEffect(() => { const onHashChange = () => setRoute(window.location.hash); window.addEventListener('hashchange', onHashChange); return () => window.removeEventListener('hashchange', onHashChange); }, []);
  const pathname = window.location.pathname.replace(/\/$/, '') || '/';
  if (isDashboardPath(pathname) || route === '#dashboard') return <DashboardPage/>;
  if (pathname === '/admin' || pathname === '/login' || route === '#login') return <SignInRedirect/>;
  if (pathname === '/signin') return <LoginPage/>;
  if (route.startsWith('#activate?')) return <ActivatePage token={new URLSearchParams(route.slice('#activate?'.length)).get('token') || ''}/>;
  return publicRoutes[pathname] || <NotFoundPage/>;
}

createRoot(document.getElementById('root')!).render(<React.StrictMode><App/></React.StrictMode>);
