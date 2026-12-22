// Static checks for the DARK PREMIUM BLACK theme (P3) of the cashier app. They read the stylesheet as text, so
// they prove the palette and the rules are consistent; they do not replace looking at the running app.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseCss, isPrint, rootTokens, resolveVars, colorsIn, parseColor, luminance, contrast, declOf, fontSizePx } from './helpers/css.mjs';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const css = await read('src/styles.css');
const indexHtml = await read('index.html');

const allRules = parseCss(css);
const tokens = rootTokens(allRules);
const tokenColor = (name) => {
  const value = resolveVars(`var(${name})`, tokens);
  const found = colorsIn(value)[0];
  assert.ok(found, `${name} resolves to a colour (got "${value}")`);
  return found.color;
};

const TEXT_TOKENS = ['--ink', '--ink-2', '--muted', '--faint', '--green-text', '--sand-text', '--red-text', '--blue-text', '--lavender-text'];
const SURFACE_TOKENS = ['--canvas', '--paper', '--raised', '--hover', '--soft-green', '--soft-sand', '--soft-red', '--soft-blue', '--soft-lavender'];
const SURFACE_ALIASES = ['--surface', '--art', '--bar', '--scrim'];
const ACCENT_FILLS = ['--green', '--green-dark', '--sand'];
const LINE_TOKENS = ['--line', '--line-hover', '--green-line', '--sand-line', '--red-line', '--focus'];

// Light "paper" that must stay light: the receipt preview inside the dialog.
const PAPER = /^\.receipt-(paper|center|dash|meta|line|total|change|thanks)/;
// The dark top bar and its contents carry light literal text colours.
const ON_BAR = /^\.(topbar|logo|status|outletpick|userpill|iconbtn)(\b|$)/;
// Mid-tone status dots that are meant to be bright on a dark surface.
const FILL_ALLOWED = /^\.(green|red|sync-dot)/;

const rules = allRules.filter((rule) => !isPrint(rule) && !rule.selectors.every((s) => PAPER.test(s)));
const printRules = allRules.filter(isPrint);
const missing = new Set();
const usedTokens = (value) => [...value.matchAll(/var\(\s*(--[\w-]+)/g)].map((m) => m[1]);

test('palette: every text token is readable (AA 4.5:1) on every surface token', () => {
  const failures = [];
  for (const text of TEXT_TOKENS) {
    for (const surface of SURFACE_TOKENS) {
      const ratio = contrast(tokenColor(text), tokenColor(surface));
      if (ratio < 4.5) failures.push(`${text} on ${surface} = ${ratio.toFixed(2)}`);
    }
  }
  assert.deepEqual(failures, []);
});

test('palette: accent fills carry white text and the focus ring is visible on every surface', () => {
  for (const fill of ['--green', '--green-dark']) {
    assert.ok(contrast(tokenColor('--on-accent'), tokenColor(fill)) >= 4.5, `white on ${fill}`);
  }
  for (const surface of ['--canvas', '--paper', '--raised', '--hover', '--bar']) {
    assert.ok(contrast(tokenColor('--focus'), tokenColor(surface)) >= 3, `focus ring on ${surface}`);
  }
});

test('palette: surfaces really are dark and ordered from canvas up to raised', () => {
  for (const name of [...SURFACE_TOKENS, '--bar']) assert.ok(luminance(tokenColor(name)) < 0.03, `${name} is a dark surface`);
  const order = ['--canvas', '--paper', '--raised', '--hover'].map((name) => luminance(tokenColor(name)));
  assert.deepEqual([...order].sort((a, b) => a - b), order, 'canvas < paper < raised < hover');
  assert.ok(luminance(tokenColor('--ink')) > 0.7, 'primary text is light');
});

test('theme is declared: color-scheme dark, canvas background, browser chrome colour', () => {
  const root = allRules.find((rule) => rule.selector === ':root');
  assert.equal(declOf(root, 'color-scheme')?.value, 'dark');
  assert.equal(declOf(root, 'background')?.value, 'var(--canvas)');
  assert.equal(declOf(root, 'color')?.value, 'var(--ink)');
  const meta = indexHtml.match(/<meta name="theme-color" content="(#[0-9a-fA-F]{6})"/);
  assert.ok(meta, 'theme-color meta exists');
  assert.equal(meta[1].toLowerCase(), tokens['--bar'].toLowerCase(), 'theme-color equals the top bar colour');
  assert.match(indexHtml, /<meta name="color-scheme" content="dark"/);
});

test('every var(--token) the stylesheet uses is defined', () => {
  for (const rule of allRules) for (const d of rule.decls) resolveVars(d.value, tokens, missing);
  assert.deepEqual([...missing], []);
});

test('text colours: only readable tokens; white only on accent fills; light literals only on the top bar', () => {
  const failures = [];
  const worstSurface = tokenColor('--hover'); // lightest dark surface a light literal could sit on
  for (const rule of rules) {
    const bg = declOf(rule, 'background', 'background-color');
    const onAccent = bg && /var\(--green(-dark)?\)/.test(bg.value);
    for (const d of rule.decls.filter((x) => ['color', 'fill', 'stroke'].includes(x.prop))) {
      if (/^(inherit|currentcolor|none|transparent|unset|initial)$/i.test(d.value)) continue;
      for (const token of usedTokens(d.value)) {
        if (![...TEXT_TOKENS, '--on-accent'].includes(token)) failures.push(`${rule.selector} { ${d.prop}: ${d.value} } uses ${token}`);
      }
      for (const { text, color } of colorsIn(d.value)) {
        const isWhite = color.r === 255 && color.g === 255 && color.b === 255;
        if (isWhite && (onAccent || rule.selectors.every((s) => ON_BAR.test(s)))) continue;
        if (rule.selectors.every((s) => ON_BAR.test(s))) {
          const ratio = Math.min(contrast(color, tokenColor('--bar')), contrast(color, worstSurface));
          if (ratio < 4.5) failures.push(`${rule.selector} text ${text} = ${ratio.toFixed(2)}`);
          continue;
        }
        failures.push(`${rule.selector} { ${d.prop}: ${text} } is a hard-coded colour outside the allowed places`);
      }
    }
  }
  assert.deepEqual(failures, []);
});

test('backgrounds: surfaces and fills come from tokens; no light surface survives outside the allow-list', () => {
  const failures = [];
  for (const rule of rules) {
    for (const d of rule.decls.filter((x) => ['background', 'background-color', 'background-image'].includes(x.prop))) {
      if (/^(none|transparent|inherit|initial|unset)$/i.test(d.value)) continue;
      for (const token of usedTokens(d.value)) {
        if (![...SURFACE_TOKENS, ...SURFACE_ALIASES, ...ACCENT_FILLS, ...LINE_TOKENS].includes(token)) failures.push(`${rule.selector} background uses ${token}`);
      }
      for (const { text, color } of colorsIn(d.value)) {
        if (color.a < 1) continue; // translucent overlay or glass
        if (luminance(color) <= 0.2) continue; // dark fill
        if (rule.selectors.every((s) => FILL_ALLOWED.test(s))) continue; // status dots
        failures.push(`${rule.selector} { ${d.prop}: ${text} } is a light surface`);
      }
    }
  }
  assert.deepEqual(failures, []);
});

test('borders and outlines: tokens, or dark/translucent literals; never a light hairline', () => {
  const failures = [];
  for (const rule of rules) {
    for (const d of rule.decls.filter((x) => /^(border(-(top|right|bottom|left))?(-color)?|outline(-color)?)$/.test(x.prop))) {
      for (const token of usedTokens(d.value)) {
        if (![...LINE_TOKENS, ...SURFACE_TOKENS, ...SURFACE_ALIASES, ...ACCENT_FILLS].includes(token)) failures.push(`${rule.selector} { ${d.prop}: ${d.value} } uses ${token}`);
      }
      for (const { text, color } of colorsIn(d.value)) {
        if (color.a < 1 || luminance(color) < 0.3) continue;
        failures.push(`${rule.selector} { ${d.prop}: ${text} } is a light border`);
      }
    }
  }
  assert.deepEqual(failures, []);
});

test('primary actions and the active filter keep a readable accent fill', () => {
  for (const selector of ['.primary', '.filter.active']) {
    const found = rules.filter((rule) => rule.selectors.includes(selector) && declOf(rule, 'background'));
    assert.ok(found.length > 0, `${selector} has a background`);
    for (const rule of found) assert.match(declOf(rule, 'background').value, /var\(--green(-dark)?\)/);
  }
});

test('receipt paper stays white with dark text, and print blocks never use dark-theme tokens', () => {
  const paper = allRules.find((rule) => rule.selectors.includes('.receipt-paper') && !isPrint(rule));
  assert.ok(paper, '.receipt-paper exists');
  const background = parseColor(declOf(paper, 'background').value);
  const text = parseColor(declOf(paper, 'color').value);
  assert.ok(luminance(background) > 0.9, 'receipt paper is white');
  assert.ok(contrast(text, background) >= 7, 'receipt text is readable on its paper');
  const failures = [];
  for (const rule of printRules) {
    for (const d of rule.decls.filter((x) => ['color', 'background', 'background-color'].includes(x.prop))) {
      if (/var\(--/.test(d.value)) failures.push(`${rule.selector} { ${d.prop}: ${d.value} } uses a dark-theme token in print`);
      for (const { text: literal, color } of colorsIn(d.value)) {
        if (d.prop === 'color' && luminance(color) > 0.2) failures.push(`print text ${literal} is too light`);
        if (d.prop !== 'color' && luminance(color) < 0.9) failures.push(`print background ${literal} is not white`);
      }
    }
  }
  assert.deepEqual(failures, []);
});

test('usability floor: no tiny text (11px, form fields 12px) and 30px quantity buttons', () => {
  const failures = [];
  for (const rule of rules) {
    const size = fontSizePx(rule);
    if (size === null || size === 0) continue;
    const strict = /\binput\b|\bselect\b|\btextarea\b/.test(rule.selector);
    const min = strict ? 12 : 11;
    if (size < min) failures.push(`${rule.selector} uses ${size}px (min ${min}px)`);
  }
  assert.deepEqual(failures, []);
  const stepper = [...rules].reverse().find((rule) => rule.selectors.includes('.stepper button') && declOf(rule, 'width'));
  assert.ok(parseFloat(declOf(stepper, 'width').value) >= 30 && parseFloat(declOf(stepper, 'height').value) >= 30, 'quantity buttons are at least 30px');
});

test('touch devices: inputs are 16px so iOS does not zoom; keyboard focus is visible everywhere', () => {
  assert.match(css, /@media\s*\(hover:\s*none\)\s*and\s*\(pointer:\s*coarse\)\s*\{[^}]*input,select,textarea\{font-size:16px!important\}/);
  assert.match(css, /\.search:focus-within\{[^}]*border-color:var\(--focus\)/);
  assert.match(css, /button:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible\{outline:3px solid var\(--focus\)/);
});

test('form fields have a dark base: raised fill, light text, readable placeholders (no browser-default grey boxes)', () => {
  const base = allRules.find((rule) => rule.selector === 'input,select,textarea' && declOf(rule, 'background-color'));
  assert.ok(base, 'base rule for form fields exists');
  assert.equal(declOf(base, 'background-color').value, 'var(--raised)');
  assert.equal(declOf(base, 'color').value, 'var(--ink)');
  const placeholder = allRules.find((rule) => rule.selector.includes('::placeholder'));
  assert.equal(declOf(placeholder, 'color').value, 'var(--faint)');
  assert.ok(contrast(tokenColor('--faint'), tokenColor('--raised')) >= 4.5, 'placeholder text is readable on a field');
  const search = allRules.find((rule) => rule.selector === '.search input' && declOf(rule, 'background'));
  assert.equal(declOf(search, 'background').value, 'transparent', 'the search box field blends into its bordered container');
});
