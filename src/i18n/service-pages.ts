import { serviceGuides, type ServicePageData } from '../seo/pages';

type Copy = { label: string; title: string; description: string; heading: string; intro: string; sections: readonly (readonly [string,string])[]; guide?: { heading: string; steps: readonly (readonly [string,string])[]; links: readonly string[] } };
type Text = { nav: string; breadcrumbs: string; home: string; contact: string; near: string; inquire: string; boarding: string; call: string; noScript: string; address: string; privacy: string; back: string; more: string; moreDetail: string };
export const serviceLocale = (language?: string): 'sv' | 'en' | 'pl' => {
  const base = language?.toLowerCase().split('-')[0];
  return base === 'en' || base === 'pl' ? base : 'sv';
};
export const serviceText: Record<ReturnType<typeof serviceLocale>, Text> = {
  sv: { nav:'Huvudmeny', breadcrumbs:'Brödsmulor', home:'Hem', contact:'Kontakt', near:'Staffanstorp · nära Malmö och Lund', inquire:'Skicka intresseanmälan', boarding:'Fråga om plats på pensionatet', call:'Ring', noScript:'För intresseanmälan utan JavaScript, ring oss eller mejla', address:'Hunddagis och kontakt', privacy:'Integritetspolicy', back:'Till startsidan', more:'Läs mer inför din hunds vistelse', moreDetail:'Tjänster, priser och praktiska svar från Clever Dog i Staffanstorp.' },
  en: { nav:'Main menu', breadcrumbs:'Breadcrumbs', home:'Home', contact:'Contact', near:'Staffanstorp · near Malmö and Lund', inquire:'Send an enquiry', boarding:'Ask about boarding availability', call:'Call', noScript:'To send an enquiry without JavaScript, call us or email', address:'Dog daycare and contact', privacy:'Privacy policy', back:'Back to homepage', more:'Learn more before your dog’s stay', moreDetail:'Services, prices and practical information from Clever Dog in Staffanstorp.' },
  pl: { nav:'Menu główne', breadcrumbs:'Ścieżka nawigacji', home:'Strona główna', contact:'Kontakt', near:'Staffanstorp · w pobliżu Malmö i Lund', inquire:'Wyślij zapytanie', boarding:'Zapytaj o miejsce w hotelu dla psów', call:'Zadzwoń', noScript:'Aby wysłać zapytanie bez JavaScriptu, zadzwoń lub napisz na adres', address:'Przedszkole dla psów i kontakt', privacy:'Polityka prywatności', back:'Wróć na stronę główną', more:'Dowiedz się więcej przed pobytem psa', moreDetail:'Usługi, ceny i praktyczne informacje od Clever Dog w Staffanstorp.' },
};

const copy: Record<'en' | 'pl', Record<ServicePageData['path'], Copy>> = {
  en: {
    '/hunddagis': {
      label:'Dog daycare', title:'Dog daycare in Staffanstorp | Clever Dog', description:'Compare full-time, part-time and single-day dog daycare in Staffanstorp. Learn about settling in and enquire about a place.',
      heading:'Dog daycare in Staffanstorp', intro:'At Clever Dog, walks, play and activities alternate with quiet rest. Find us at Malmövägen 7 in Staffanstorp. We welcome dogs from Staffanstorp, Malmö, Lund and the surrounding area.',
      sections:[
        ['A daily routine that suits your dog','We group dogs by factors such as age, energy level and size. A day includes group walks, play, lunch and rest. See the daily schedule on our homepage.'],
        ['Full-time, part-time and single days','We offer five-, three- and two-day weekly plans as well as occasional single days. Daycare is open Monday to Thursday 07:00–18:00 and Friday 07:00–17:00, and closed on public holidays. See our prices for each option.'],
        ['A gentle start','All new subscriptions start with a settling-in week. Your dog gets to know a small group of 2–4 dogs and the same staff at a comfortable pace. The week costs SEK 800 per dog.'],
        ['Before your dog starts','Your dog must be vaccinated, insured and at least four months old. We have limited places for dogs taller than 55 cm at the shoulder. Contact us about your dog’s needs and read our FAQs before applying.'],
      ],
      guide:{ heading:'Which daycare option suits you?', steps:[
        ['Full-time or part-time','Start with the weekdays you need help. Ask about a five-day full-time place or a two- or three-day part-time plan.'],
        ['Single day','If you only need care once, tell us the date and ask about a single day.'],
        ['Enquiries and settling in','Tell us your preferred days and start date, your dog’s age and size, and how they get on with other dogs. New subscriptions include a settling-in week before the regular schedule starts.'],
      ], links:['Compare full-time, part-time and single-day prices','See what a day at daycare looks like','Read about vaccinations and the first visit','Need overnight care? Read about dog boarding'] },
    },
    '/hundpensionat': {
      label:'Dog boarding', title:'Dog boarding in Staffanstorp: prices and enquiries | Clever Dog', description:'Planning an overnight stay? See Clever Dog’s boarding prices and check-in times in Staffanstorp and enquire about your dates.',
      heading:'Dog boarding in Staffanstorp', intro:'Need someone to care for your dog while you’re away? Clever Dog offers boarding in Staffanstorp, near Malmö and Lund. Tell us your preferred dates and your dog’s needs so we can discuss the stay.',
      sections:[
        ['Overnight prices','Boarding costs SEK 400 per 24 hours, or SEK 450 including food. The major-holiday rate is SEK 800. See the price list and ask us what applies to your dates.'],
        ['Check-in and planning','Check-in is 10:00–12:00 or 15:00–17:00. Other times cost an extra SEK 200 per started hour. Agree on arrival and collection times with us before the stay.'],
        ['Tell us about your dog','Include the dates, your dog’s age and size, and how they get on with other dogs. Tell us about allergies, food and special needs. We’ll discuss the details and availability before a stay is booked.'],
        ['Contact and address','Contact us about availability and confirm the drop-off and collection address once the stay is confirmed. Call 073-712 96 50 or email info@cleverdog.se. An enquiry is not a confirmed booking.'],
      ],
      guide:{ heading:'Checklist for a boarding enquiry', steps:[
        ['Dates and approximate times','Tell us the first and last day and when you’d like to drop off and collect your dog. Let us know if your dates are flexible.'],
        ['Food and daily routines','Tell us what your dog eats, whether they have any allergies, and what routines we should know about.'],
        ['Your dog’s needs','Describe how your dog usually gets on with other dogs and anything we should consider before the stay.'],
        ['Wait for confirmation','We’ll get back to you about availability and what applies to your dates. Confirm the total price and drop-off location before travelling.'],
      ],links:['See standard and major-holiday boarding rates','Read about vaccinations and getting in touch before a visit','Need care without an overnight stay? Read about dog daycare'] },
    },
    '/priser': {
      label:'Prices', title:'Dog daycare and boarding prices in Staffanstorp | Clever Dog', description:'See Clever Dog’s prices for daycare, part-time plans, single days, settling in and boarding in Staffanstorp.',
      heading:'Dog daycare and boarding prices', intro:'See our current prices in Staffanstorp. Choose full-time or part-time daycare, single daycare days or boarding. Contact us about availability and the option that suits your dog.',
      sections:[['Before you choose','New subscriptions require a settling-in week costing SEK 800 per dog. Daycare is closed on public holidays. Boarding has special major-holiday rates and a fee for check-in outside the stated times.']],
    },
    '/vanliga-fragor': {
      label:'Frequently asked questions', title:'Dog daycare and boarding FAQs | Clever Dog', description:'Find answers about settling in, opening hours, vaccination, age and booking with Clever Dog in Staffanstorp.',
      heading:'Frequently asked questions about Clever Dog', intro:'Here’s some practical information before daycare or boarding. Contact us if you’re unsure how our routines will work for your dog.',
      sections:[
        ['Where is Clever Dog?','Our current address is Malmövägen 7, 245 31 Staffanstorp. We plan to move to a larger daycare on Johan Anders väg in Staffanstorp, near Stora Bernstorp. Follow updates on the homepage and always confirm the address before visiting.'],
        ['When is daycare open?','Monday to Thursday 07:00–18:00 and Friday 07:00–17:00. Daycare is closed on public holidays. Boarding check-in is 10:00–12:00 or 15:00–17:00; other times cost extra.'],
        ['How does settling in work?','New dogs on a subscription have a settling-in week. Your dog starts in a small group of 2–4 dogs and gets to know the same group and staff. It costs SEK 800 per dog.'],
        ['How old does my dog have to be?','Dogs must be at least four months old, vaccinated and insured. We have limited places for dogs over 55 cm at the shoulder. Contact us to discuss your dog’s needs.'],
        ['What vaccinations are required?','We check vaccinations at enrolment and keep records. We require annual vaccinations, including annual kennel cough vaccination. Tell our staff after a new vaccination and check the details with us.'],
        ['What if my dog is ill?','We cannot accept sick dogs. If your dog has symptoms such as coughing, throat-clearing, vomiting or diarrhoea, contact us before drop-off. Ask a vet about medical concerns.'],
        ['Can my dog come when she’s in season?','Females in season are welcome when space and time permit. If our separate pens are full, your dog needs to stay home. Contact us in advance. We prefer male dogs to be neutered.'],
        ['How do I enquire about a place?','Use the enquiry form, call 073-712 96 50 or email info@cleverdog.se. Tell us about your dog and the plan or dates you need. We’ll reply about availability and conditions; an enquiry is not a booking confirmation.'],
      ],
    },
  },
  pl: {
    '/hunddagis': {
      label:'Przedszkole dla psów', title:'Przedszkole dla psów w Staffanstorp | Clever Dog', description:'Porównaj opiekę nad psem przez cały tydzień, przez kilka dni lub jednorazowo. Dowiedz się, jak wygląda adaptacja, i zapytaj o miejsce w Staffanstorp.',
      heading:'Przedszkole dla psów w Staffanstorp', intro:'W Clever Dog spacery, zabawa i zajęcia przeplatają się ze spokojnym odpoczynkiem. Działamy przy Malmövägen 7 w Staffanstorp. Zapraszamy psy ze Staffanstorp, Malmö, Lund i okolic.',
      sections:[
        ['Dzień dopasowany do psa','Dobieramy grupy m.in. pod kątem wieku, poziomu energii i wielkości psów. W planie dnia są wspólne spacery, zabawa, posiłek i odpoczynek. Więcej szczegółów znajdziesz w planie dnia na stronie głównej.'],
        ['Cały tydzień, kilka dni lub pojedynczy dzień','Oferujemy abonamenty na pięć, trzy lub dwa dni w tygodniu oraz pojedyncze dni opieki. Przedszkole jest czynne od poniedziałku do czwartku 07:00–18:00 oraz w piątek 07:00–17:00. W święta jest nieczynna. Sprawdź cennik poszczególnych opcji.'],
        ['Spokojny początek','Każdy nowy abonament zaczyna się od tygodnia adaptacji. Pies w spokojnym tempie poznaje małą grupę od 2 do 4 psów i tych samych opiekunów. Adaptacja kosztuje 800 SEK za psa.'],
        ['Zanim pies zacznie','Pies musi mieć co najmniej cztery miesiące, szczepienia i ubezpieczenie. Mamy ograniczoną liczbę miejsc dla psów powyżej 55 cm w kłębie. Przed zgłoszeniem przeczytaj odpowiedzi na częste pytania i skontaktuj się z nami w sprawie potrzeb psa.'],
      ],
      guide:{ heading:'Która opcja opieki jest dla Ciebie?', steps:[
        ['Cały tydzień lub kilka dni','Zastanów się, w które dni tygodnia potrzebujesz opieki. Możesz zapytać o miejsce na pięć dni w tygodniu lub abonament na dwa albo trzy dni.'],
        ['Pojedynczy dzień','Jeśli potrzebujesz opieki jednorazowo, podaj datę i zapytaj o miejsce na ten dzień.'],
        ['Zgłoszenie i adaptacja','Podaj preferowane dni i datę rozpoczęcia, wiek i wielkość psa oraz opisz, jak dogaduje się z innymi psami. Przy nowym abonamencie planujemy tydzień adaptacji przed rozpoczęciem stałej opieki.'],
      ],links:['Porównaj ceny za cały tydzień, kilka dni i pojedynczy dzień','Zobacz, jak wygląda dzień w przedszkolu','Przeczytaj o szczepieniach i pierwszej wizycie','Potrzebujesz opieki z noclegiem? Sprawdź hotel dla psów'] },
    },
    '/hundpensionat': {
      label:'Hotel dla psów', title:'Hotel dla psów w Staffanstorp: ceny i rezerwacje | Clever Dog', description:'Poznaj ceny i godziny przyjęć w hotelu Clever Dog w Staffanstorp. Zapytaj o miejsce w wybranym terminie.',
      heading:'Hotel dla psów w Staffanstorp', intro:'Potrzebujesz opieki dla psa na czas wyjazdu? Clever Dog prowadzi hotel dla psów w Staffanstorp, w pobliżu Malmö i Lund. Podaj preferowane terminy i opisz potrzeby psa, abyśmy mogli omówić pobyt.',
      sections:[
        ['Cena pobytu z noclegiem','Pobyt kosztuje 400 SEK za dobę lub 450 SEK z wyżywieniem. W okresach świątecznych obowiązuje stawka 800 SEK. Sprawdź cennik i zapytaj o cenę w wybranym terminie.'],
        ['Godziny przyjęć i organizacja pobytu','Przyjmujemy psy od 10:00 do 12:00 oraz od 15:00 do 17:00. Przyjęcie w innych godzinach kosztuje dodatkowo 200 SEK za każdą rozpoczętą godzinę. Ustal z nami godziny przyjazdu i odbioru przed pobytem.'],
        ['Opowiedz nam o swoim psie','Podaj termin, wiek i wielkość psa oraz opisz, jak dogaduje się z innymi psami. Wspomnij o alergiach, karmie i szczególnych potrzebach. Przed rezerwacją omawiamy warunki i dostępność.'],
        ['Kontakt i adres','Zapytaj o wolne terminy. Po potwierdzeniu pobytu ustal adres, pod który należy przywieźć psa i z którego trzeba go odebrać. Zadzwoń pod 073-712 96 50 lub napisz na info@cleverdog.se. Zapytanie nie jest potwierdzeniem rezerwacji.'],
      ],
      guide:{ heading:'Co podać w zapytaniu o pobyt?', steps:[
        ['Daty i przybliżone godziny','Podaj pierwszy i ostatni dzień pobytu oraz przybliżone godziny przyjazdu i odbioru. Daj znać, jeśli terminy są elastyczne.'],
        ['Karma i codzienne zwyczaje','Napisz, jaką karmę je pies, czy ma alergie i jakie jego zwyczaje powinniśmy znać.'],
        ['Potrzeby psa','Opisz, jak pies zwykle dogaduje się z innymi psami i co jeszcze warto uwzględnić przed pobytem.'],
        ['Poczekaj na potwierdzenie','Odpowiemy w sprawie dostępności i warunków w wybranym terminie. Przed wyjazdem potwierdź całkowitą cenę i miejsce przyjęcia psa.'],
      ],links:['Sprawdź stawkę za dobę i ceny świąteczne','Przeczytaj o szczepieniach i kontakcie przed wizytą','Potrzebujesz opieki bez noclegu? Sprawdź przedszkole dla psów'] },
    },
    '/priser': {
      label:'Cennik', title:'Cennik przedszkola i hotelu dla psów w Staffanstorp | Clever Dog', description:'Sprawdź ceny opieki dziennej, abonamentów, adaptacji i hotelu dla psów Clever Dog w Staffanstorp.',
      heading:'Cennik przedszkola i hotelu dla psów', intro:'Zobacz obecne ceny w Staffanstorp. Wybierz opiekę na cały tydzień, kilka dni, pojedynczy dzień lub pobyt w hotelu. Zapytaj nas o wolne miejsca i opcję odpowiednią dla Twojego psa.',
      sections:[['Co warto wiedzieć przed wyborem','Nowe abonamenty wymagają tygodnia adaptacji, który kosztuje 800 SEK za psa. Przedszkole jest nieczynne w dni ustawowo wolne. Hotel stosuje ceny świąteczne oraz dopłaty za przyjęcia poza podanymi godzinami.']],
    },
    '/vanliga-fragor': {
      label:'Częste pytania', title:'Przedszkole i hotel dla psów: częste pytania | Clever Dog', description:'Informacje o adaptacji, godzinach otwarcia, szczepieniach, wieku psa i rezerwacjach Clever Dog w Staffanstorp.',
      heading:'Częste pytania o Clever Dog', intro:'Zebraliśmy praktyczne informacje przed pobytem psa w przedszkolu lub hotelu. Jeśli masz pytania o nasze zasady, skontaktuj się z nami.',
      sections:[
        ['Gdzie jest Clever Dog?','Nasz obecny adres to Malmövägen 7, 245 31 Staffanstorp. Planujemy przenieść przedszkole do większego lokalu przy Johan Anders väg w Staffanstorp, w pobliżu Stora Bernstorp. Śledź informacje na stronie głównej i zawsze potwierdź adres przed wizytą.'],
        ['W jakich godzinach jest czynne przedszkole?','Od poniedziałku do czwartku 07:00–18:00, w piątek 07:00–17:00. W dni ustawowo wolne przedszkole jest nieczynne. Hotel przyjmuje psy 10:00–12:00 i 15:00–17:00. Przyjęcie w innych godzinach wiąże się z dopłatą.'],
        ['Jak wygląda adaptacja?','Dla nowych psów zapisanych w ramach abonamentu przewidziany jest tydzień adaptacji. Pies zaczyna w małej grupie od 2 do 4 psów i poznaje tych samych opiekunów. Koszt to 800 SEK za psa.'],
        ['W jakim wieku przyjmujecie psy?','Pies musi mieć co najmniej cztery miesiące, szczepienia i ubezpieczenie. Mamy ograniczoną liczbę miejsc dla psów powyżej 55 cm w kłębie. Skontaktuj się z nami, aby omówić potrzeby psa.'],
        ['Jakie szczepienia są wymagane?','Sprawdzamy szczepienia przy zapisie i prowadzimy ewidencję. Wymagamy corocznych szczepień, w tym przeciw kaszlowi kenelowemu. Po kolejnym szczepieniu poinformuj personel. Szczegóły ustal z nami.'],
        ['Co zrobić, jeśli pies jest chory?','Nie przyjmujemy chorych psów. Jeśli pies kaszle, odchrząkuje, wymiotuje lub ma biegunkę, skontaktuj się z nami przed przyjazdem. W sprawach zdrowotnych zwróć się do weterynarza.'],
        ['Czy przyjmujecie suczki w trakcie cieczki?','Tak, jeśli pozwalają na to warunki i mamy wolne miejsce. Jeśli oddzielne boksy są zajęte, suczka musi zostać w domu. Skontaktuj się z nami z wyprzedzeniem. Preferujemy wykastrowane samce.'],
        ['Jak zapytać o miejsce?','Skorzystaj z formularza, zadzwoń pod 073-712 96 50 lub napisz na info@cleverdog.se. Opisz psa i podaj wybrany rodzaj opieki lub termin. Odpowiemy w sprawie warunków i dostępności. Zapytanie nie potwierdza rezerwacji.'],
      ],
    },
  },
};

export function localizedServicePage(page: ServicePageData, lng: ReturnType<typeof serviceLocale>) {
  const guide = serviceGuides[page.path];
  const localized = lng === 'sv' ? undefined : copy[lng][page.path];
  const translatedGuide = localized?.guide;
  if (!localized) return { ...page, guide };
  const { label, title, description, heading, intro, sections } = localized;
  return { ...page, label, title, description, heading, intro,
    sections: sections.map(([heading, text]) => ({ heading, text })),
    guide: guide && translatedGuide ? {
      heading: translatedGuide.heading,
      steps: translatedGuide.steps.map(([label, detail]) => ({ label, detail })),
      links: guide.links.map((link, index) => ({ ...link, label: translatedGuide.links[index] ?? link.label })),
    } : undefined,
  };
}
