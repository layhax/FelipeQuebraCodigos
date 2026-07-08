const puppeteer = require('puppeteer-extra');
const StealthPlugin = require('puppeteer-extra-plugin-stealth');
const fs = require('fs');
require('dotenv').config();

puppeteer.use(StealthPlugin());

function getExecutablePath() {
  const candidates = [
    process.env.PUPPETEER_EXECUTABLE_PATH,
    process.env.CHROME_PATH,
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
  ].filter(Boolean);

  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) return candidate;
    } catch (_) {}
  }

  return undefined;
}

async function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function postReport({ categoryUrl, title, content, tags = [], attachments = [] }) {
  const REQUIRED_FORUM_VARS = ['FORUM_USERNAME', 'FORUM_PASSWORD'];
  const missingVars = REQUIRED_FORUM_VARS.filter((key) => !process.env[key] || process.env[key].trim() === '');
  if (missingVars.length > 0) {
    throw new Error(
      `Missing or empty required environment variable(s): ${missingVars.join(', ')}. ` +
      'Cannot authenticate with the forum without valid credentials.'
    );
  }

  const executablePath = getExecutablePath();
  console.log('[Puppeteer] Chromium usado:', executablePath || 'padrão do Puppeteer');
  console.log('[Puppeteer] DBUS_SESSION_BUS_ADDRESS:', process.env.DBUS_SESSION_BUS_ADDRESS || 'não definido');

  const browser = await puppeteer.launch({
    headless: true,
    executablePath,
    dumpio: false,
    timeout: 60000,
    ignoreHTTPSErrors: true,
    env: {
      ...process.env,
      NO_AT_BRIDGE: '1',
    },
    args: [
      '--headless=new',
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
      '--disable-software-rasterizer',
      '--disable-extensions',
      '--disable-background-networking',
      '--disable-default-apps',
      '--disable-sync',
      '--disable-translate',
      '--disable-notifications',
      '--disable-popup-blocking',
      '--disable-crash-reporter',
      '--disable-in-process-stack-traces',
      '--disable-features=TranslateUI,MediaRouter,OptimizationHints,AutofillServerCommunication',
      '--disable-component-update',
      '--disable-domain-reliability',
      '--disable-client-side-phishing-detection',
      '--metrics-recording-only',
      '--mute-audio',
      '--no-first-run',
      '--no-default-browser-check',
      '--no-zygote',
      '--proxy-server=direct://',
      '--proxy-bypass-list=*',
      '--password-store=basic',
      '--use-mock-keychain',
      '--remote-debugging-port=0',
      `--user-data-dir=/tmp/chromium-profile-${Date.now()}`,
    ],
  });

  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(60000);
    page.setDefaultNavigationTimeout(120000);

    await page.goto('https://forum.mush.com.br/login', {
      waitUntil: 'domcontentloaded',
      timeout: 120000,
    });

    const pageText = await page.evaluate(() => document.body.innerText || '').catch(() => '');
    if (/verifica/i.test(pageText) && /seguran/i.test(pageText)) {
      throw new Error('O Cloudflare/verificação de segurança bloqueou a automação do fórum.');
    }

    await page.waitForSelector('input[name="username"], input[name="email"], input[type="text"]', { timeout: 60000 });
    const userSelector = (await page.$('input[name="username"]')) ? 'input[name="username"]'
      : ((await page.$('input[name="email"]')) ? 'input[name="email"]' : 'input[type="text"]');
    const passSelector = (await page.$('input[name="password"]')) ? 'input[name="password"]' : 'input[type="password"]';

    await page.type(userSelector, process.env.FORUM_USERNAME);
    await page.type(passSelector, process.env.FORUM_PASSWORD);

    await Promise.all([
      page.click('button[type="submit"], button.btn-primary'),
      page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 120000 }).catch(() => null),
    ]);

    await page.goto(categoryUrl, { waitUntil: 'domcontentloaded', timeout: 120000 });

    const pageText2 = await page.evaluate(() => document.body.innerText || '').catch(() => '');
    if (/verifica/i.test(pageText2) && /seguran/i.test(pageText2)) {
      throw new Error('O Cloudflare/verificação de segurança bloqueou a automação do fórum.');
    }

    await page.waitForSelector('button[component="header/newtopic"], a[href*="composer"], button[title*="Tópico" i]', { timeout: 60000 });
    await page.click('button[component="header/newtopic"], a[href*="composer"], button[title*="Tópico" i]');

    await page.waitForSelector('input[name="title"], textarea[name="content"], textarea', {
      visible: true,
      timeout: 60000,
    });

    const titleSelector = (await page.$('input[name="title"]'))
      ? 'input[name="title"]'
      : 'input[placeholder*="título" i]';
    const contentSelector = (await page.$('textarea[name="content"]'))
      ? 'textarea[name="content"]'
      : 'textarea';

    await page.type(titleSelector, title);
    await page.type(contentSelector, content);

    if (tags && tags.length) {
      const tagInput = await page.$('.bootstrap-tagsinput input, input[placeholder*="tags" i]');
      if (tagInput) {
        for (const tag of tags) {
          await tagInput.type(tag);
          await page.keyboard.press('Enter');
        }
      }
    }

    for (const filePath of attachments) {
      if (!fs.existsSync(filePath)) continue;

      const uploadButton = await page.$('button[data-action="upload"], button[component="composer/upload"]');
      if (!uploadButton) continue;

      const [fileChooser] = await Promise.all([
        page.waitForFileChooser({ timeout: 30000 }),
        uploadButton.click(),
      ]);
      await fileChooser.accept([filePath]);
      await wait(5000);
    }

    await Promise.all([
      page.click('button[class*="publish"], button[type="submit"], button[component="composer/submit"]'),
      page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 120000 }).catch(() => null),
    ]);

    return page.url();
  } finally {
    await browser.close().catch(() => {});
  }
}

module.exports = { postReport };
