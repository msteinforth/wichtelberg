// Echter Browser-Test: Formulare abschicken (fängt z. B. Origin-/Referrer-Probleme, die Unit-Tests nicht sehen).
// Aufruf: BASE=http://127.0.0.1:8088 ROUND=de node tests/browser/forms.js   (benötigt Playwright; Runde muss offen sein)
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:8080';
const ROUND = process.env.ROUND || 'de';
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage();
  const email = `browsertest${Date.now()}@example.org`;
  await p.goto(`${BASE}/${ROUND}`);
  if (await p.locator('select[name=country]').count()) await p.selectOption('select[name=country]', { index: 1 });
  await p.fill('input[name=email]', email);
  for (const [n, v] of [['first_name', 'Anna'], ['last_name', 'Test'], ['street', 'Hauptstraße'], ['house_number', '1'], ['postal_code', ROUND === 'de' || ROUND === 'it' ? '50667' : '1010'], ['city', 'Köln']]) {
    await p.fill(`input[name=${n}]`, v);
  }
  await p.check('input[name=adult]');
  await p.check('input[name=consent]');
  await p.click('form.card button');
  await p.waitForLoadState();
  const h1 = (await p.locator('h1').first().textContent()).trim();
  await b.close();
  if (h1 !== 'Fast geschafft!') {
    console.error(`FEHLER: Anmeldung ergab "${h1}"`);
    process.exit(1);
  }
  console.log('ok      Browser: Anmeldeformular absenden');
})();
