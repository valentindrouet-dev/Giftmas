// Parcours complet en mode démo sur un iPhone simulé.
//   python3 -m http.server 8123 &   puis   node tests/smoke.mjs [dossier-captures]
import { createRequire } from 'node:module';
const { chromium, devices } = createRequire(import.meta.url)('playwright'); // playwright installé globalement
import assert from 'node:assert/strict';

const URL = 'http://localhost:8123/';
const shots = process.argv[2];
const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices['iPhone 13'], permissions: ['clipboard-read', 'clipboard-write'] });
await ctx.addInitScript(() => localStorage.setItem('giftmas-tuto', '1')); // tutoriel déjà vu : testé à part
// Force le mode démo, quelle que soit la config du repo.
await ctx.route('**/config.js', (r) => r.fulfill({ contentType: 'text/javascript', body: "export const SUPABASE_URL = ''; export const SUPABASE_ANON_KEY = ''; export const VAPID_PUBLIC_KEY = '';" }));
const snap = (page, name) => shots && page.screenshot({ path: `${shots}/${name}.png` });

async function loginAs(pseudo, code = 'NOEL24') {
  const page = await ctx.newPage();
  page.on('pageerror', (e) => { throw e; });
  await page.goto(URL);
  await page.fill('input[name=pseudo]', pseudo);
  await page.fill('input[name=code]', code);
  await page.click('text=Entrer');
  await page.waitForSelector('.people');
  return page;
}

const val = await loginAs('Valentin');
await snap(val, '1-accueil');
assert.equal(await val.textContent('.badge'), '1', 'Valentin a 1 notification');
await val.click('text=Richard');
await val.waitForSelector('.gift');
const visible = await val.$$eval('.gift', (els) => els.filter((e) => e.getBoundingClientRect().bottom <= innerHeight).length);
assert.ok(visible >= 8, `au moins 8 cadeaux visibles sans défiler (vu : ${visible})`);
await snap(val, '2-richard');

// Thibaut réserve, Valentin le voit en direct et reçoit la notif
const thi = await loginAs('Thibaut');
await thi.click('text=Richard');
await thi.click('[aria-label="Je réserve LEGO Batman"]');
await thi.waitForSelector('#toast.show >> text=Partager');
await val.waitForSelector('.gift[data-name="LEGO Batman"] input[aria-label="Réservé par Thibaut"]');
assert.equal((await val.textContent('.gift[data-name="LEGO Batman"] .price')).replace(/\s/g, ' ').trim(), '39,99 €', 'celui qui a ajouté le cadeau voit son prix');
const lea = await loginAs('Léa2');
await lea.click('.person:has-text("Richard")');
await lea.waitForSelector('.gift[data-name="LEGO Batman"] .price-hidden');
await lea.close();
await val.click('.gift[data-name="LEGO Batman"] .gift-link');
await val.waitForSelector('#pop:not([hidden]) >> text=Réservé par Thibaut');
assert.ok(await val.$('#pop a[href*="amazon"]'), 'l’infobulle propose le lien d’achat');
await snap(val, '2b-infobulle');
await val.click('.phead h1');
assert.ok(await val.isHidden('#pop'), 'l’infobulle se ferme en touchant ailleurs');
assert.ok(await val.isDisabled('.gift[data-name="LEGO Batman"] input'), 'Valentin ne peut pas décocher la réservation de Thibaut');
await val.waitForSelector('.badge:has-text("2")');
await val.click('[aria-label=Notifications]');
await val.waitForSelector('text=Thibaut a réservé LEGO Batman pour Richard');
const nbNotifs = (await val.$$('.list li')).length;
await val.click('.list li:has-text("LEGO Batman") [data-act=del-notif]');
await val.waitForFunction((n) => document.querySelectorAll('.list li').length === n - 1, nbNotifs);
await val.click('[aria-label="Boutiques en ligne"]');
await val.waitForSelector('.person >> text=Darty');
assert.ok((await val.$$('.person[href^="https://www."]')).length >= 8, 'au moins 8 boutiques');
await snap(val, '3-boutiques');

// Valentin crée son propre profil : il ne voit pas ce qu'on lui réserve
await val.click('.brand');
await val.click('text=Ajouter');
await val.fill('#sheet input[name=name]', 'Valentin');
await val.check('#sheet input[name=me]');
await val.click('#sheet >> text=Créer');
await val.waitForSelector('.phead >> text=Ta liste');
await val.click('[aria-label="Ajouter un cadeau"]');
await val.fill('#sheet input[name=url]', 'fnac.com/velo');
await val.fill('#sheet input[name=name]', 'Vélo');
await val.fill('#sheet input[name=price]', '199,90');
// Coller une image copiée : elle est réduite en JPEG avant enregistrement
await val.evaluate(async () => {
  const c = Object.assign(document.createElement('canvas'), { width: 1200, height: 900 });
  c.getContext('2d').fillRect(300, 0, 900, 900); // bande gauche laissée transparente
  const png = await new Promise((r) => c.toBlob(r, 'image/png'));
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
});
await val.click('#sheet [data-paste]');
await val.waitForFunction(() => document.querySelector('#sheet input[name=image]').value.startsWith('data:image/jpeg'));
assert.ok((await val.inputValue('#sheet input[name=image]')).length < 60000, 'l’image collée est réduite');
const corner = await val.evaluate(async () => {
  const im = new Image(); im.src = document.querySelector('#sheet input[name=image]').value; await im.decode();
  const c = Object.assign(document.createElement('canvas'), { width: 4, height: 4 }); const x = c.getContext('2d');
  x.drawImage(im, 0, 0, 4, 4); return [...x.getImageData(0, 0, 1, 1).data];
});
assert.ok(corner[0] > 220 && corner[1] > 220 && corner[2] > 220, `zone transparente devenue blanche (vu ${corner})`);
// Collage natif (appui long > Coller) d'une image, puis d'un contenu HTML contenant une image
await val.evaluate(async () => {
  const c = Object.assign(document.createElement('canvas'), { width: 50, height: 50 });
  const png = await new Promise((r) => c.toBlob(r, 'image/png'));
  const dt = new DataTransfer(); dt.items.add(new File([png], 'p.png', { type: 'image/png' }));
  document.querySelector('#sheet [data-paste]').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true }));
});
await val.waitForFunction(() => document.querySelector('#sheet input[name=image]').value.startsWith('data:image/jpeg'));
await val.evaluate(() => {
  const dt = new DataTransfer(); dt.setData('text/html', '<img src="https://images.example.com/produit.jpg">');
  document.querySelector('#sheet [data-paste]').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true }));
});
assert.equal(await val.inputValue('#sheet input[name=image]'), 'https://images.example.com/produit.jpg', 'image tirée du HTML collé');
await val.fill('#sheet input[name=image-url]', 'https://example.com/velo.jpg');
await val.dispatchEvent('#sheet input[name=image-url]', 'change');
await val.click('#sheet >> text=Ajouter');
await val.waitForSelector('.gift[data-name="Vélo"]');
await val.click('.gift[data-name="Vélo"] .gift-link');
assert.equal(await val.getAttribute('#pop a', 'href'), 'https://fnac.com/velo');
await val.click('.phead h1');
assert.equal(await val.getAttribute('.gift[data-name="Vélo"] img', 'src'), 'https://example.com/velo.jpg', 'image par adresse web');
assert.equal(await val.$('.gift[data-name="Vélo"] input'), null, 'pas de case à cocher sur sa propre liste');
await snap(val, '4-ma-liste');

await thi.click('.brand');
await thi.click('.person:has-text("Valentin")');
await thi.click('[aria-label="Je réserve Vélo"]');
await thi.waitForSelector('.gift.taken[data-name="Vélo"]');
await val.waitForTimeout(500);
assert.equal(await val.$('.gift.taken[data-name="Vélo"]'), null, 'Valentin ne voit pas qu’on lui offre le vélo');
assert.ok(!(await val.textContent('.badge')).includes('3'), 'pas de notif pour son propre profil');

// Cadeau reçu : la coche de sa propre liste le range dans l'historique, d'où on peut le remettre
await val.click('.gift[data-name="Vélo"] [data-act=received]');
const givers = await val.$$eval('#sheet select[name=giver] option', (o) => o.map((x) => x.textContent));
assert.ok(givers.includes('Mamie Jo') && givers.includes('Richard') && !givers.includes('Valentin'), `membres des familles proposés, sauf soi (${givers})`);
await val.selectOption('#sheet select[name=giver]', '__autre');
await val.fill('#sheet input[name=from-custom]', 'Thibaut');
await val.selectOption('#sheet select[name=occasion]', 'Noël');
await val.click('#sheet >> text=Enregistrer');
await val.waitForSelector('.gift[data-name="Vélo"]', { state: 'detached' });
await val.waitForSelector('.hist-btn .badge:has-text("1")');
await val.click('.hist-btn');
await val.waitForSelector('#sheet .hist-title:has-text("Noël")');
await val.waitForSelector('#sheet .hist >> text=offert par Thibaut');
await val.click('#sheet [data-by=from]');
await val.waitForSelector('#sheet .hist-title:has-text("Thibaut")');
await snap(val, '8-historique');
val.once('dialog', (d) => d.accept());
await val.click('#sheet [data-act=unreceive]');
await val.waitForSelector('.gift[data-name="Vélo"]');
await val.waitForSelector('#sheet[open] >> text=Aucun cadeau reçu'); // l'historique se rouvre, vide
await val.click('#sheet >> text=Fermer');
await val.waitForFunction(() => !document.querySelector('#sheet').open);

// Familles : profil à cheval sur deux familles, filtre
await val.click('[aria-label="Familles et réglages"]');
await val.fill('[data-form=join] input', 'sapin1');
await val.click('[data-form=join] button');
await val.waitForSelector('.fam >> text=Belle-famille');
await val.click('.brand');
await val.click('.chip:has-text("Belle-famille")');
const names = await val.$$eval('.person b', (b) => b.map((x) => x.textContent));
assert.deepEqual(names.sort(), ['Ajouter', 'Léa', 'Mamie Jo'], 'le filtre ne montre que la belle-famille');
await snap(val, '5-filtre');

// Supprimer une famille créée par soi
await val.click('[aria-label="Familles et réglages"]');
await val.fill('[data-form=create] input', 'Famille test');
await val.click('[data-form=create] button');
await val.waitForSelector('.card:has-text("Famille test")');
val.once('dialog', (d) => d.accept());
await val.click('.card:has-text("Famille test") [data-act=del-family]');
await val.waitForSelector('.card:has-text("Famille test")', { state: 'detached' });

// Appui long sur une vignette : modification du cadeau
await val.click('[aria-label=Accueil]');
await val.click('.chip:has-text("Tout le monde")');
await val.click('.person:has-text("Richard")');
await val.waitForSelector('.gift[data-name="Livre Astérix"]');
await val.waitForTimeout(400);
const box = await val.locator('.gift[data-name="Livre Astérix"] .gift-link img').boundingBox();
await val.mouse.move(box.x + 5, box.y + 5); await val.mouse.down(); await val.waitForTimeout(700); await val.mouse.up();
await val.waitForSelector('#sheet h2:has-text("Modifier le cadeau")');
assert.equal(await val.inputValue('#sheet input[name=price]'), '12,5', 'le formulaire est prérempli');
await val.fill('#sheet input[name=price]', '13,90');
await val.click('#sheet >> text=Enregistrer');
await val.waitForSelector('.gift[data-name="Livre Astérix"] .price:has-text("13,90")');
assert.equal(val.url().includes('#/p/'), true, 'l’appui long n’a pas ouvert le lien d’achat');

// Liste de cadeaux collée depuis le menu ⋯ (consigne copiable pour Claude)
await val.click('[aria-label=Accueil]');
await val.click('.person:has-text("Mamie Jo")');
await val.click('[aria-label="Options du profil"]');
await val.click('#sheet [data-act=gift-list]');
await val.click('#sheet [data-copy-prompt]');
assert.ok((await val.evaluate(() => navigator.clipboard.readText())).includes('Mamie Jo'), 'la consigne copiée cite le membre');
await val.fill('#sheet textarea[name=list]', 'Écharpe en laine | 29,90 | https://www.fnac.com/echarpe | \n- Thé de Noël | 12 | | \nligne invalide');
await val.waitForSelector('#sheet .fetch-status:has-text("2 cadeaux reconnus")');
await val.click('#sheet >> text=Ajouter les 2 cadeaux');
await val.waitForSelector('.gift[data-name="Écharpe en laine"]');
await val.waitForSelector('.gift[data-name="Thé de Noël"]');

// Tri par prix, puis modification d'un membre depuis Familles (âge, prénom)
await val.click('[aria-label=Accueil]');
await val.click('.person:has-text("Richard")');
await val.selectOption('[data-sort]', 'price-asc');
assert.equal(await val.getAttribute('.gift', 'data-name'), 'Livre Astérix', 'le moins cher en premier');
await val.click('[aria-label="Familles et réglages"]');
await val.click('.members button:has-text("Richard")');
const t = new Date(), birth = `${String(t.getDate()).padStart(2, '0')}${String(t.getMonth() + 1).padStart(2, '0')}${t.getFullYear() - 9}`;
await val.fill('#sheet input[name=age]', '');
await val.type('#sheet input[name=birth]', birth); // saisie au clavier : les barres se placent seules
assert.match(await val.inputValue('#sheet input[name=birth]'), /^\d\d\/\d\d\/\d{4}$/);
await val.fill('#sheet input[name=name]', 'Richou');
await val.click('#sheet >> text=Enregistrer');
await val.click('.members a:has-text("Richou"), .members button:has-text("Richou")');
await val.click('#sheet >> text=Annuler');
await val.click('[aria-label=Accueil]');
await val.waitForSelector('.bdays .bday.today:has-text("Richou")'); // date tapée : anniversaire aujourd'hui
await val.waitForSelector('.bdays .bday:has-text("Mamie Jo")'); // dans 5 jours (jeu de démo)
await val.click('[data-act=toggle-bdays]'); // replier
assert.equal(await val.locator('.bdays .bday').count(), 0, 'anniversaires repliés');
await val.click('[data-act=toggle-bdays]');
await val.waitForSelector('.bdays .bday');
await val.click('.person:has-text("Richou")');
await val.waitForSelector('.phead small:has-text("9 ans")');
await val.selectOption('[data-sort]', 'added');
await snap(val, '6-tri-age');

// MJ : devenir MJ d'une famille sans créateur, puis décocher la réservation d'un autre
await val.click('[aria-label="Familles et réglages"]');
val.once('dialog', (d) => d.accept());
await val.click('.card:has-text("Famille Drouet") [data-act=claim]');
await val.waitForSelector('.card:has-text("Famille Drouet") >> text=MJ : toi');
await val.click('[aria-label=Accueil]');
await val.click('.person:has-text("Richou")');
const lego = '.gift[data-name="LEGO Batman"] input[data-reserve]';
await val.waitForSelector(lego);
assert.ok(await val.isEnabled(lego), 'le MJ peut décocher la réservation d’un autre');
val.once('dialog', (d) => d.accept());
await val.click(lego);
await val.waitForFunction((sel) => !document.querySelector(sel)?.checked, lego);

// Tutoriel : 8 étapes, navigation par boutons, retour à l'accueil à la fin (page neuve, comme un nouvel arrivant)
const tuto = await loginAs('Tuto');
await tuto.click('[aria-label=Tutoriel]');
await tuto.waitForSelector('.tuto-step');
assert.equal((await tuto.$$('.tuto-step')).length, 9, '9 étapes');
for (let i = 1; i < 9; i++) {
  await tuto.click('.tuto-next');
  await tuto.waitForFunction((k) => document.querySelectorAll('.tuto-dots span')[k]?.classList.contains('on'), i); // fin du défilement
}
assert.equal((await tuto.textContent('.tuto-next')).trim(), 'C’est parti !', 'dernière étape atteinte');
await snap(tuto, '7-tuto-fin');
await tuto.click('.tuto-next');
await tuto.waitForSelector('.people');
await tuto.close();

// Sauvegarde : export puis import par quelqu'un d'autre, sur un appareil vierge
await val.click('[aria-label="Familles et réglages"]');
const [download] = await Promise.all([val.waitForEvent('download'), val.click('[data-act=export]')]);
const backup = await download.path();
const fresh = await browser.newContext({ ...devices['iPhone 13'] });
await fresh.addInitScript(() => localStorage.setItem('giftmas-tuto', '1'));
await fresh.route('**/config.js', (r) => r.fulfill({ contentType: 'text/javascript', body: "export const SUPABASE_URL = ''; export const SUPABASE_ANON_KEY = ''; export const VAPID_PUBLIC_KEY = '';" }));
const imp = await fresh.newPage();
imp.on('pageerror', (e) => { throw e; });
await imp.goto(URL);
await imp.click('#switch');
await imp.fill('input[name=pseudo]', 'Restaurateur');
await imp.fill('input[name=family]', 'Vide');
await imp.click('text=Créer la famille');
await imp.waitForSelector('[data-import]', { state: 'attached' });
imp.once('dialog', (d) => d.accept());
await imp.setInputFiles('[data-import]', backup);
await imp.waitForSelector('#toast.show >> text=Import terminé');
await imp.click('[aria-label=Accueil]');
await imp.click('.person:has-text("Richou")');
await imp.waitForSelector('.gift[data-name="Astérix chez les Pictes"], .gift[data-name="Livre Astérix"]');
assert.ok((await imp.$$('.gift')).length >= 8, 'les cadeaux de Richou sont restaurés');
await imp.click('[aria-label="Familles et réglages"]');
await imp.waitForFunction(() => !document.querySelector('#toast').classList.contains('show')); // le message du 1er import est parti
imp.once('dialog', (d) => d.accept());
await imp.setInputFiles('[data-import]', backup);
await imp.waitForSelector('#toast.show >> text=0 famille(s), 0 membre(s), 0 cadeau(x)');
await fresh.close();

await browser.close();
console.log('smoke OK');
