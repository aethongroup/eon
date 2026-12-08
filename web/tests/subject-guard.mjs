/* Before a gate writes a picture, it has to know what it is photographing.
 *
 * A gate on EON took its portrait screenshot twelve seconds after start and the file showed the phone's
 * home screen: launcher, date widget, dock. Every check that read that file measured the launcher, and the
 * "592 px at the top are not the app" finding was the wallpaper's edge. The app was alive the whole time.
 * A gate that returns a picture of something else is worse than a gate that fails, because the picture
 * gets quoted for hours.
 *
 * So: assert the subject first (origin, title, and a known element of the app that is actually visible),
 * then capture. If the subject is wrong, throw and write nothing.
 */
import fs from 'node:fs';

export async function assertSubject(page, subject) {
  const { origin, title, selector, text, label } = subject;
  const seen = await page.evaluate((sel) => {
    const el = sel ? document.querySelector(sel) : null;
    let box = null;
    if (el) { const r = el.getBoundingClientRect(); box = { w: Math.round(r.width), h: Math.round(r.height), top: Math.round(r.top) }; }
    return { url: location.href, origin: location.origin, title: document.title, ready: document.readyState,
      el: el ? { text: (el.innerText || '').slice(0, 200), box } : null };
  }, selector || null);
  const bad = [];
  if (origin && seen.origin !== origin) bad.push(`origin is ${seen.origin}, expected ${origin}`);
  if (title && !(title instanceof RegExp ? title.test(seen.title) : seen.title === title)) bad.push(`title is "${seen.title}", expected ${title}`);
  if (!seen.title) bad.push('the document has no title, so it cannot be identified');
  if (selector) {
    if (!seen.el) bad.push(`the app's known element ${selector} is not in the document`);
    else if (!seen.el.box || seen.el.box.w < 1 || seen.el.box.h < 1) bad.push(`${selector} is present but has no box, so it is not on screen`);
    else if (text && !(text instanceof RegExp ? text.test(seen.el.text) : seen.el.text.includes(text))) bad.push(`${selector} says "${seen.el.text.slice(0, 60)}", expected to contain ${text}`);
  }
  if (bad.length) {
    const e = new Error(`wrong subject${label ? ' for ' + label : ''}: ${bad.join('; ')} (at ${seen.url})`);
    e.wrongSubject = true;
    throw e;
  }
  return seen;
}

/* Capture only after the subject is proven, and prove the file is not a single flat colour: a capture of a
   blank window or a foreign screen is exactly the case this exists for. */
export async function shoot(page, file, subject, opts = {}) {
  await assertSubject(page, subject);
  await page.screenshot({ path: file, ...opts });
  const { execFileSync } = await import('node:child_process');
  const colours = Number(execFileSync('python3', ['-c', `
from PIL import Image
im=Image.open(${JSON.stringify(file)}).convert('RGB').resize((80,80))
print(len(set(im.getdata())))`], { encoding: 'utf8' }).trim());
  if (colours < 8) {
    try { fs.unlinkSync(file); } catch (e) {}
    throw new Error(`capture is a flat image (${colours} colours), so it is not the app: ${file} was deleted rather than quoted`);
  }
  return { file, colours };
}
