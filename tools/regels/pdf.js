// node pdf.js <sitemap> <id> <id> ... : maakt <site>/<id>.pdf van tools/regels/build/<id>.html
const { chromium } = require('playwright'); const path = require('path');
(async () => {
  const [site, ...ids] = process.argv.slice(2); const b = await chromium.launch(); const p = await b.newPage();
  for (const id of ids) {
    await p.goto('file://' + path.join(__dirname, 'build', id + '.html')); await p.evaluate(() => document.fonts.ready);
    await p.pdf({ path: path.join(site, id + '.pdf'), preferCSSPageSize: true, printBackground: true });
  }
  await b.close();
})();
