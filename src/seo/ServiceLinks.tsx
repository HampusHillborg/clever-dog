import { useTranslation } from 'react-i18next';
import { localizedServicePage, serviceLocale, serviceText } from '../i18n/service-pages';
import { servicePages } from './pages';

export default function ServiceLinks() {
  const { i18n } = useTranslation();
  const lang = serviceLocale(i18n.resolvedLanguage ?? i18n.language);
  const text = serviceText[lang];
  return <section lang={lang} className="bg-orange-50 py-14" aria-labelledby="service-guide-heading">
    <div className="container mx-auto px-4">
      <h2 id="service-guide-heading" className="text-3xl font-bold text-gray-900 mb-4">{text.more}</h2>
      <p className="text-gray-700 mb-6">{text.moreDetail}</p>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {servicePages.map(page => localizedServicePage(page, lang)).map(page => <a key={page.path} href={page.path} className="block rounded-2xl bg-white p-6 border border-orange-100 hover:border-orange-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-600">
          <span className="block text-xl font-bold text-orange-700 mb-2">{page.label} →</span>
          <span className="text-sm text-gray-700">{page.description}</span>
        </a>)}
      </div>
    </div>
  </section>;
}
