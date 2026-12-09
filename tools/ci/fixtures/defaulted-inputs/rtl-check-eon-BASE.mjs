// The line that was wrong: aethongroup/eon web/rtl-check-eon.mjs at 149f628^.
import puppeteer from 'puppeteer-core';
const BASE = process.env.BASE || 'https://aethon-eon.pages.dev/';
await puppeteer.launch({ executablePath: '/opt/google/chrome/chrome' });
