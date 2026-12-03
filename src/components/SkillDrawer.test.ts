import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it } from 'vitest';
import { BALANCE } from '../engine/config';
import { CHARACTERS } from '../engine/data/characters';
import { PrefsProvider, charQuote, skillDescription, type Lang } from '../i18n';
import SkillDrawer from './SkillDrawer';

// Rendered with React's server renderer (no browser DOM in tests). The language comes from localStorage.
const mem = new Map<string, string>();
Object.assign(globalThis, {
  localStorage: {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, String(v)),
    removeItem: (k: string) => void mem.delete(k),
  },
});
beforeEach(() => mem.clear());

/** The per-skill taglines that used to be shown under the tags (removed). They must never be rendered again. */
const OLD_TAGLINES: string[] = [
  "You'll never walk alone — but you will get hit by a flaming ball.",
  "Read the patch notes. Picked the meta.",
  "Hala Madrid y nada más.",
  "Seatbelts optional. Getaway mandatory.",
  "Get over here — ROV style.",
  "OHMYGOD. Do you smell what Joey is shaking?",
  "One tap. Operator diff.",
  "You can't ban what you can't see.",
  "Liquid courage, neat.",
  "Day 9 without a shower. The arena itself is concerned.",
  "Some assembly required.",
  "Oof-proof engineering.",
  "Flash flood warning in effect for: your location.",
  "Turn it up to eleven.",
  "Roll for initiative. The Whispered One is watching.",
  "You’ll never walk alone — แต่โดนลูกบอลไฟแน่นอน",
  "อ่านแพตช์โน้ตมาแล้ว เลือกเมต้าเป๊ะ",
  "Hala Madrid y nada más",
  "คาดเข็มขัดหรือไม่ก็ได้ แต่ต้องหนีให้ทัน",
  "มานี่เลย — สไตล์ ROV",
  "OHMYGOD ได้กลิ่นเชคที่ Joey เขย่าไหม",
  "วันแท็ป Operator diff",
  "แบนสิ่งที่มองไม่เห็นไม่ได้หรอก",
  "ความกล้าแบบเพียว ๆ ไม่ผสม",
  "วันที่ 9 ที่ไม่ได้อาบน้ำ ขนาดสนามยังเป็นห่วง",
  "ต้องประกอบเองนิดหน่อย",
  "วิศวกรรมกันอู๊ฟ",
  "ประกาศเตือนน้ำท่วมฉับพลันในพื้นที่ของคุณ",
  "เปิดดังสุดที่ 11",
  "ทอยหาลำดับเริ่มได้เลย Vecna กำลังจับตาดูอยู่"
];

const decode = (html: string) =>
  html.replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');

function renderDrawer(id: string, lang: Lang): string {
  localStorage.setItem('kk-lang', lang);
  const c = CHARACTERS.find((x) => x.id === id)!;
  return decode(renderToStaticMarkup(createElement(PrefsProvider, null, createElement(SkillDrawer, { c, onClose: () => undefined }))));
}

describe('skill drawer profile', () => {
  it.each(CHARACTERS.flatMap((c) => (['en', 'th'] as const).map((lang) => [c.id, lang] as const)))(
    '%s (%s): shows exactly one profile quote and no old tagline',
    (id, lang) => {
      const html = renderDrawer(id, lang);
      const quote = charQuote(id, lang);
      expect(quote.length).toBeGreaterThan(0);
      expect(charQuote(id, lang === 'en' ? 'th' : 'en').length).toBeGreaterThan(0); // both quotes exist
      expect(html).toContain(`<blockquote class="profile-quote ">“${quote}”</blockquote>`);
      expect(html.match(/profile-quote/g)).toHaveLength(1);
      expect(html).not.toMatch(/class="flavor"/);
      for (const old of OLD_TAGLINES) expect(html, `old tagline rendered: ${old}`).not.toContain(old);
    },
  );

  it.each(['en', 'th'] as const)('No Shower Shot (%s) says it hits up to maxTargets, not everyone', (lang) => {
    const n = String(BALANCE.skills.toxic.maxTargets);
    const mokun = renderDrawer('mokun', lang);
    const desc = skillDescription('toxic', lang);
    expect(desc).toContain(n);
    expect(mokun).toContain(desc);
    expect(mokun).toContain(lang === 'en' ? `up to ${n} others in the zone` : `สุ่มโดนสูงสุด ${n} คน`);
    for (const wrong of ['EVERYONE', 'everyone in the zone', 'ทุกคนในโซน']) expect(mokun, wrong).not.toContain(wrong);
    // the uncapped area skills still say everyone
    expect(renderDrawer('jonathan', lang)).toContain(lang === 'en' ? 'everyone in the zone except the user' : 'ทุกคนในโซนยกเว้นผู้ใช้');
  });

  it('the old tagline list covers all 15 characters in both languages', () => {
    expect(OLD_TAGLINES).toHaveLength(CHARACTERS.length * 2);
  });
});
