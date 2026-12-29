// דפי הנחיתה בשפות אחרות: /ru/ /fr/ /ar/ /en/. הנתונים חיים (דירוג הרשתות ומחירי הסלים), הטקסט קבוע.
// שמות רשתות וסלים מתורגמים לפי המילון של האפליקציה (tools/i18n.txt).
import { createTr } from "../public/i18n.js";
import { dictOf } from "../tools/i18n.mjs";

export const LANG_PAGES = {
  ru: {
    locale: "ru_RU", name: "Русский", app: "Открыть приложение", home: "Главная",
    title: "Сравнение цен в супермаркетах Израиля · Zol BaSal",
    desc: "Где продукты дешевле всего: цены всех крупных сетей Израиля, акции рядом с вами и сравнение всей корзины. Бесплатно, на русском языке.",
    h1: "Где в Израиле продукты дешевле?",
    intro: "Zol BaSal сравнивает цены и акции в супермаркетах и аптечных сетях Израиля. Соберите корзину и узнайте, в каком магазине рядом с вами вы заплатите меньше. Искать товары можно по-русски: «молоко», «гречка», «сметана».",
    rank: "Какая сеть самая дешёвая", rankNote: "Насколько цены сети ниже или выше обычной цены по стране на самых распространённых товарах.",
    chain: "Сеть", vs: "По сравнению с обычной ценой", low: "дешевле", high: "дороже", same: "как в среднем",
    basket: "Сколько стоит базовая корзина", basketNote: (n) => `Одни и те же товары (${n} шт.) во всех сетях, где они продаются.`, price: "Цена",
    ready: "Готовые корзины", from: "от",
    how: "Как это работает", steps: ["Выберите город или включите геолокацию.", "Найдите товары и добавьте их в корзину.", "Сравните стоимость всей корзины в магазинах рядом и поезжайте туда, где дешевле."],
    faqH: "Частые вопросы",
    faq: [
      ["Это бесплатно?", "Да. Регистрация не нужна, корзина хранится на вашем телефоне."],
      ["Откуда берутся цены?", "Из файлов, которые сети обязаны публиковать по израильскому закону о прозрачности цен."],
      ["Как часто обновляются цены?", "Мы проверяем новые файлы несколько раз в день. Некоторые сети публикуют их реже, поэтому цена на кассе может отличаться."],
      ["Почему названия товаров на иврите?", "Сети публикуют названия только на иврите, и так же они написаны на полке. Искать при этом можно по-русски."],
    ],
    upd: (w) => `Обновлено: ${w}. Цена в конкретном магазине может отличаться.`,
  },
  fr: {
    locale: "fr_FR", name: "Français", app: "Ouvrir l'application", home: "Accueil",
    title: "Comparateur de prix des supermarchés en Israël · Zol BaSal",
    desc: "Où faire ses courses moins cher en Israël : les prix des grandes enseignes, les promos près de chez vous et la comparaison du panier entier. Gratuit, en français.",
    h1: "Où faire ses courses moins cher en Israël ?",
    intro: "Zol BaSal compare les prix et les promos des supermarchés et des parapharmacies en Israël. Remplissez un panier et voyez quel magasin près de chez vous est le moins cher. Vous pouvez chercher en français : « lait », « œufs », « farine ».",
    rank: "Quelle enseigne est la moins chère", rankNote: "Écart entre les prix de l'enseigne et le prix habituel dans le pays, sur les produits les plus courants.",
    chain: "Enseigne", vs: "Par rapport au prix habituel", low: "moins cher", high: "plus cher", same: "dans la moyenne",
    basket: "Combien coûte le panier de base", basketNote: (n) => `Les mêmes ${n} produits dans toutes les enseignes qui les vendent.`, price: "Prix",
    ready: "Paniers tout prêts", from: "dès",
    how: "Comment ça marche", steps: ["Choisissez votre ville ou activez la localisation.", "Cherchez vos produits et ajoutez-les au panier.", "Comparez le prix du panier entier dans les magasins proches et allez au moins cher."],
    faqH: "Questions fréquentes",
    faq: [
      ["Est-ce gratuit ?", "Oui. Aucune inscription, et le panier reste sur votre téléphone."],
      ["D'où viennent les prix ?", "Des fichiers que les enseignes doivent publier selon la loi israélienne sur la transparence des prix."],
      ["À quelle fréquence les prix sont-ils mis à jour ?", "Nous vérifions les nouveaux fichiers plusieurs fois par jour. Certaines enseignes publient moins souvent, le prix en caisse peut donc différer."],
      ["Pourquoi les noms des produits sont-ils en hébreu ?", "Les enseignes ne les publient qu'en hébreu, comme sur l'étiquette en rayon. La recherche fonctionne en français."],
    ],
    upd: (w) => `Mis à jour : ${w}. Le prix dans un magasin donné peut être différent.`,
  },
  ar: {
    locale: "ar_IL", name: "العربية", app: "افتحوا التطبيق", home: "الرئيسية",
    title: "مقارنة أسعار السوبرماركت في إسرائيل · Zol BaSal",
    desc: "أين التسوّق أرخص: أسعار الشبكات الكبرى، والعروض القريبة منكم، ومقارنة السلة كاملة. مجانًا وباللغة العربية.",
    h1: "أين المشتريات أرخص؟",
    intro: "يقارن Zol BaSal الأسعار والعروض في شبكات السوبرماركت والصيدليات. كوّنوا سلة واعرفوا أي متجر قريب منكم هو الأرخص. يمكن البحث بالعربية: \"حليب\"، \"أرز\"، \"طحينة\".",
    rank: "أي شبكة هي الأرخص", rankNote: "الفرق بين أسعار الشبكة والسعر الشائع في البلاد، على المنتجات الأكثر انتشارًا.",
    chain: "الشبكة", vs: "مقارنة بالسعر الشائع", low: "أرخص", high: "أغلى", same: "قريب من المعدّل",
    basket: "كم تكلّف السلة الأساسية", basketNote: (n) => `المنتجات نفسها (${n}) في كل الشبكات التي تبيعها.`, price: "السعر",
    ready: "سلال جاهزة", from: "من",
    how: "كيف يعمل", steps: ["اختاروا مدينة أو فعّلوا الموقع.", "ابحثوا عن المنتجات وأضيفوها إلى السلة.", "قارنوا سعر السلة كاملة في المتاجر القريبة واذهبوا إلى الأرخص."],
    faqH: "أسئلة شائعة",
    faq: [
      ["هل الخدمة مجانية؟", "نعم. لا حاجة إلى التسجيل، والسلة محفوظة على هاتفكم."],
      ["من أين تأتي الأسعار؟", "من الملفات التي تلتزم الشبكات بنشرها حسب قانون شفافية الأسعار."],
      ["متى تُحدَّث الأسعار؟", "نفحص الملفات الجديدة عدة مرات في اليوم. بعض الشبكات تنشر بوتيرة أقل، لذلك قد يختلف السعر عند الصندوق."],
      ["لماذا أسماء المنتجات بالعبرية؟", "تنشر الشبكات الأسماء بالعبرية فقط، كما تظهر على الرف. أما البحث فيعمل بالعربية."],
    ],
    upd: (w) => `آخر تحديث: ${w}. قد يختلف السعر في فرع معيّن.`,
  },
  en: {
    locale: "en_US", name: "English", app: "Open the app", home: "Home",
    title: "Compare supermarket prices in Israel · Zol BaSal",
    desc: "Find the cheapest supermarket in Israel: prices from the major chains, deals near you and a full basket comparison. Free and in English.",
    h1: "Where are groceries cheapest in Israel?",
    intro: "Zol BaSal compares prices and deals across supermarkets and pharmacy chains in Israel. Build a basket and see which store near you charges the least. You can search in English: \"milk\", \"eggs\", \"tahini\".",
    rank: "Which chain is the cheapest", rankNote: "How far each chain's prices are from the usual price in Israel, on the most widely sold products.",
    chain: "Chain", vs: "Against the usual price", low: "cheaper", high: "more expensive", same: "about average",
    basket: "What a basic basket costs", basketNote: (n) => `The same ${n} products at every chain that sells them all.`, price: "Price",
    ready: "Ready baskets", from: "from",
    how: "How it works", steps: ["Choose your city or turn on location.", "Search for products and add them to the basket.", "Compare the whole basket at nearby stores and go to the cheapest."],
    faqH: "Common questions",
    faq: [
      ["Is it free?", "Yes. There is no sign-up, and your basket stays on your phone."],
      ["Where do the prices come from?", "From the files that chains must publish under Israel's price transparency law."],
      ["How often are prices updated?", "We check for new files several times a day. Some chains publish less often, so the price at the till may differ."],
      ["Why are product names in Hebrew?", "Chains publish the names only in Hebrew, which is also what you will see on the shelf. Search works in English."],
    ],
    upd: (w) => `Updated: ${w}. The price at a specific store may differ.`,
  },
};

export function writeLangPages({ page, esc, chains, baskets, basic, updated }) {
  for (const [l, T] of Object.entries(LANG_PAGES)) {
    const tr = createTr(dictOf(l), l), t = (s) => tr(s) ?? s;
    const app = `../index.html?lang=${l}`;
    const pct = (r) => { const p = Math.abs(r - 1) * 100; return p < 0.5 ? T.same : `${p.toFixed(1)}% ${r < 1 ? T.low : T.high}`; };
    const nis = (n) => `<bdi>₪${n.toFixed(2)}</bdi>`;
    const when = updated ? new Date(updated).toLocaleString(T.locale.replace("_", "-"), { timeZone: "Asia/Jerusalem", dateStyle: "medium", timeStyle: "short" }) : "";
    page(`${l}/index.html`, {
      depth: 1, root: true, lang: l, title: T.title, desc: T.desc, upd: when ? T.upd(when) : "",
      ld: { "@context": "https://schema.org", "@type": "FAQPage", inLanguage: l, mainEntity: T.faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) },
      body: `<h1>${esc(T.h1)}</h1>
<p>${esc(T.intro)}</p>
<p><a class="cta" href="${app}">${esc(T.app)}</a></p>
<h2>${esc(T.rank)}</h2>
<p class="muted">${esc(T.rankNote)}</p>
<div class="tbl"><table><thead><tr><th>#</th><th>${esc(T.chain)}</th><th>${esc(T.vs)}</th></tr></thead><tbody>${chains.map(([c, r], i) => `<tr><td>${i + 1}</td><td>${esc(t(c))}</td><td>${esc(pct(r))}</td></tr>`).join("")}</tbody></table></div>
${basic?.totals.length ? `<h2>${esc(T.basket)}</h2>
<p class="muted">${esc(T.basketNote(basic.n))}</p>
<div class="tbl"><table><thead><tr><th>${esc(T.chain)}</th><th>${esc(T.price)}</th></tr></thead><tbody>${basic.totals.map(([c, sum]) => `<tr><td>${esc(t(c))}</td><td>${nis(sum)}</td></tr>`).join("")}</tbody></table></div>` : ""}
<h2>${esc(T.ready)}</h2>
<ul class="tiles">${baskets.map((b) => `<li><a href="${app}#/basket?l=${b.l.map((bc) => `${encodeURIComponent(bc)}*1`).join(",")}">${b.icon} ${esc(t(b.title))}${b.from ? ` <span>${esc(T.from)} ${nis(b.from)}</span>` : ""}</a></li>`).join("")}</ul>
<h2>${esc(T.how)}</h2>
<ol>${T.steps.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>
<h2>${esc(T.faqH)}</h2>
${T.faq.map(([q, a]) => `<details class="faq"><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join("\n")}`,
    });
  }
}
