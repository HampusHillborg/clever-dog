import { useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useBooking } from '../components/BookingContext';
import StaffanstorpPricingSection from '../components/staffanstorp/StaffanstorpPricingSection';
import ServiceLinks from '../seo/ServiceLinks';
import LanguageSwitcher from '../components/LanguageSwitcher';
import { localizedServicePage, serviceLocale, serviceText } from '../i18n/service-pages';
import { servicePages, type ServicePageData } from '../seo/pages';

export default function ServicePage({ page: source }: { page: ServicePageData }) {
  const { i18n } = useTranslation();
  const lang = serviceLocale(i18n.resolvedLanguage ?? i18n.language);
  const text = serviceText[lang];
  const page = useMemo(() => localizedServicePage(source, lang), [source, lang]);
  const { openBookingForm, openBoardingForm } = useBooking();
  const isBoarding = page.path === '/hundpensionat';
  const guide = page.guide;
  useEffect(() => {
    const previous = document.documentElement.lang;
    document.documentElement.lang = lang;
    return () => { document.documentElement.lang = previous; };
  }, [lang]);
  useEffect(() => {
    document.title = page.title;
    const setMeta = (selector: string, content: string) => {
      document.querySelector(selector)?.setAttribute('content', content);
    };
    setMeta('meta[name="description"]', page.description);
    setMeta('meta[property="og:title"]', page.title);
    setMeta('meta[property="og:description"]', page.description);
    setMeta('meta[property="og:url"]', `https://cleverdog.se${page.path}`);
    setMeta('meta[name="twitter:title"]', page.title);
    setMeta('meta[name="twitter:description"]', page.description);
    document.querySelector('link[rel="canonical"]')?.setAttribute('href', `https://cleverdog.se${page.path}`);
  }, [page]);
  return <>
    <header className="bg-white border-b border-orange-100">
      <nav aria-label={text.nav} className="container mx-auto px-4 py-5 flex flex-wrap items-center gap-5">
        <a href="/" className="text-2xl font-bold text-orange-600 mr-auto">Clever Dog</a>
        {servicePages.filter(item => item.path !== '/vanliga-fragor').map(item =>
          <a key={item.path} href={item.path} className="font-semibold text-gray-800">{localizedServicePage(item, lang).label}</a>
        )}
        <a href="/#contact" className="font-semibold text-orange-700">{text.contact}</a>
        <LanguageSwitcher />
      </nav>
    </header>
    <main>
      <section className="bg-gradient-to-br from-orange-50 to-white py-14 md:py-20">
        <div className="max-w-4xl mx-auto px-5">
          <nav aria-label={text.breadcrumbs} className="text-sm text-gray-600 mb-7"><a href="/" className="underline">{text.home}</a> / <span aria-current="page">{page.label}</span></nav>
          <p className="text-orange-700 font-semibold mb-3">{text.near}</p>
          <h1 className="text-4xl md:text-5xl font-bold text-gray-900 mb-6">{page.heading}</h1>
          <p className="text-lg leading-relaxed text-gray-700">{page.intro}</p>
          <div className="flex flex-wrap gap-4 mt-8">
            <button type="button" onClick={isBoarding ? openBoardingForm : openBookingForm} className="rounded-full bg-orange-600 text-white px-6 py-3 font-semibold">{isBoarding ? text.boarding : text.inquire}</button>
            <a href="tel:+46737129650" className="rounded-full border border-orange-600 text-orange-800 px-6 py-3 font-semibold">{text.call} 073-712 96 50</a>
          </div>
          <noscript><p className="mt-4">{text.noScript} <a href="mailto:info@cleverdog.se" className="underline">info@cleverdog.se</a>.</p></noscript>
        </div>
      </section>
      <div className="max-w-4xl mx-auto px-5 py-12 space-y-10">
        {page.sections.map(section => <section key={section.heading}>
          <h2 className="text-2xl font-bold text-gray-900 mb-3">{section.heading}</h2>
          <p className="text-gray-700 text-lg leading-relaxed">{section.text}</p>
        </section>)}
        {guide && <section aria-labelledby="service-guide-details" className="rounded-2xl border border-orange-100 bg-orange-50 p-5 sm:p-8">
          <h2 id="service-guide-details" className="mb-5 text-2xl font-bold text-gray-900">{guide.heading}</h2>
          <ol className="ml-5 list-decimal space-y-4 text-gray-700">
            {guide.steps.map(step => <li key={step.label} className="pl-1">
              <strong className="block text-gray-900">{step.label}</strong>
              <p>{step.detail}</p>
            </li>)}
          </ol>
          <ul className="mt-6 space-y-3">
            {guide.links.map(link => <li key={link.href}>
              <a className="text-orange-800 underline underline-offset-2" href={link.href}>{link.label}</a>
            </li>)}
          </ul>
        </section>}
      </div>
      {page.path === '/priser' && <StaffanstorpPricingSection />}
      <ServiceLinks />
    </main>
    <footer className="bg-gray-900 text-white py-10"><div className="max-w-4xl mx-auto px-5">
      <p className="font-bold text-xl mb-3">Clever Dog</p>
      <address className="not-italic mb-3">{`${text.address}: Malmövägen 7, 245 31 Staffanstorp`}</address>
      <p><a href="tel:+46737129650">073-712 96 50</a> · <a href="mailto:info@cleverdog.se">info@cleverdog.se</a></p>
      <p className="mt-5 text-sm"><a href="/integritetspolicy" className="underline">{text.privacy}</a> · <a href="/" className="underline">{text.back}</a></p>
    </div></footer>
  </>;
}
