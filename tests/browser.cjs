const { chromium } = require('playwright-core');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const path = require('node:path');

// Append fixtures only to the intercepted module in this isolated browser.
const fixtures = `
window.fixture = {
  start() {
    chooseBrawler(2);
    chooseMap(1);
    startRound();
    nextWave();
  },
  overlap() {
    dropChest(hero.x, hero.z);
    dropChest(hero.x, hero.z);
    updateChests(0);
    return chests.length;
  },
  checkpoint() {
    takeCard(UPGRADES.find(u => u.id === 'split'));
    nextWave();
    show('paused');
  },
  restored() {
    return run.muts.has('split') && wave === 2 && brawlerIndex === 2 &&
      mapIndex === 1 && run.rerolls === 2 && run.banned.length === 1;
  },
  die() { hurtPlayer(99999, 'grunt'); },
  chestCost() {
    wave = 10;
    dropChest(hero.x, hero.z);
    updateChests(0);
    const half = !cardsOpen && chestCharge === 1;
    dropChest(hero.x, hero.z);
    updateChests(0);
    const full = cardsOpen && chestCharge === 0;
    chooseCard(0);
    const hp = hero.hp;
    hurtPlayer(100, 'grunt');
    return half && full && hero.hp === hp;
  },
  bosses() {
    wave = 9;
    nextWave();
    spawnEnemy('boss');
    spawnEnemy('boss');
    run.cardCount = 4;
    openCards();
    draw(0);
  },
  get secondChoice() { return run.owned.length === 1 && cardsOpen; },
  get playing() { return state === 'playing'; }
};
`;

async function check(browser, mobile) {
  const viewport = mobile ? { width: 667, height: 375 } : { width: 1280, height: 720 };
  const page = await browser.newPage({ viewport, hasTouch: mobile });
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  page.setDefaultTimeout(10000);
  await page.route('**/*', route => {
    const file = new URL(route.request().url()).pathname.slice(1);
    if (!/^game\/(?:[a-z]+\/)?[\w.-]+\.(js|css|html|svg)$/.test(file)) return route.abort();
    const local = path.join(__dirname, '..', file);
    if (file === 'game/main.js') {
      return route.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(local, 'utf8') + fixtures });
    }
    return route.fulfill({ path: local });
  });
  await page.goto('http://localhost/game/index.html#seed=123');
  assert.deepEqual(errors, []);
  await page.evaluate(() => window.fixture.start());
  await page.waitForSelector('#ammoDeck.show');
  const deck = await page.locator('#ammoDeck').boundingBox();
  if (mobile) assert(deck.width < 100 && deck.height < 32);
  assert.equal(await page.evaluate(() => window.fixture.overlap()), 2);
  const old = await page.locator('.pick h2').allTextContents();
  await page.click('#reroll');
  assert((await page.locator('.pick h2').allTextContents()).every(name => !old.includes(name)));
  await page.click('#banish');
  await page.click('.pick');
  await page.click('.pick');
  await page.waitForFunction(() => window.fixture.secondChoice);
  await page.click('.pick');
  await page.evaluate(() => window.fixture.checkpoint());
  await page.reload();
  await page.click('#continueRun');
  assert(await page.evaluate(() => window.fixture.restored()));
  await page.keyboard.down('Tab');
  assert(await page.isVisible('#stats'));
  await page.keyboard.up('Tab');
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.click('[data-act=resume]');
  await page.evaluate(() => window.fixture.die());
  assert.match(await page.textContent('#recap'), /GRUNT/);
  await page.keyboard.press('r');
  await page.waitForFunction(() => window.fixture.playing);
  assert(await page.evaluate(() => window.fixture.chestCost()));
  await page.evaluate(() => window.fixture.bosses());
  assert.match(await page.textContent('#bossName'), /2/);
  const cards = await page.locator('#cards > div').boundingBox();
  assert(cards.x >= 0 && cards.x + cards.width <= viewport.width);
  assert(cards.y >= 0 && cards.y + cards.height <= viewport.height);
  assert.deepEqual(errors, []);
  console.log(mobile ? 'Mobile passed' : 'Desktop passed');
  await page.close();
}

async function main() {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  try {
    await check(browser, false);
    await check(browser, true);
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
