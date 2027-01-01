// ---------------------------------------------------------------------------
// Pure calculation functions — no DOM dependencies, fully unit-testable.
// DOM wiring lives in app.js.
// ---------------------------------------------------------------------------

/**
 * IRS elective deferral limits for the tax year this site targets.
 * Source: IRS news release IR-2026-136 (Nov. 12, 2026) / Notice 2026-66.
 * Update these numbers (and nothing else) each year.
 */
const LIMITS = Object.freeze({
    year: 2027,
    base: 25500,          // 402(g) elective deferral limit
    catchUp: 8500,        // age 50+ catch-up
    superCatchUp: 11750,  // age 60–63 catch-up (SECURE 2.0), replaces catchUp
    sourceUrl: 'https://www.irs.gov/newsroom/401k-limit-increases-to-25500-for-2027-ira-limit-remains-7500',
});

/**
 * Age brackets offered in the dropdown. Age is the age the participant
 * attains by December 31 of the tax year.
 *
 * @param {{ base: number, catchUp: number, superCatchUp: number }} limits
 * @returns {Array<{ id: string, label: string, goal: number }>}
 */
function ageBrackets(limits) {
    return [
        { id: 'under50', label: 'Under 50', goal: limits.base },
        { id: '50to59', label: '50 – 59', goal: limits.base + limits.catchUp },
        { id: '60to63', label: '60 – 63', goal: limits.base + limits.superCatchUp },
        { id: '64plus', label: '64+', goal: limits.base + limits.catchUp },
    ];
}

/**
 * Parse user input into a finite, non-negative number. Anything else
 * (empty, NaN, Infinity, negative) becomes `fallback`.
 *
 * @param {string|number} value
 * @param {number} [fallback=0]
 * @returns {number}
 */
function toNonNegative(value, fallback) {
    const fb = fallback === undefined ? 0 : fallback;
    const n = typeof value === 'number' ? value : parseFloat(value);
    return Number.isFinite(n) && n >= 0 ? n : fb;
}

/**
 * Compute the required contribution rate and per-paycheck amount.
 * Invalid inputs (non-positive period counts, negative amounts) yield zeros
 * rather than Infinity/NaN. Remaining periods are capped at total periods.
 *
 * @param {number} salary           Annual gross salary
 * @param {number} ytd              Amount already contributed year-to-date
 * @param {number} goal             Target contribution amount for the year
 * @param {number} totalPeriods     Number of pay periods in the year
 * @param {number} remainingPeriods Number of pay periods left in the year
 * @returns {{ requiredPercent: number, perCheck: number, remainingAmount: number, remainingGrossPay: number }}
 */
function computeContribution(salary, ytd, goal, totalPeriods, remainingPeriods) {
    const remainingAmount = goal - ytd;

    if (!(totalPeriods > 0) || !(remainingPeriods > 0) || !(salary > 0)) {
        return { requiredPercent: 0, perCheck: 0, remainingAmount, remainingGrossPay: 0 };
    }

    const periodsLeft = Math.min(remainingPeriods, totalPeriods);
    const grossPerPeriod = salary / totalPeriods;
    const remainingGrossPay = grossPerPeriod * periodsLeft;

    let requiredPercent = 0;
    let perCheck = 0;

    if (remainingAmount > 0) {
        requiredPercent = (remainingAmount / remainingGrossPay) * 100;
        perCheck = remainingAmount / periodsLeft;
    }

    return { requiredPercent, perCheck, remainingAmount, remainingGrossPay };
}

/**
 * Compute the "what-if" scenario for a given contribution percentage.
 *
 * @param {number} adjustedRate      Chosen contribution rate (0–100)
 * @param {number} remainingGrossPay Gross pay left for the year
 * @param {number} ytd               Amount already contributed year-to-date
 * @param {number} goal              Target contribution amount for the year
 * @returns {{ totalYearEnd: number, diff: number }}
 */
function computeScenario(adjustedRate, remainingGrossPay, ytd, goal) {
    const contributionFromNow = (adjustedRate / 100) * remainingGrossPay;
    const totalYearEnd = ytd + contributionFromNow;
    const diff = totalYearEnd - goal;
    return { totalYearEnd, diff };
}

/**
 * Estimate the number of pay periods remaining in the tax year from a given
 * date. Dates before the tax year return the full year; dates after it
 * return the minimum of 1.
 *
 * @param {Date}   now          Current date (inject; never read the clock here)
 * @param {number} totalPeriods Number of pay periods in the year
 * @param {number} [taxYear]    Tax year to measure against (defaults to now's year)
 * @returns {number} Estimated remaining pay periods (1..totalPeriods)
 */
function estimateRemainingPeriods(now, totalPeriods, taxYear) {
    if (!(totalPeriods > 0)) return 1;
    const year = taxYear === undefined ? now.getFullYear() : taxYear;
    if (now.getFullYear() < year) return totalPeriods;
    const yearEnd = new Date(year, 11, 31);
    const msPerDay = 1000 * 60 * 60 * 24;
    const daysLeft = (yearEnd - now) / msPerDay;
    const daysInPeriod = 365 / totalPeriods;
    const estimate = Math.floor(daysLeft / daysInPeriod);
    return Math.min(totalPeriods, Math.max(1, estimate));
}

/**
 * Format a dollar amount for display.
 *
 * @param {number} amount
 * @param {number} [decimals=0]
 * @returns {string} e.g. "$1,234" or "$1,234.50"
 */
function formatDollars(amount, decimals) {
    const d = decimals === undefined ? 0 : decimals;
    return '$' + amount.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        LIMITS,
        ageBrackets,
        toNonNegative,
        computeContribution,
        computeScenario,
        estimateRemainingPeriods,
        formatDollars,
    };
}
