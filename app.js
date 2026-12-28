import { api, DEMO, same } from './data.js';
import { VAPID_PUBLIC_KEY } from './config.js';
import { parsePrice } from './price.js';
import { parseShared, isGenericTitle, nameFromUrl, parseGiftList } from './link.js';
import { nextBirthday, ageOn, parseBirth, maskBirth } from './birthday.js';

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const euro = (n) => (n == null ? '' : Number(n).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' }));
const date = (d) => new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const hue = (s) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
const appUrl = location.origin + location.pathname;
const VERSION = 'v0.37';
let sort = localStorage.getItem('giftmas-sort') || 'added';
const ico = (name) => `<img class="ico" src="assets/i-${name}.webp" alt="">`;
const empty = (img, text) => `<div class="empty"><img src="assets/empty-${img}.webp" alt="">${text}</div>`;
let D; // toutes les données visibles
let filter = localStorage.getItem('giftmas-filter') || '';
let bdaysHidden = localStorage.getItem('giftmas-bdays-hidden') === '1';

// ───────── Démarrage ─────────
const invite = new URLSearchParams(location.search).get('code');
navigator.serviceWorker?.register('sw.js');
document.documentElement.classList.toggle('standalone', navigator.standalone === true || matchMedia('(display-mode: standalone)').matches);
if (await api.session()) {
  if (invite) await api.joinFamily(invite).catch((e) => toast(e.message));
  start();
} else login(invite);

async function start() {
  history.replaceState(null, '', location.pathname + location.hash);
  $('#app').innerHTML = `
    <header class="top">
      <a href="#/" class="brand"><img src="assets/hero-gift.webp" alt="">Giftmas <small class="version">${VERSION}</small></a>
      <nav>
        <a href="#/" aria-label="Accueil">${ico('home')}</a>
        <a href="#/boutiques" aria-label="Boutiques en ligne">${ico('journal')}</a>
        <a href="#/notifs" aria-label="Notifications">${ico('bell')}<b class="badge" hidden></b></a>
        <a href="#/aide" aria-label="Tutoriel">${ico('help')}</a>
        <a href="#/familles" aria-label="Familles et réglages">${ico('family')}</a>
      </nav>
    </header>
    ${DEMO ? '<p class="demo">Mode démo</p>' : ''}
    <main id="view"></main>`;
  let t;
  api.subscribe(() => { clearTimeout(t); t = setTimeout(refresh, 250); });
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && refresh());
  addEventListener('hashchange', render);
  // première visite sur cet appareil : on ouvre le tutoriel
  try { if (!localStorage.getItem('giftmas-tuto')) { localStorage.setItem('giftmas-tuto', '1'); location.hash = '#/aide'; } } catch {}
  await refresh();
}

async function refresh() {
  D = await api.load();
  if (filter && !D.families.some((f) => f.id === filter)) filter = '';
  render();
}

// ───────── Connexion ─────────
function login(code = '', create = false) {
  $('#app').innerHTML = `
    <main class="login">
      <img class="logo" src="assets/hero-gift.webp" alt="">
      <h1>Giftmas <small class="version">${VERSION}</small></h1>
      <p>Les listes de cadeaux de la famille</p>
      <form id="login">
        <label>Ton prénom ou pseudo<input name="pseudo" required maxlength="40" autocomplete="nickname" value="${esc(localStorage.getItem('giftmas-pseudo'))}"></label>
        ${create
          ? '<label>Nom de la famille<input name="family" required maxlength="60" placeholder="Famille Martin"></label>'
          : `<label>Code famille<input name="code" required maxlength="6" autocapitalize="characters" autocomplete="off" value="${esc(code)}"></label>`}
        <button class="btn">${create ? 'Créer la famille' : 'Entrer'}</button>
      </form>
      <button class="link" type="button" id="switch">${create ? 'J’ai déjà un code famille' : 'Pas encore de famille ? En créer une'}</button>
      ${DEMO && !create ? '<p class="demo">Démo : code NOEL24 ou SAPIN1</p>' : ''}
    </main>`;
  $('#switch').onclick = () => login(code, !create);
  $('#login').onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target), btn = $('button', e.target);
    btn.disabled = true;
    try {
      const pseudo = f.get('pseudo').trim();
      await api.login(pseudo);
      localStorage.setItem('giftmas-pseudo', pseudo);
      if (create) {
        await api.createFamily(f.get('family').trim());
        location.hash = '#/familles';
      } else await api.joinFamily(f.get('code'));
      start();
    } catch (err) { toast(err.message); btn.disabled = false; }
  };
}

// ───────── Vues ─────────
function render() {
  const [, page, id] = location.hash.split('/');
  const unread = D.notifications.filter((n) => !n.read).length;
  // un rafraîchissement en temps réel ne doit pas effacer ce qu'on est en train de taper (codes, noms de famille…)
  const typed = [...$('#view').querySelectorAll('[data-form] input[name]')].filter((i) => i.value).map((i) => [i.closest('[data-form]').dataset.form, i.name, i.value]);
  $('#view').innerHTML = page === 'p' ? person(id) : page === 'boutiques' ? shops() : page === 'aide' ? tutorial() : page === 'notifs' ? notifs() : page === 'familles' ? families() : home();
  typed.forEach(([form, name, value]) => { const el = $(`[data-form="${form}"] input[name="${name}"]`, $('#view')); if (el) el.value = value; });
  document.querySelectorAll('.top nav a').forEach((a) => a.toggleAttribute('aria-current', a.hash === `#/${page ?? ''}`));
  const badge = $('.badge');
  badge.hidden = !unread;
  badge.textContent = unread;
  navigator.setAppBadge?.(unread).catch(() => {});
  if (page === 'notifs' && unread) api.markRead().then(refresh);
}

const inFilter = (profileId) => !filter || D.links.some((l) => l.profile_id === profileId && l.family_id === filter);
const avatar = (p) => p.photo
  ? `<img class="avatar" src="${esc(p.photo)}" alt="">`
  : `<span class="avatar" style="--c:hsl(${hue(p.name)} 60% 50%)" aria-hidden="true">${esc(p.name.slice(0, 1).toUpperCase())}</span>`;
const famNames = (pid) => D.families.filter((f) => D.links.some((l) => l.profile_id === pid && l.family_id === f.id)).map((f) => esc(f.name)).join(' · ');
const age = (p) => (p.birth_date ? `${ageOn(p.birth_date)} ans` : p.birth_year ? `${new Date().getFullYear() - p.birth_year} ans` : '');
const dayMonth = (d) => d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
const when = (n) => (n.days === 0 ? 'Aujourd’hui 🎉' : n.days === 1 ? 'Demain' : `dans ${n.days} j`);
// Anniversaires connus des personnes affichées, du plus proche au plus lointain
const birthdays = () => D.profiles.filter((p) => p.birth_date && inFilter(p.id)).map((p) => ({ p, n: nextBirthday(p.birth_date) })).sort((a, b) => a.n.days - b.n.days);
const bdayRow = ({ p, n }) => `<a class="bday${n.days === 0 ? ' today' : ''}" href="#/p/${p.id}">${avatar(p)}<div><b>${esc(p.name)}</b><small>${dayMonth(n.date)} · ${n.age} ans</small></div><em>${when(n)}</em></a>`;
const giftIco = (name) => `<img class="gift-ico" src="assets/${name}.webp" alt="">`; // i-idea : idées, hero-gift : réservés
const thumb = (g) => (g.image ? `<img src="${esc(g.image)}" alt="" loading="lazy">` : '<img src="assets/gift-placeholder.webp" alt="">');

const chips = () => D.families.length < 2 ? '' : `<div class="chips" role="group" aria-label="Filtrer par famille">
  ${[{ id: '', name: 'Tout le monde' }, ...D.families].map((f) =>
    `<button type="button" class="chip" data-act="filter" data-id="${f.id}" aria-pressed="${filter === f.id}">${esc(f.name)}</button>`).join('')}</div>`;

function home() {
  const people = D.profiles.filter((p) => inFilter(p.id)).map((p) => {
    const gifts = D.gifts.filter((g) => g.profile_id === p.id && !g.received_at);
    const taken = gifts.filter((g) => D.reservations.some((r) => r.gift_id === g.id)).length;
    const counts = same(p.owner, D.pseudo)
      ? `<span class="counts" aria-label="${gifts.length} idées">${gifts.length} ${giftIco('i-idea')}</span>`
      : `<span class="counts" aria-label="${gifts.length - taken} disponibles, ${taken} réservés">${gifts.length - taken} ${giftIco('i-idea')} <i>|</i> ${taken} ${giftIco('hero-gift')}</span>`;
    return `<a class="person" href="#/p/${p.id}">${avatar(p)}<b>${esc(p.name)}</b>${counts}</a>`;
  });
  const all = birthdays(), soon = all.filter((b) => b.n.days <= 14); // seulement les 2 prochaines semaines
  const bdays = soon.length ? `<section class="bdays">
    <h2><button type="button" data-act="toggle-bdays" aria-expanded="${!bdaysHidden}">🎂 Anniversaires${bdaysHidden ? ` <small>(${soon.length})</small>` : ''} <span class="caret">${bdaysHidden ? '▸' : '▾'}</span></button></h2>
    ${bdaysHidden ? '' : `${soon.map(bdayRow).join('')}${all.length > soon.length ? '<button type="button" class="link" data-act="bdays">Tous les anniversaires</button>' : ''}`}</section>` : '';
  return `${chips()}${bdays}<section class="people">${people.join('')}
    <button type="button" class="person add" data-act="new-profile"><span class="avatar" aria-hidden="true">${ico('plus')}</span><b>Ajouter</b><small>une personne</small></button>
  </section>`;
}

function person(id) {
  const p = D.profiles.find((p) => p.id === id);
  if (!p) return '<p class="empty">Profil introuvable. <a href="#/">Retour</a></p>';
  const mine = same(p.owner, D.pseudo);
  const manage = canManage(p), admin = isAdmin(p);
  const taken = (g) => D.reservations.some((r) => r.gift_id === g.id);
  const received = D.gifts.filter((g) => g.profile_id === id && g.received_at).length;
  const tiles = sortGifts(D.gifts.filter((g) => g.profile_id === id && !g.received_at), taken).map((g) => {
    const r = D.reservations.find((r) => r.gift_id === g.id);
    const byMe = r && same(r.reserved_by, D.pseudo);
    const inner = thumb(g); // le nom est dans l'infobulle
    return `<article class="gift${r ? ' taken' : ''}" data-id="${g.id}" data-name="${esc(g.name)}">
      <button type="button" class="gift-link" data-act="gift-info" data-id="${g.id}" aria-label="Détails de ${esc(g.name)}">${inner}</button>
      <div class="gift-foot">${g.price == null && r ? '<span class="price-hidden" aria-label="Prix masqué"></span>' : `<span class="price">${euro(g.price)}</span>`}
        ${mine ? `<button type="button" class="recv" data-act="received" data-id="${g.id}" aria-label="Je l’ai reçu">${ico('got')}</button>`
        : `<label class="check"><input type="checkbox" data-reserve="${g.id}" ${r ? 'checked' : ''} ${r && !byMe && !admin ? 'disabled' : ''}
          aria-label="${r ? `Réservé par ${esc(r.reserved_by)}` : `Je réserve ${esc(g.name)}`}"></label>`}</div>
      ${r ? `<span class="by">${byMe ? 'Moi' : esc(r.reserved_by)}</span>` : ''}
      ${same(g.added_by, D.pseudo) || manage ? `<button type="button" class="del" data-act="del-gift" data-id="${g.id}" aria-label="Supprimer ${esc(g.name)}">${ico('close')}</button>` : ''}
    </article>`;
  });
  return `<div class="phead">
      <a class="icon-btn" href="#/" aria-label="Retour">${ico('back')}</a>${avatar(p)}
      <h1>${esc(p.name)}<small>${mine ? '<span title="Les réservations te sont cachées">Ta liste 🤫</span>' : [age(p), famNames(p.id)].filter(Boolean).join(' · ')}</small></h1>
      <button type="button" class="icon-btn" data-act="new-gift" data-id="${p.id}" aria-label="Ajouter un cadeau">${ico('plus')}</button>
      <button type="button" class="icon-btn hist-btn" data-act="history" data-id="${p.id}" aria-label="Cadeaux reçus (${received})">${ico('received')}${received ? `<b class="badge">${received}</b>` : ''}</button>
      <label class="icon-btn sort-btn">${ico('sort')}<select data-sort aria-label="Trier les cadeaux">${SORTS.map(([k, label]) => `<option value="${k}" ${sort === k ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
      <button type="button" class="icon-btn" data-act="profile-menu" data-id="${p.id}" aria-label="Options du profil">${ico('more')}</button>
    </div>
    ${p.note ? `<div class="wish"><p onclick="this.classList.toggle('open')">${esc(p.note)}</p></div>` : ''}
    ${tiles.length ? `<section class="gifts">${tiles.join('')}</section>` : empty('gifts', 'Aucune idée pour l’instant.<br>Ajoute le premier cadeau avec le ＋ !')}`;
}

const SORTS = [['added', 'Ordre d’ajout'], ['price-asc', 'Prix croissant'], ['price-desc', 'Prix décroissant'], ['name', 'Nom'], ['shop', 'Enseigne'], ['free', 'Disponibles d’abord'], ['taken', 'Réservés d’abord']];
const shopOf = (g) => { try { return new URL(g.url).hostname.replace(/^www\./, ''); } catch { return '~'; } }; // sans lien : en dernier
function sortGifts(list, taken) {
  const by = {
    'price-asc': (a, b) => (a.price ?? Infinity) - (b.price ?? Infinity),
    'price-desc': (a, b) => (b.price ?? -1) - (a.price ?? -1),
    name: (a, b) => a.name.localeCompare(b.name, 'fr'),
    shop: (a, b) => shopOf(a).localeCompare(shopOf(b)),
    free: (a, b) => taken(a) - taken(b),
    taken: (a, b) => taken(b) - taken(a),
  }[sort];
  return by ? [...list].sort(by) : list;
}

// ───────── Tutoriel : une étape par page, qu'on fait défiler de gauche à droite ─────────
const img = (src) => `<img class="tuto-img" src="assets/${src}.webp" alt="">`;
const TUTO = [ // [illustration, titre, [[icône, texte], …]] : 3 ou 4 lignes courtes par étape
  ['hero-gift', 'Bienvenue sur Giftmas', [
    ['i-family', 'Les <b>listes de cadeaux</b> de toute la famille, au même endroit.'],
    ['i-idea', 'Chacun ajoute <b>ses idées</b>, ou celles de ses enfants.'],
    ['hero-gift', 'On voit ce qui est <b>déjà réservé</b> : fini les doublons !']]],
  ['i-family', 'Les familles', [
    ['i-invite', 'Une famille, c’est un groupe avec un <b>code de 6 lettres</b>.'],
    ['i-family', 'Tu ne vois que les membres <b>de tes familles</b>.'],
    ['i-home', 'Tu peux être dans <b>plusieurs</b> : la tienne, ta belle-famille…']]],
  ['i-invite', 'Inviter et rejoindre', [
    ['i-family', 'Tout se passe dans le menu <b>Familles</b>.'],
    ['i-invite', '<b>Inviter</b> : envoie le lien par WhatsApp ou Messages, le code est dedans.'],
    ['i-plus', '<b>Rejoindre</b> : entre le code d’une autre famille.']]],
  ['i-plus', 'Ajouter un membre', [
    ['i-plus', 'Sur l’accueil, touche <b>＋ Ajouter</b>.'],
    ['i-help', 'Pour toi : coche <b>« C’est moi »</b>. Tu ne verras pas ce qu’on t’offre.'],
    ['i-family', 'Pour un enfant : crée son profil, <b>c’est toi qui le gères</b>.']]],
  ['i-idea', 'Ajouter un cadeau', [
    ['i-plus', 'Sur la fiche d’un membre, touche <b>＋</b>.'],
    ['i-link', '<b>Colle le lien</b> du produit : nom, image et prix se remplissent.'],
    ['i-camera', 'Pas d’image ? <b>Colle</b> une image copiée, ou prends une <b>photo</b>.']]],
  ['i-check', 'Réserver un cadeau', [
    ['i-check', '<b>Coche</b> un cadeau : il est réservé à ton nom, pour tout le monde.'],
    ['hero-gift', 'Sauf pour la personne concernée : <b>surprise !</b>'],
    ['i-help', 'Son <b>prix</b> est alors caché aux autres.']]],
  ['i-bell', 'Les petites astuces', [
    ['i-link', '<b>Touche</b> un cadeau : détails et lien d’achat.'],
    ['i-more', '<b>Appui long</b> sur un cadeau : le modifier.'],
    ['i-idea', '<b>Idées</b> encore libres, et <b>cadeaux</b> déjà réservés sous chaque membre.'],
    ['i-bell', 'La <b>cloche</b> te prévient quand on réserve pour un profil que tu as créé.']]],
  ['received-hero', 'Cadeaux reçus et MJ', [
    ['i-got', 'Reçu un cadeau ? Touche la <b>coche</b> en bas à droite : il part dans l’historique.'],
    ['i-received', 'Le bouton <b>cadeau</b> de la fiche ouvre l’historique, par occasion ou par personne.'],
    ['i-mj', 'Le <b>MJ</b>, créateur de la famille, peut tout modifier, cocher et supprimer.']]],
  ['i-home', 'Comme une vraie app', [
    ['i-share', 'Dans Safari : <b>Partager</b>, puis <b>Sur l’écran d’accueil</b>.'],
    ['i-home', 'Giftmas s’ouvre alors <b>comme une app</b>.'],
    ['i-family', 'De temps en temps : Familles › <b>Exporter</b>, pour garder une sauvegarde.']]],
];
function tutorial() {
  return `<div class="tuto" aria-roledescription="carrousel">
      ${TUTO.map(([pic, title, points], i) => `<section class="tuto-step" aria-label="Étape ${i + 1} sur ${TUTO.length}">
        ${img(pic)}<h2>${title}</h2>
        <ul class="tuto-points">${points.map(([icon, text]) => `<li><img src="assets/${icon}.webp" alt=""><span>${text}</span></li>`).join('')}</ul></section>`).join('')}
    </div>
    <div class="tuto-nav">
      <button type="button" class="icon-btn" data-act="tuto" data-dir="-1" aria-label="Étape précédente">${ico('back')}</button>
      <div class="tuto-dots">${TUTO.map((_, i) => `<span class="${i ? '' : 'on'}"></span>`).join('')}</div>
      <button type="button" class="btn small tuto-next" data-act="tuto" data-dir="1">Suivant</button>
    </div>`;
}
// points et bouton suivent le défilement (au doigt ou par les boutons)
document.addEventListener('scroll', (e) => {
  if (!e.target.classList?.contains('tuto')) return;
  const t = e.target, i = Math.round(t.scrollLeft / t.clientWidth), last = i === TUTO.length - 1;
  document.querySelectorAll('.tuto-dots span').forEach((d, k) => d.classList.toggle('on', k === i));
  $('.tuto-next').textContent = last ? 'C’est parti !' : 'Suivant';
  $('.tuto-nav [data-dir="-1"]').style.visibility = i ? 'visible' : 'hidden';
}, true);

const SHOPS = [
  ['Amazon', 'amazon.fr', 'De tout'], ['Fnac', 'fnac.com', 'Livres, high-tech'], ['Darty', 'darty.com', 'Électroménager'],
  ['Boulanger', 'boulanger.com', 'High-tech'], ['Cdiscount', 'cdiscount.com', 'De tout'], ['Cultura', 'cultura.com', 'Loisirs, livres'],
  ['King Jouet', 'king-jouet.com', 'Jouets'], ['JouéClub', 'joueclub.fr', 'Jouets'], ['Decathlon', 'decathlon.fr', 'Sport'],
  ['Sephora', 'sephora.fr', 'Beauté'], ['Nature & Découvertes', 'natureetdecouvertes.com', 'Idées cadeaux'], ['Etsy', 'etsy.com/fr', 'Fait main'],
];
function shops() {
  return `<h1 class="title">Boutiques</h1>
    <section class="people">${SHOPS.map(([name, site, what]) => `<a class="person" href="https://www.${site}" target="_blank" rel="noopener">
      <span class="avatar shop" style="--c:hsl(${hue(name)} 55% 45%)" aria-hidden="true">${esc(name.slice(0, 1))}<img src="https://www.google.com/s2/favicons?domain=${site.split('/')[0]}&amp;sz=128" alt="" onerror="this.remove()"></span><b>${esc(name)}</b><small>${what}</small></a>`).join('')}
    </section>`;
}

function notifs() {
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const push = 'PushManager' in window && VAPID_PUBLIC_KEY && !DEMO
    ? `<button type="button" class="btn green" data-act="enable-push">${ico('bell')} Recevoir les notifications sur cet appareil</button>`
    : /iPhone|iPad/.test(navigator.userAgent) && !standalone
      ? '<p class="card">Pour recevoir les notifications sur iPhone : bouton Partager ⎋ puis « Sur l’écran d’accueil », et ouvre Giftmas depuis l’icône.</p>'
      : '';
  return `<h1 class="title">Notifications</h1>${push}
    ${D.notifications.length ? `<ul class="list">${D.notifications.map((n) => `<li class="${n.read ? '' : 'unread'}"><img src="assets/i-bell.webp" alt="">
      <div>${esc(n.body)}<small>${date(n.created_at)}</small></div>
      <button type="button" class="notif-del" data-act="del-notif" data-id="${n.id}" aria-label="Supprimer la notification">${ico('close')}</button></li>`).join('')}</ul>`
      : empty('notifs', 'Tu seras prévenu ici quand quelqu’un réserve un cadeau sur un profil que tu as créé.')}`;
}

// MJ : créateur d'une famille du profil ; il a tous les droits sur ses membres et leurs cadeaux
const isAdmin = (p) => D.links.some((l) => l.profile_id === p.id && same(D.families.find((f) => f.id === l.family_id)?.created_by, D.pseudo));
const canManage = (p) => same(p.owner, D.pseudo) || same(p.created_by, D.pseudo) || isAdmin(p);

function families() {
  return `<h1 class="title">Familles</h1>
    ${D.families.map((f) => {
      const members = D.profiles.filter((p) => D.links.some((l) => l.profile_id === p.id && l.family_id === f.id));
      return `<div class="card"><div class="fam"><div><b>${esc(f.name)}</b><small>Code : <span class="code">${esc(f.code)}</span></small>
          <small>${f.created_by ? `<img class="mj-ico" src="assets/i-mj.webp" alt="">MJ : <b>${same(f.created_by, D.pseudo) ? 'toi' : esc(f.created_by)}</b>` : `<button type="button" class="link" data-act="claim" data-id="${f.id}">Devenir MJ de cette famille</button>`}</small></div>
        <div class="fam-actions"><button type="button" class="btn small" data-act="invite" data-id="${f.id}">${ico('invite')} Inviter</button>
        ${!f.created_by || same(f.created_by, D.pseudo) ? `<button type="button" class="link danger-link" data-act="del-family" data-id="${f.id}">Supprimer</button>` : ''}</div></div>
        <div class="members">${members.map((p) => canManage(p)
          ? `<button type="button" data-act="edit-profile" data-id="${p.id}">${avatar(p)}<span>${esc(p.name)} ✎</span></button>`
          : `<a href="#/p/${p.id}">${avatar(p)}<span>${esc(p.name)}</span></a>`).join('') || '<small>Personne pour l’instant</small>'}</div></div>`;
    }).join('')}
    <div class="card stack"><b>Mon profil cadeaux</b>
      ${D.profiles.filter(canManage).map((p) =>
        `<button type="button" class="btn ghost" data-act="edit-profile" data-id="${p.id}">${avatar(p)} Modifier ${esc(p.name)}</button>`).join('')
        || '<small>Crée ton profil depuis l’accueil (＋ Ajouter, « C’est moi ») pour indiquer tes envies.</small>'}
    </div>
    <form class="card stack" data-form="join"><label>Rejoindre une autre famille<input name="code" required maxlength="6" autocapitalize="characters" autocomplete="off" placeholder="Code"></label><button class="btn">Rejoindre</button></form>
    <form class="card stack" data-form="create"><label>Créer une nouvelle famille<input name="name" required maxlength="60" placeholder="Famille Martin"></label><button class="btn ghost">Créer</button></form>
    <div class="card stack"><b>Sauvegarde</b>
      <small>Toutes tes familles, membres et cadeaux dans un fichier, pour les garder ou les restaurer.</small>
      <div class="row"><button type="button" class="btn ghost" data-act="export">Exporter</button>
        <label class="btn ghost">Importer<input type="file" accept="application/json,.json" data-import hidden></label></div>
    </div>
    <p class="card">Connecté en tant que <b>${esc(D.pseudo)}</b>. <button type="button" class="link" data-act="logout">Se déconnecter</button></p>`;
}

// ───────── Fenêtres (ajout de profil, de cadeau, options) ─────────
function sheet(html, onSubmit) {
  const d = $('#sheet');
  d.innerHTML = `<form method="dialog" class="sheet-form">${html}</form>`;
  const form = $('form', d);
  form.onsubmit = async (e) => {
    if (e.submitter?.value === 'cancel') return;
    e.preventDefault();
    e.submitter.disabled = true;
    try { await onSubmit(new FormData(form), form); d.close(); } catch (err) { toast(err.message); }
    e.submitter.disabled = false;
  };
  d.onclick = (e) => { if (e.target === d) d.close(); }; // toucher le voile autour ferme la fenêtre
  d.showModal();
  return form;
}
const cancel = '<button class="btn ghost" value="cancel" formnovalidate>Annuler</button>';

// Réduit la photo (≈30 Ko) pour la stocker directement en base.
async function shrink(file, max = 400) {
  const img = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const c = Object.assign(document.createElement('canvas'), { width: Math.round(img.width * k), height: Math.round(img.height * k) });
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff'; // le JPEG n'a pas de transparence : fond blanc plutôt que noir
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.75);
}
// Champ image : fichier, appareil photo (proposé par iOS), image collée, ou adresse web d'une image.
function imagePicker(form, name) {
  const input = $(`input[name="${name}-file"]`, form), link = $(`input[name="${name}-url"]`, form);
  const out = $(`input[name="${name}"]`, form), preview = $('.img-pick img', form);
  const set = (src) => { out.value = src; preview.src = src; preview.hidden = !src; };
  const take = async (file) => file?.type.startsWith('image/') && (link.value = '', set(await shrink(file).catch(() => '')));
  input.onchange = () => take(input.files[0]);
  // Ce que Safari met dans le presse-papiers selon les cas : l'image, son adresse, ou du HTML qui la contient.
  const useUrl = (u) => { link.value = u; set(u); return true; };
  const fromText = (text, html) => {
    const src = html && new DOMParser().parseFromString(html, 'text/html').querySelector('img[src^="https://"]')?.src;
    if (src) return useUrl(src);
    const t = String(text ?? '').trim().split(/\s+/)[0];
    return /^https:\/\/\S+$/i.test(t) ? useUrl(t) : false;
  };
  const zone = $('[data-paste]', form);
  zone.addEventListener('input', () => { zone.textContent = '📋 Coller'; }); // la zone n'accepte que des collages
  // 1) collage natif d'iOS (appui long sur la zone > Coller) : le plus fiable sur iPhone
  form.addEventListener('paste', async (e) => {
    const d = e.clipboardData;
    const file = [...d.files].find((f) => f.type.startsWith('image/'))
      ?? [...d.items].find((i) => i.kind === 'file' && i.type.startsWith('image/'))?.getAsFile();
    const onZone = e.target.closest?.('[data-paste]');
    if (file) { e.preventDefault(); await take(file); }
    else if (onZone) {
      e.preventDefault();
      if (!fromText(d.getData('text/uri-list') || d.getData('text/plain'), d.getData('text/html'))) {
        toast(`Image non reconnue (contenu : ${[...d.types].join(', ') || 'vide'})`);
      }
    }
    if (onZone) zone.blur();
  });
  // 2) toucher : lecture directe du presse-papiers ; en cas d'échec, l'appui long reste possible
  zone.onclick = async () => {
    if (!navigator.clipboard?.read) return toast('Appui long sur ce bouton, puis « Coller »');
    try {
      const seen = [];
      for (const item of await navigator.clipboard.read()) {
        seen.push(...item.types);
        const type = item.types.find((t) => t.startsWith('image/'));
        if (type) { zone.blur(); return take(new File([await item.getType(type)], 'image', { type })); }
        const read = async (t) => (item.types.includes(t) ? (await item.getType(t)).text() : '');
        if (fromText((await read('text/uri-list')) || (await read('text/plain')), await read('text/html'))) return zone.blur();
      }
      toast(seen.length ? `Image non reconnue (contenu : ${seen.join(', ')}). Essaie l’appui long > Coller` : 'Rien à coller : appui long sur l’image du produit, puis « Copier »');
    } catch { toast('Appui long sur ce bouton, puis « Coller »'); }
  };
  preview.onerror = () => { preview.hidden = true; };
  link.onchange = () => {
    const v = link.value.trim();
    if (v && !/^https:\/\//i.test(v)) return toast('L’adresse de l’image doit commencer par https://');
    set(v);
  };
  return (src) => { link.value = /^https:/.test(src) ? src : ''; set(src); };
}
// Les images sont réduites (400 px, JPEG ≈ 30 Ko) avant d'être enregistrées.
const imageField = (name, label) => `<div class="img-pick"><img alt="" hidden>
  <label class="btn ghost small">${ico('camera')} ${label}<input type="file" name="${name}-file" accept="image/*" hidden></label>
  <div class="btn ghost small paste-zone" data-paste contenteditable="true" inputmode="none" role="button" aria-label="Coller une image (toucher, ou appui long puis Coller)">📋 Coller</div></div>
  <input name="${name}-url" inputmode="url" autocomplete="off" aria-label="Adresse web de l’image" placeholder="ou colle l’adresse d’une image (https://…)">
  <input type="hidden" name="${name}">`;

// Titre, image et prix de la page produit, via Microlink (gratuit, ~50 liens/jour, sans clé).
// Prix : champs propres à Amazon d'abord, puis balises standard des sites marchands.
async function preview(url) {
  const q = new URLSearchParams({
    url,
    // du plus fiable au plus générique : un sélecteur large attrape parfois le prix d'un autre produit
    'data.p1.selector': 'input[name="items[0.base][customerVisiblePrice][amount]"], #twister-plus-price-data-price',
    'data.p1.attr': 'value',
    'data.p2.selector': '#corePriceDisplay_desktop_feature_div .a-offscreen, #corePrice_feature_div .a-offscreen, #corePrice_desktop .a-offscreen',
    'data.p3.selector': 'meta[property="product:price:amount"], meta[property="og:price:amount"], [itemprop=price][content]',
    'data.p3.attr': 'content',
    'data.p4.selector': '[itemprop=price]',
  });
  const { data } = await (await fetch(`https://api.microlink.io/?${q}`)).json();
  const price = [data?.p1, data?.p2, data?.p3, data?.p4].map(parsePrice).find(Boolean) ?? null;
  return { image: data?.image?.url, title: data?.title, url: data?.url, price };
}

function newProfile() {
  const form = sheet(`<h2>Nouvelle personne</h2>
    <label>Prénom<input name="name" required maxlength="40"></label>
    ${imageField('photo', 'Photo')}
    <label class="tick"><input type="checkbox" name="me"> C’est moi (je ne verrai pas ce qu’on m’offre)</label>
    <fieldset><legend>Dans quelle(s) famille(s) ?</legend>
      ${D.families.map((f) => `<label class="tick"><input type="checkbox" name="families" value="${f.id}" ${!filter || filter === f.id ? 'checked' : ''}> ${esc(f.name)}</label>`).join('')}
    </fieldset>
    <div class="row">${cancel}<button class="btn">Créer</button></div>`,
  async (f) => {
    const families = f.getAll('families');
    if (!families.length) throw new Error('Choisis au moins une famille');
    const id = await api.createProfile({ name: f.get('name').trim(), photo: f.get('photo') || null, isMe: f.has('me'), families });
    await refresh();
    location.hash = `#/p/${id}`;
  });
  imagePicker(form, 'photo');
}

const withScheme = (u) => (u = u.trim()) && !/^https?:\/\//i.test(u) ? `https://${u}` : u || null;

// Formulaire d'ajout, ou de modification quand on passe un cadeau existant.
function newGift(profileId, g = null) {
  const form = sheet(`<h2 ${g ? 'tabindex="-1" autofocus' : ''}>${g ? 'Modifier le cadeau' : 'Nouveau cadeau'}</h2>
    <label>Lien d’achat (Amazon, Fnac…)<input name="url" inputmode="url" autocomplete="off" placeholder="Colle le lien ou le texte partagé" value="${esc(g?.url)}"></label>
    <p class="fetch-status" aria-live="polite" hidden></p>
    <label>Nom<input name="name" required maxlength="120" value="${esc(g?.name)}"></label>
    <label>Prix (€)<input name="price" inputmode="decimal" pattern="[0-9]+([.,][0-9]{1,2})?" placeholder="29,90" value="${g?.price != null ? String(g.price).replace('.', ',') : ''}"></label>
    ${imageField('image', 'Image ou photo')}
    <div class="row">${cancel}<button class="btn">${g ? 'Enregistrer' : 'Ajouter'}</button></div>`,
  async (f) => {
    const price = f.get('price').trim();
    const data = { name: f.get('name').trim(), price: price ? Number(price.replace(',', '.')) : null, url: withScheme(f.get('url')) || null, image: f.get('image') || null };
    await (g ? api.updateGift({ id: g.id, ...data }) : api.addGift({ profile_id: profileId, ...data }));
    await refresh();
  });
  const setImage = imagePicker(form, 'image');
  if (g?.image) setImage(g.image);
  // Dès qu'un lien est collé : nom (texte partagé, page, adresse), image et prix, sans écraser ce qui est saisi.
  const status = $('.fetch-status', form);
  const say = (text, cls = '') => { status.hidden = !text; status.className = `fetch-status ${cls}`; status.textContent = text; };
  let lastUrl = g?.url ?? '', timer;
  const lookup = async () => {
    const { url, name } = parseShared(form.url.value);
    if (!url || url === lastUrl) return;
    lastUrl = url;
    form.url.value = url; // garde seulement l'adresse si on a collé tout le texte partagé
    if (name && !form.name.value) form.name.value = name;
    say('Je cherche le nom, l’image et le prix…', 'busy');
    const info = await preview(url).catch(() => ({}));
    if (form.url.value !== url) return; // lien changé entre-temps
    const found = [];
    const title = isGenericTitle(info.title) ? '' : info.title;
    if (!form.name.value && (title || nameFromUrl(info.url || url))) { form.name.value = (title || nameFromUrl(info.url || url)).slice(0, 120); found.push('nom'); }
    if (info.image?.startsWith('https://') && !form.image.value) { setImage(info.image); found.push('image'); }
    if (info.price && !form.price.value) { form.price.value = String(info.price).replace('.', ','); found.push('prix'); }
    say(found.length ? `Trouvé : ${found.join(', ')}. Vérifie et complète si besoin.` : 'Ce site ne donne pas ses infos : complète le nom et le prix à la main.', found.length ? 'ok' : 'ko');
  };
  form.url.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(lookup, 500); });
  form.url.addEventListener('change', lookup);
}

function editProfile(id) {
  const p = D.profiles.find((p) => p.id === id);
  const year = new Date().getFullYear();
  $('#sheet').close();
  const form = sheet(`<h2 tabindex="-1" autofocus>${esc(p.name)}</h2>
    <label>Prénom<input name="name" required maxlength="40" value="${esc(p.name)}"></label>
    ${imageField('photo', 'Photo')}
    <div class="row">
      <label class="grow">Date de naissance<input name="birth" inputmode="numeric" autocomplete="off" placeholder="JJ/MM/AAAA" maxlength="10" value="${p.birth_date ? p.birth_date.split('-').reverse().join('/') : ''}"></label>
      <label>ou âge<input name="age" inputmode="numeric" pattern="[0-9]{1,3}" placeholder="ex. 8" size="4" value="${!p.birth_date && p.birth_year ? year - p.birth_year : ''}"></label>
    </div>
    <label>Envies : goûts, tailles, idées, ce qu’il faut éviter…<textarea name="note" maxlength="500" rows="4">${esc(p.note)}</textarea></label>
    <fieldset><legend>Familles</legend>
      ${D.families.map((f) => `<label class="tick"><input type="checkbox" name="families" value="${f.id}" ${D.links.some((l) => l.profile_id === id && l.family_id === f.id) ? 'checked' : ''}> ${esc(f.name)}</label>`).join('')}
    </fieldset>
    <div class="row">${cancel}<button class="btn">Enregistrer</button></div>`,
  async (f) => {
    const families = f.getAll('families');
    if (!families.length) throw new Error('Choisis au moins une famille');
    const a = f.get('age').trim(), birthDate = parseBirth(f.get('birth')); // la date prime sur l'âge
    await api.updateProfile({ id, name: f.get('name').trim(), photo: f.get('photo') || null, note: f.get('note'), birthYear: birthDate ? Number(birthDate.slice(0, 4)) : a ? year - Number(a) : null, birthDate, families });
    refresh(); // la fenêtre se ferme sans attendre le rechargement complet
  });
  form.birth.oninput = () => { form.birth.value = maskBirth(form.birth.value); };
  const setPhoto = imagePicker(form, 'photo');
  if (p.photo) setPhoto(p.photo);
}

// ───────── Liste de cadeaux collée (préparée par exemple avec Claude) ─────────
function claudePrompt(p) {
  const year = new Date().getFullYear();
  return `Propose-moi une liste de 10 idées de cadeaux de Noël pour ${p.name}${p.birth_year ? `, ${year - p.birth_year} ans` : ''}.
${p.note ? `Ses envies : ${p.note}\n` : ''}Privilégie des produits disponibles en France (Amazon.fr, Fnac, King Jouet, Cultura…).

Réponds UNIQUEMENT avec la liste, sans titre ni commentaire, une ligne par cadeau, au format exact :
Nom du cadeau | prix en euros | lien d'achat | lien direct de l'image

Exemple :
LEGO Creator Le manoir hanté 31167 | 69,99 | https://www.amazon.fr/dp/B0CFW3RT3Q | https://m.media-amazon.com/images/I/81example.jpg

Règles :
- un « | » entre chaque champ, toujours 4 champs ;
- si tu n'es pas sûr d'un lien ou d'un prix, laisse le champ vide plutôt que d'inventer (ex. : Livre Astérix | 12,50 | | ) ;
- liens complets commençant par https://.`;
}

function giftList(id) {
  const p = D.profiles.find((p) => p.id === id);
  $('#sheet').close();
  let parsed = { gifts: [], errors: [] };
  const form = sheet(`<h2 tabindex="-1" autofocus>Liste de cadeaux pour ${esc(p.name)}</h2>
    <ol class="steps">
      <li>Copie la consigne et colle-la dans Claude (ou une autre IA).</li>
      <li>Vérifie sa réponse, puis colle-la ci-dessous.</li>
    </ol>
    <button type="button" class="btn ghost" data-copy-prompt>📋 Copier la consigne pour Claude</button>
    <label>Liste (une ligne par cadeau : nom | prix | lien | image)
      <textarea name="list" rows="7" placeholder="LEGO Creator Le manoir hanté | 69,99 | https://… | https://…"></textarea></label>
    <p class="fetch-status" aria-live="polite" hidden></p>
    <div class="row">${cancel}<button class="btn" disabled>Ajouter</button></div>`,
  async () => {
    for (const g of parsed.gifts) await api.addGift({ profile_id: id, ...g });
    await refresh();
    toast(`${parsed.gifts.length} cadeau${parsed.gifts.length > 1 ? 'x' : ''} ajouté${parsed.gifts.length > 1 ? 's' : ''} pour ${p.name}`);
  });
  const status = $('.fetch-status', form), submit = $('.row .btn:not(.ghost)', form);
  $('[data-copy-prompt]', form).onclick = () => navigator.clipboard.writeText(claudePrompt(p))
    .then(() => toast('Consigne copiée : colle-la dans Claude'))
    .catch(() => toast('Copie impossible sur cet appareil'));
  form.list.addEventListener('input', () => {
    parsed = parseGiftList(form.list.value, parsePrice);
    const n = parsed.gifts.length;
    status.hidden = !form.list.value.trim();
    status.className = `fetch-status ${n ? 'ok' : 'ko'}`;
    status.textContent = `${n} cadeau${n > 1 ? 'x' : ''} reconnu${n > 1 ? 's' : ''}`
      + (parsed.errors.length ? ` · ligne${parsed.errors.length > 1 ? 's' : ''} ignorée${parsed.errors.length > 1 ? 's' : ''} : ${parsed.errors.join(', ')}` : '');
    submit.disabled = !n;
    submit.textContent = n ? `Ajouter les ${n} cadeau${n > 1 ? 'x' : ''}` : 'Ajouter';
  });
}

// ───────── Cadeaux reçus : fenêtre « Reçu ! » et historique ─────────
const OCCASIONS = ['Noël', 'Anniversaire'];
const occIco = (o) => `<img class="occ-ico" src="assets/occ-${o === 'Noël' ? 'noel' : o === 'Anniversaire' ? 'anniv' : 'autre'}.webp" alt="">`;
function receivedForm(id) {
  const g = D.gifts.find((g) => g.id === id), r = D.reservations.find((r) => r.gift_id === id);
  const year = new Date().getFullYear(), occ = g.occasion ?? (new Date().getMonth() >= 10 || new Date().getMonth() === 0 ? 'Noël' : 'Anniversaire');
  const custom = !OCCASIONS.includes(occ);
  // « Offert par » : les membres des familles de la personne (sauf elle), plus celui qui avait réservé
  const fams = D.links.filter((l) => l.profile_id === g.profile_id).map((l) => l.family_id);
  const members = D.profiles.filter((p) => p.id !== g.profile_id && D.links.some((l) => l.profile_id === p.id && fams.includes(l.family_id))).map((p) => p.name);
  const names = [...new Set([...members, ...(r ? [r.reserved_by] : [])])].sort((a, b) => a.localeCompare(b, 'fr'));
  const giver = g.received_from ?? r?.reserved_by ?? '';
  const other = giver && !names.includes(giver);
  $('#sheet').close();
  const form = sheet(`<img class="sheet-hero" src="assets/received-hero.webp" alt="">
    <h2 tabindex="-1" autofocus>Reçu : ${esc(g.name)}</h2>
    <label>Offert par<select name="giver">
      <option value="">— Choisir —</option>
      ${names.map((n) => `<option ${n === giver ? 'selected' : ''}>${esc(n)}</option>`).join('')}
      <option value="__autre" ${other ? 'selected' : ''}>Autre…</option></select></label>
    <label class="custom-giver" ${other ? '' : 'hidden'}>Nom de la personne<input name="from-custom" maxlength="60" placeholder="Prénom" value="${other ? esc(giver) : ''}"></label>
    <div class="row">
      <label class="grow">Occasion<select name="occasion">${[...OCCASIONS, 'Autre…'].map((o) => `<option ${(custom ? o === 'Autre…' : o === occ) ? 'selected' : ''}>${o}</option>`).join('')}</select></label>
      <label>Année<select name="year">${[year + 1, year, year - 1, year - 2, year - 3].map((y) => `<option ${y === (g.occasion_year ?? year) ? 'selected' : ''}>${y}</option>`).join('')}</select></label>
    </div>
    <label class="custom-occ" ${custom ? '' : 'hidden'}>Quelle occasion ?<input name="custom" maxlength="40" placeholder="Fête des pères, mariage…" value="${custom ? esc(occ) : ''}"></label>
    <div class="row">${cancel}<button class="btn">Enregistrer</button></div>`,
  async (f) => {
    const occasion = f.get('occasion') === 'Autre…' ? f.get('custom').trim() : f.get('occasion');
    if (!occasion) throw new Error('Précise l’occasion');
    const from = f.get('giver') === '__autre' ? f.get('from-custom').trim() : f.get('giver');
    await api.setReceived(id, { from, occasion, year: Number(f.get('year')) });
    await refresh();
    toast(`« ${g.name} » rangé dans les cadeaux reçus`);
  });
  form.occasion.onchange = () => { $('.custom-occ', form).hidden = form.occasion.value !== 'Autre…'; };
  form.giver.onchange = () => {
    const custom = form.giver.value === '__autre';
    $('.custom-giver', form).hidden = !custom;
    if (custom) form['from-custom'].focus();
  };
}

function showHistory(pid, by = 'occasion') {
  const p = D.profiles.find((p) => p.id === pid);
  const got = D.gifts.filter((g) => g.profile_id === pid && g.received_at);
  const key = (g) => (by === 'occasion' ? `${g.occasion ?? 'Sans occasion'} ${g.occasion_year ?? ''}`.trim() : g.received_from || 'Inconnu');
  const groups = {};
  for (const g of [...got].sort((a, b) => (b.occasion_year ?? 0) - (a.occasion_year ?? 0) || b.received_at.localeCompare(a.received_at))) (groups[key(g)] ??= []).push(g);
  const manage = canManage(p);
  $('#sheet').close();
  sheet(`<h2 tabindex="-1" autofocus>Cadeaux reçus par ${esc(p.name)}</h2>
    ${got.length ? `<div class="chips" role="group" aria-label="Regrouper">
      <button type="button" class="chip" data-act="history-by" data-id="${pid}" data-by="occasion" aria-pressed="${by === 'occasion'}">Par occasion</button>
      <button type="button" class="chip" data-act="history-by" data-id="${pid}" data-by="from" aria-pressed="${by === 'from'}">Par personne</button></div>
    ${Object.entries(groups).map(([k, list]) => `<h3 class="hist-title">${by === 'occasion' ? occIco(list[0].occasion) : ''}${esc(k)} <small>${list.length}</small></h3>
      <ul class="list hist">${list.map((g) => `<li>${thumb(g)}<div><b>${esc(g.name)}</b>
        <small>${by === 'occasion' ? `offert par ${esc(g.received_from || '?')}` : esc(`${g.occasion ?? ''} ${g.occasion_year ?? ''}`)}</small></div>
        ${manage ? `<span class="hist-actions"><button type="button" class="link" data-act="received" data-id="${g.id}">Modifier</button>
          <button type="button" class="link" data-act="unreceive" data-id="${g.id}">Remettre</button></span>` : ''}</li>`).join('')}</ul>`).join('')}`
    : empty('received', 'Aucun cadeau reçu pour l’instant.<br>Sur sa liste, la coche ✓ range un cadeau ici.')}
    <button class="btn ghost" value="cancel">Fermer</button>`, () => {});
}

function profileMenu(id) {
  const p = D.profiles.find((p) => p.id === id);
  const others = D.families.filter((f) => !D.links.some((l) => l.profile_id === id && l.family_id === f.id));
  sheet(`<h2>${esc(p.name)}</h2>
    <button type="button" class="btn ghost" data-act="gift-list" data-id="${id}">${ico('idea')} Ajouter une liste de cadeaux</button>
    ${others.map((f) => `<button type="button" class="btn ghost" data-act="add-to-family" data-id="${id}" data-fid="${f.id}">Ajouter aussi à ${esc(f.name)}</button>`).join('')}
    ${same(p.created_by, D.pseudo) || same(p.owner, D.pseudo) ? `<button type="button" class="btn ghost" data-act="edit-profile" data-id="${id}">Modifier le profil</button>` : ''}
    <button type="button" class="btn ghost" data-act="share-list" data-id="${id}">${ico('share')} Partager cette liste</button>
    ${same(p.created_by, D.pseudo) || isAdmin(p) ? `<button type="button" class="btn danger" data-act="del-profile" data-id="${id}">Supprimer ce profil</button>` : ''}
    <button class="btn ghost" value="cancel">Fermer</button>`, () => {});
}

// ───────── Partage (WhatsApp, Messages… via la feuille de partage du téléphone) ─────────
async function share(text, url = appUrl) {
  if (navigator.share) return navigator.share({ text, url }).catch(() => {});
  open(`https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`, '_blank', 'noopener');
}

// ───────── Actions ─────────
const run = (fn) => fn().then(refresh).catch((e) => toast(e.message));

// ───────── Sauvegarde : export / import JSON ─────────
async function exportData() {
  const data = {
    app: 'giftmas', version: 1, exported_at: new Date().toISOString(), by: D.pseudo,
    families: D.families.map(({ id, name }) => ({ id, name })), // sans les codes : le fichier ne donne pas accès aux familles
    profiles: D.profiles, links: D.links, gifts: D.gifts, reservations: D.reservations,
  };
  const file = new File([JSON.stringify(data)], `giftmas-${data.exported_at.slice(0, 10)}.json`, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) return navigator.share({ files: [file] }).catch(() => {});
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: file.name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// Recrée ce qui manque (repéré par identifiant ou par nom, pour pouvoir réimporter sans doublons), sans toucher à l'existant.
// Limites dues aux règles d'accès : pas de réservations, cadeaux recréés au nom de l'importateur, nouveaux codes famille.
async function importData(file) {
  let data;
  try { data = JSON.parse(await file.text()); } catch { throw new Error('Fichier illisible'); }
  if (data?.app !== 'giftmas' || !['families', 'profiles', 'links', 'gifts'].every((k) => Array.isArray(data[k]))) throw new Error('Ce fichier n’est pas une sauvegarde Giftmas');
  const fam = {}, prof = {}, n = { f: 0, p: 0, g: 0 };
  for (const f of data.families) {
    fam[f.id] = D.families.find((x) => x.id === f.id || same(x.name, f.name))?.id ?? (n.f++, (await api.createFamily(String(f.name).slice(0, 60))).id);
  }
  for (const p of data.profiles) {
    const families = data.links.filter((l) => l.profile_id === p.id).map((l) => fam[l.family_id]).filter(Boolean);
    const existing = D.profiles.find((x) => x.id === p.id || (same(x.name, p.name) && D.links.some((l) => l.profile_id === x.id && families.includes(l.family_id))));
    if (existing) { prof[p.id] = existing.id; continue; }
    if (!families.length) continue;
    const id = await api.createProfile({ name: p.name, photo: p.photo ?? null, isMe: same(p.owner, D.pseudo), families });
    if (p.note || p.birth_year || p.birth_date) await api.updateProfile({ id, name: p.name, photo: p.photo ?? null, note: p.note ?? '', birthYear: p.birth_year ?? null, birthDate: p.birth_date ?? null, families });
    prof[p.id] = id; n.p++;
  }
  for (const g of data.gifts) {
    if (!prof[g.profile_id] || D.gifts.some((x) => x.id === g.id || (x.profile_id === prof[g.profile_id] && same(x.name, g.name)))) continue;
    await api.addGift({ profile_id: prof[g.profile_id], name: g.name, price: g.price ?? null, url: g.url ?? null, image: g.image ?? null });
    n.g++;
  }
  return n;
}
const actions = {
  filter: (b) => { filter = b.dataset.id; localStorage.setItem('giftmas-filter', filter); render(); },
  'new-profile': () => newProfile(),
  'edit-profile': (b) => editProfile(b.dataset.id),
  'gift-list': (b) => giftList(b.dataset.id),
  received: (b) => { closePop(); receivedForm(b.dataset.id); },
  history: (b) => showHistory(b.dataset.id),
  'toggle-bdays': () => { bdaysHidden = !bdaysHidden; localStorage.setItem('giftmas-bdays-hidden', bdaysHidden ? '1' : ''); render(); },
  bdays: () => sheet(`<h2 tabindex="-1" autofocus>🎂 Anniversaires</h2><div class="bdays">${birthdays().map(bdayRow).join('')}</div>
    <button class="btn ghost" value="cancel">Fermer</button>`, () => {}),
  claim: (b) => confirm('Devenir le MJ de cette famille ? Tu pourras modifier, cocher et supprimer tous ses cadeaux et membres.') && run(() => api.claimFamily(b.dataset.id)),
  'new-gift': (b) => newGift(b.dataset.id),
  'gift-info': (b) => giftInfo(b),
  'profile-menu': (b) => profileMenu(b.dataset.id),
  'del-gift': (b) => confirm('Supprimer ce cadeau (et sa réservation) ?') && run(() => api.deleteGift(b.dataset.id)),
  'del-profile': (b) => confirm('Supprimer ce profil et tous ses cadeaux ?') && ($('#sheet').close(), location.hash = '#/', run(() => api.deleteProfile(b.dataset.id))),
  'del-family': (b) => {
    const f = D.families.find((f) => f.id === b.dataset.id);
    const only = D.profiles.filter((p) => D.links.some((l) => l.profile_id === p.id && l.family_id === f.id)
      && !D.links.some((l) => l.profile_id === p.id && l.family_id !== f.id)).map((p) => p.name);
    if (confirm(`Supprimer « ${f.name} » pour tout le monde ?${only.length ? `\n\nSeront aussi supprimés avec leurs listes : ${only.join(', ')}.` : ''}`)) run(() => api.deleteFamily(f.id));
  },
  export: () => exportData().catch((e) => toast(e.message)),
  tuto: (b) => {
    const t = $('.tuto'), i = Math.round(t.scrollLeft / t.clientWidth) + Number(b.dataset.dir);
    if (i >= TUTO.length) location.hash = '#/';
    else t.scrollTo({ left: i * t.clientWidth, behavior: 'smooth' });
  },
  'history-by': (b) => showHistory(b.dataset.id, b.dataset.by),
  unreceive: (b) => {
    const g = D.gifts.find((g) => g.id === b.dataset.id);
    if (confirm(`Remettre « ${g.name} » dans les idées ? Sa réservation sera annulée.`)) run(async () => { await api.setReceived(g.id, null); await refresh(); showHistory(g.profile_id); });
  },
  'del-notif': (b) => run(() => api.deleteNotif(b.dataset.id)),
  'add-to-family': (b) => ($('#sheet').close(), run(() => api.addProfileToFamily(b.dataset.id, b.dataset.fid))),
  'share-list': (b) => share(`🎁 La liste de cadeaux de ${D.profiles.find((p) => p.id === b.dataset.id).name} sur Giftmas`, `${appUrl}#/p/${b.dataset.id}`),
  invite: (b) => { const f = D.families.find((f) => f.id === b.dataset.id); share(`🎄 Rejoins « ${f.name} » sur Giftmas pour nos listes de cadeaux ! Code : ${f.code}`, `${appUrl}?code=${f.code}`); },
  logout: async () => { await api.logout(); location.hash = ''; location.reload(); },
  'enable-push': () => enablePush().catch((e) => toast(e.message)),
};
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (b) actions[b.dataset.act](b);
});

// Appui long (½ s) sur une vignette de cadeau : modification, pour qui a le droit de la supprimer.
let pressTimer, pressed;
document.addEventListener('pointerdown', (e) => {
  pressed = false; // chaque nouveau toucher repart de zéro (le relâchement d'un appui long n'arrive pas toujours)
  const tile = e.target.closest('.gift');
  if (!tile || e.target.closest('.check, .del, .recv')) return;
  const start = [e.clientX, e.clientY];
  clearTimeout(pressTimer);
  pressTimer = setTimeout(() => { pressed = true; editGift(tile.dataset.id); }, 500);
  const cancelPress = (ev) => {
    if (ev.type === 'pointermove' && Math.hypot(ev.clientX - start[0], ev.clientY - start[1]) < 10) return;
    clearTimeout(pressTimer);
    removeEventListener('pointermove', cancelPress); removeEventListener('pointerup', cancelPress); removeEventListener('pointercancel', cancelPress);
  };
  addEventListener('pointermove', cancelPress); addEventListener('pointerup', cancelPress); addEventListener('pointercancel', cancelPress);
});
// le relâchement d'un appui long ne doit pas ouvrir le lien d'achat
document.addEventListener('click', (e) => { if (pressed && e.target.closest('.gift')) { e.preventDefault(); e.stopPropagation(); pressed = false; } }, true);
document.addEventListener('contextmenu', (e) => { if (e.target.closest('.gift')) e.preventDefault(); });
// Infobulle d'un cadeau : nom, prix, qui l'a réservé, et le lien vers la boutique.
function giftInfo(el) {
  const g = D.gifts.find((g) => g.id === el.dataset.id), r = D.reservations.find((r) => r.gift_id === g.id);
  const pop = $('#pop');
  pop.innerHTML = `<b>${esc(g.name)}</b>${g.price != null ? `<span class="price">${euro(g.price)}</span>` : r ? '<small>Déjà offert</small>' : ''}
    ${r ? `<small>Réservé par ${same(r.reserved_by, D.pseudo) ? 'moi' : esc(r.reserved_by)}</small>` : ''}
    ${g.url ? `<a class="btn small" href="${esc(g.url)}" target="_blank" rel="noopener">${ico('link')} Voir sur le site</a>` : '<small>Pas de lien d’achat</small>'}
    ${canManage(D.profiles.find((p) => p.id === g.profile_id)) ? `<button type="button" class="btn small ghost" data-act="received" data-id="${g.id}">${ico('received')} C’est reçu !</button>` : ''}`;
  pop.hidden = false;
  const t = el.closest('.gift').getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight;
  const left = Math.min(Math.max(t.left + t.width / 2 - w / 2, 8), innerWidth - w - 8);
  const below = t.bottom + h + 12 < innerHeight;
  pop.classList.toggle('above', !below);
  pop.style.left = `${left}px`;
  pop.style.top = `${(below ? t.bottom + 10 : t.top - h - 10) + scrollY}px`;
  pop.style.setProperty('--ax', `${t.left + t.width / 2 - left}px`);
}
const closePop = () => { $('#pop').hidden = true; };
document.addEventListener('click', (e) => { if (!e.target.closest('#pop, [data-act="gift-info"]')) closePop(); });
addEventListener('scroll', closePop, { passive: true });
addEventListener('hashchange', closePop);

function editGift(id) {
  closePop();
  const g = D.gifts.find((g) => g.id === id), p = D.profiles.find((p) => p.id === g.profile_id);
  if (!(same(g.added_by, D.pseudo) || canManage(p))) return toast(`Seul ${g.added_by} ou le gestionnaire de ${p.name} peut modifier ce cadeau`);
  navigator.vibrate?.(15);
  newGift(g.profile_id, g);
}

document.addEventListener('change', async (e) => {
  if (e.target.matches('[data-import]')) {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file || !confirm('Importer cette sauvegarde ?\n\nLes familles, membres et cadeaux absents seront recréés (une famille recréée reçoit un nouveau code). Les réservations ne sont pas restaurées.\n\nAstuce : rejoins d’abord tes familles avec leur code, pour éviter les doublons.')) return;
    return run(async () => { const n = await importData(file); toast(`Import terminé : ${n.f} famille(s), ${n.p} membre(s), ${n.g} cadeau(x) ajoutés`); });
  }
  if (e.target.matches('[data-sort]')) { sort = e.target.value; localStorage.setItem('giftmas-sort', sort); return render(); }
  const id = e.target.dataset.reserve;
  if (!id) return;
  const box = e.target;
  box.disabled = true;
  try {
    if (box.checked) {
      await api.reserve(id);
      const g = D.gifts.find((g) => g.id === id), p = D.profiles.find((p) => p.id === g.profile_id);
      toast(`Réservé : ${g.name} ✓`, ['Partager', () => share(`🎁 ${D.pseudo} a réservé « ${g.name} » pour ${p.name} !`)]);
    } else {
      const r = D.reservations.find((r) => r.gift_id === id);
      if (r && !same(r.reserved_by, D.pseudo) && !confirm(`Annuler la réservation de ${r.reserved_by} ?`)) { box.checked = true; box.disabled = false; return; }
      await api.unreserve(id);
    }
  } catch (err) { toast(err.message); }
  refresh();
});

document.addEventListener('submit', (e) => {
  const kind = e.target.dataset.form;
  if (!kind) return;
  e.preventDefault();
  const v = new FormData(e.target);
  run(() => (kind === 'join' ? api.joinFamily(v.get('code')) : api.createFamily(v.get('name').trim())));
});

async function enablePush() {
  if ((await Notification.requestPermission()) !== 'granted') throw new Error('Notifications refusées (Réglages > Notifications > Giftmas)');
  const reg = await navigator.serviceWorker.ready;
  const key = Uint8Array.from(atob(VAPID_PUBLIC_KEY.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }));
  await api.savePush(sub);
  toast('Notifications activées sur cet appareil 🔔');
}

let toastTimer;
function toast(msg, [label, fn] = []) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(msg)}</span>${label ? `<button type="button" class="btn">${ico('share')} ${esc(label)}</button>` : ''}`;
  if (fn) $('button', t).onclick = () => { t.classList.remove('show'); fn(); };
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), label ? 6000 : 3500);
}
