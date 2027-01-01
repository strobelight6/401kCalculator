'use strict';
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
    LIMITS,
    ageBrackets,
    toNonNegative,
    computeContribution,
    computeScenario,
    estimateRemainingPeriods,
    formatDollars,
} = require('../calculator.js');

const near = (actual, expected, tol = 0.01, msg = '') =>
    assert.ok(Math.abs(actual - expected) <= tol, `${msg} expected ~${expected}, got ${actual}`);

// Deterministic PRNG for property tests (mulberry32).
function rng(seed) {
    return function () {
        seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

describe('LIMITS (2027, IRS IR-2026-136)', () => {
    test('uses the published 2027 figures', () => {
        assert.equal(LIMITS.year, 2027);
        assert.equal(LIMITS.base, 25500);
        assert.equal(LIMITS.catchUp, 8500);
        assert.equal(LIMITS.superCatchUp, 11750);
    });

    test('is frozen so it cannot be mutated at runtime', () => {
        assert.ok(Object.isFrozen(LIMITS));
    });
});

describe('ageBrackets', () => {
    const byId = Object.fromEntries(ageBrackets(LIMITS).map((b) => [b.id, b.goal]));

    test('under 50 gets the base limit only', () => assert.equal(byId.under50, 25500));
    test('50–59 gets base plus standard catch-up', () => assert.equal(byId['50to59'], 34000));
    test('60–63 gets base plus the higher catch-up, not both', () => assert.equal(byId['60to63'], 37250));
    test('64+ reverts to the standard catch-up', () => assert.equal(byId['64plus'], 34000));

    test('ids are unique', () => {
        const ids = ageBrackets(LIMITS).map((b) => b.id);
        assert.equal(new Set(ids).size, ids.length);
    });

    test('derives goals from whatever limits are passed in', () => {
        const goals = ageBrackets({ base: 1, catchUp: 2, superCatchUp: 3 }).map((b) => b.goal);
        assert.deepEqual(goals, [1, 3, 4, 3]);
    });
});

describe('index.html stays in sync with LIMITS', () => {
    const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

    test('every bracket has an <option> with a matching static label', () => {
        for (const b of ageBrackets(LIMITS)) {
            const re = new RegExp(`<option value="${b.id}">[^<]*\\(\\${formatDollars(b.goal)}\\)</option>`);
            assert.match(html, re, `option for ${b.id}`);
        }
    });

    test('title and heading name the tax year', () => {
        assert.match(html, new RegExp(`<title>${LIMITS.year} 401k`));
        assert.match(html, new RegExp(`<h1[^>]*>${LIMITS.year} 401\\(k\\) Pacer</h1>`));
    });

    test('no leftover 2026 limit amounts', () => {
        for (const stale of ['24,500', '32,500', '35,750']) {
            assert.ok(!html.includes(stale), `found stale amount ${stale}`);
        }
    });

    test('links to terms and privacy pages that exist', () => {
        for (const page of ['terms.html', 'privacy.html']) {
            assert.ok(html.includes(`href="${page}"`), `links ${page}`);
            assert.ok(fs.existsSync(path.join(__dirname, '..', page)), `${page} exists`);
        }
    });

    test('ad slot is hidden (privacy policy says no ads)', () => {
        assert.match(html, /<div id="adSlot"[^>]*\shidden[\s>]/);
    });

    test('every form control has an associated label', () => {
        const ids = [...html.matchAll(/<(?:input|select)[^>]*id="([^"]+)"/g)].map((m) => m[1]);
        assert.ok(ids.length >= 7);
        for (const id of ids) assert.ok(html.includes(`for="${id}"`), `label for ${id}`);
    });
});

describe('styles.css', () => {
    const css = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');

    // Tailwind's CDN injects its preflight (`select { padding: 0; font-size: 100% }`)
    // after styles.css, so a bare `select` selector loses. Needs extra specificity.
    test('form-control rule targets select with enough specificity to beat Tailwind preflight', () => {
        assert.match(css, /select:not\(\[multiple\]\)\s*\{|select:not\(\[multiple\]\)\s*,|,\s*select:not\(\[multiple\]\)\s*\{/);
        assert.doesNotMatch(css, /(^|,)\s*select\s*[{,]/m);
    });
});

describe('toNonNegative', () => {
    test('parses numeric strings', () => assert.equal(toNonNegative('1234.5'), 1234.5));
    test('passes through numbers', () => assert.equal(toNonNegative(7), 7));
    test('zero is kept, not replaced by fallback', () => assert.equal(toNonNegative('0', 26), 0));
    test('empty string becomes fallback', () => assert.equal(toNonNegative('', 26), 26));
    test('whitespace becomes fallback', () => assert.equal(toNonNegative('   ', 5), 5));
    test('negative becomes default fallback 0', () => assert.equal(toNonNegative('-100'), 0));
    test('NaN becomes fallback', () => assert.equal(toNonNegative(NaN, 3), 3));
    test('Infinity becomes fallback', () => assert.equal(toNonNegative(Infinity), 0));
    test('non-numeric text becomes fallback', () => assert.equal(toNonNegative('abc', 1), 1));
    test('undefined becomes fallback', () => assert.equal(toNonNegative(undefined), 0));
});

describe('computeContribution', () => {
    test('typical case — no YTD, full year remaining', () => {
        const r = computeContribution(100000, 0, 25500, 26, 26);
        near(r.requiredPercent, 25.5);
        near(r.perCheck, 980.77);
        assert.equal(r.remainingAmount, 25500);
        near(r.remainingGrossPay, 100000);
    });

    test('partial YTD with fewer periods remaining', () => {
        const r = computeContribution(100000, 5000, 25500, 26, 20);
        assert.equal(r.remainingAmount, 20500);
        near(r.perCheck, 1025);
        near(r.requiredPercent, (20500 / ((100000 / 26) * 20)) * 100);
    });

    test('goal already met returns zero rate and zero per-check', () => {
        const r = computeContribution(100000, 25500, 25500, 26, 10);
        assert.equal(r.requiredPercent, 0);
        assert.equal(r.perCheck, 0);
        assert.equal(r.remainingAmount, 0);
    });

    test('goal exceeded returns zero rate and negative remaining', () => {
        const r = computeContribution(100000, 30000, 25500, 26, 10);
        assert.equal(r.requiredPercent, 0);
        assert.equal(r.perCheck, 0);
        assert.equal(r.remainingAmount, -4500);
    });

    test('required percent over 100 when salary too low', () => {
        const r = computeContribution(30000, 0, 25500, 26, 5);
        assert.ok(r.requiredPercent > 100);
    });

    test('zero salary returns zeros', () => {
        const r = computeContribution(0, 0, 25500, 26, 26);
        assert.deepEqual(r, { requiredPercent: 0, perCheck: 0, remainingAmount: 25500, remainingGrossPay: 0 });
    });

    test('single period remaining puts the whole balance on one check', () => {
        const r = computeContribution(100000, 20000, 25500, 26, 1);
        assert.equal(r.perCheck, 5500);
        near(r.requiredPercent, (5500 / (100000 / 26)) * 100, 0.001);
    });

    test('zero total periods does not divide by zero', () => {
        const r = computeContribution(100000, 0, 25500, 0, 10);
        assert.equal(r.requiredPercent, 0);
        assert.equal(r.perCheck, 0);
        assert.ok(Number.isFinite(r.remainingGrossPay));
    });

    test('zero remaining periods does not return Infinity', () => {
        const r = computeContribution(100000, 0, 25500, 26, 0);
        assert.equal(r.perCheck, 0);
        assert.equal(r.requiredPercent, 0);
    });

    test('negative periods treated as invalid', () => {
        const r = computeContribution(100000, 0, 25500, -26, -3);
        assert.equal(r.perCheck, 0);
    });

    test('NaN inputs treated as invalid', () => {
        const r = computeContribution(NaN, 0, 25500, 26, 26);
        assert.equal(r.perCheck, 0);
        assert.equal(r.remainingGrossPay, 0);
    });

    test('remaining periods greater than total is capped at total', () => {
        const capped = computeContribution(100000, 0, 25500, 26, 40);
        const full = computeContribution(100000, 0, 25500, 26, 26);
        assert.deepEqual(capped, full);
    });

    test('is pure — same inputs give same outputs', () => {
        assert.deepEqual(computeContribution(80000, 100, 34000, 24, 12), computeContribution(80000, 100, 34000, 24, 12));
    });

    test('property: per-check × periods equals remaining amount, and the rate reaches the goal', () => {
        const rand = rng(42);
        for (let i = 0; i < 1000; i++) {
            const salary = 1000 + rand() * 500000;
            const goal = [25500, 34000, 37250][Math.floor(rand() * 3)];
            const ytd = rand() * goal * 0.99;
            const total = [12, 24, 26, 52][Math.floor(rand() * 4)];
            const remaining = 1 + Math.floor(rand() * total);
            const r = computeContribution(salary, ytd, goal, total, remaining);
            near(r.perCheck * remaining, goal - ytd, 1e-6, 'perCheck×periods');
            const s = computeScenario(r.requiredPercent, r.remainingGrossPay, ytd, goal);
            near(s.diff, 0, 1e-6, 'scenario at required rate');
        }
    });
});

describe('computeScenario', () => {
    test('surplus when rate exceeds need', () => {
        const r = computeScenario(50, 50000, 5000, 25500);
        near(r.totalYearEnd, 30000);
        near(r.diff, 4500);
    });

    test('shortfall when rate too low', () => {
        const r = computeScenario(10, 50000, 0, 25500);
        near(r.totalYearEnd, 5000);
        near(r.diff, -20500);
    });

    test('exactly meets goal', () => {
        const r = computeScenario(100, 25500, 0, 25500);
        near(r.diff, 0, 0.001);
    });

    test('0% rate leaves total equal to YTD', () => {
        const r = computeScenario(0, 50000, 10000, 25500);
        assert.equal(r.totalYearEnd, 10000);
        assert.equal(r.diff, -15500);
    });

    test('zero remaining gross pay leaves total equal to YTD at any rate', () => {
        assert.equal(computeScenario(100, 0, 1234, 25500).totalYearEnd, 1234);
    });
});

describe('estimateRemainingPeriods', () => {
    test('mid-year biweekly returns ~13', () => {
        const r = estimateRemainingPeriods(new Date(2027, 6, 1), 26);
        assert.ok(r >= 12 && r <= 14, `got ${r}`);
    });

    test('Dec 31 returns minimum of 1', () => {
        assert.equal(estimateRemainingPeriods(new Date(2027, 11, 31), 26), 1);
    });

    test('Dec 30 returns 1', () => {
        assert.equal(estimateRemainingPeriods(new Date(2027, 11, 30), 26), 1);
    });

    test('Jan 1 returns close to a full year, never more than total', () => {
        const r = estimateRemainingPeriods(new Date(2027, 0, 1), 26);
        assert.ok(r >= 25 && r <= 26, `got ${r}`);
    });

    test('monthly pay mid-year returns ~6', () => {
        const r = estimateRemainingPeriods(new Date(2027, 6, 1), 12);
        assert.ok(r >= 5 && r <= 7, `got ${r}`);
    });

    test('weekly pay never exceeds 52', () => {
        assert.ok(estimateRemainingPeriods(new Date(2027, 0, 1), 52) <= 52);
    });

    test('leap year Feb 29 gives a valid count', () => {
        const r = estimateRemainingPeriods(new Date(2028, 1, 29), 26, 2028);
        assert.ok(r >= 21 && r <= 23, `got ${r}`);
    });

    test('date before the tax year returns all periods', () => {
        assert.equal(estimateRemainingPeriods(new Date(2026, 11, 20), 26, 2027), 26);
    });

    test('date after the tax year returns 1', () => {
        assert.equal(estimateRemainingPeriods(new Date(2028, 2, 1), 26, 2027), 1);
    });

    test('zero or invalid total periods returns 1', () => {
        assert.equal(estimateRemainingPeriods(new Date(2027, 6, 1), 0), 1);
        assert.equal(estimateRemainingPeriods(new Date(2027, 6, 1), NaN), 1);
    });

    test('result is always within 1..total', () => {
        const rand = rng(7);
        for (let i = 0; i < 500; i++) {
            const d = new Date(2027, 0, 1 + Math.floor(rand() * 365));
            const total = [12, 24, 26, 52][Math.floor(rand() * 4)];
            const r = estimateRemainingPeriods(d, total, 2027);
            assert.ok(r >= 1 && r <= total && Number.isInteger(r), `${d.toISOString()} ${total} -> ${r}`);
        }
    });
});

describe('formatDollars', () => {
    test('whole dollars with thousands separators', () => assert.equal(formatDollars(25500), '$25,500'));
    test('two decimals when asked', () => assert.equal(formatDollars(980.769, 2), '$980.77'));
    test('zero', () => assert.equal(formatDollars(0), '$0'));
    test('rounds to whole dollars by default', () => assert.equal(formatDollars(1234.6), '$1,235'));
});

describe('Cloudflare deploy config', () => {
    const root = path.join(__dirname, '..');
    const jsonc = fs.readFileSync(path.join(root, 'wrangler.jsonc'), 'utf8');
    const config = JSON.parse(jsonc.replace(/^\s*\/\/.*$/gm, ''));
    const ignore = fs.readFileSync(path.join(root, '.assetsignore'), 'utf8')
        .split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));

    test('names the existing Worker so builds deploy to it', () => {
        assert.equal(config.name, '401kcalculator');
    });

    test('declares an assets directory (no Worker script needed)', () => {
        assert.equal(config.assets.directory, '.');
        assert.equal(config.main, undefined);
        assert.match(config.compatibility_date, /^\d{4}-\d{2}-\d{2}$/);
    });

    test('assets directory contains the site entry point', () => {
        assert.ok(fs.existsSync(path.join(root, config.assets.directory, 'index.html')));
    });

    test('repo internals are not published', () => {
        for (const p of ['.git', 'tests', '*.log', 'wrangler.jsonc', '.assetsignore', '.env*', '.dev.vars*']) {
            assert.ok(ignore.includes(p), `.assetsignore should list ${p}`);
        }
    });

    test('site pages and scripts are not ignored', () => {
        for (const f of ['index.html', 'terms.html', 'privacy.html', 'app.js', 'calculator.js', 'styles.css']) {
            assert.ok(!ignore.includes(f), `${f} must be served`);
        }
    });
});
