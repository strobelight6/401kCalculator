// ---------------------------------------------------------------------------
// DOM wiring for index.html. All math lives in calculator.js.
// ---------------------------------------------------------------------------

(function () {
    const $ = (id) => document.getElementById(id);

    const salaryInput = $('salary');
    const ytdInput = $('ytd');
    const ageBracket = $('ageBracket');
    const customGoalDiv = $('customGoalDiv');
    const customGoalInput = $('customGoal');
    const totalPeriodsInput = $('totalPeriods');
    const remainingPeriodsInput = $('remainingPeriods');
    const slider = $('adjustmentSlider');
    const sliderValueDisplay = $('sliderValue');

    const brackets = ageBrackets(LIMITS);
    const goalById = Object.fromEntries(brackets.map((b) => [b.id, b.goal]));

    // Keep dropdown labels in sync with LIMITS so a yearly update is one edit.
    brackets.forEach((b) => {
        const opt = ageBracket.querySelector(`option[value="${b.id}"]`);
        if (opt) opt.textContent = `${b.label} (${formatDollars(b.goal)})`;
    });

    function initRemainingPeriods() {
        const totalPeriods = Math.floor(toNonNegative(totalPeriodsInput.value, 26)) || 26;
        remainingPeriodsInput.value = estimateRemainingPeriods(new Date(), totalPeriods, LIMITS.year);
    }

    function calculate() {
        const salary = toNonNegative(salaryInput.value);
        const ytd = toNonNegative(ytdInput.value);
        const totalPeriods = Math.floor(toNonNegative(totalPeriodsInput.value)) || 26;
        const remainingPeriods = Math.max(1, Math.floor(toNonNegative(remainingPeriodsInput.value)));

        let goal;
        if (ageBracket.value === 'custom') {
            customGoalDiv.classList.remove('hidden');
            goal = toNonNegative(customGoalInput.value);
        } else {
            customGoalDiv.classList.add('hidden');
            goal = goalById[ageBracket.value] || LIMITS.base;
        }

        const { requiredPercent, perCheck, remainingAmount, remainingGrossPay } =
            computeContribution(salary, ytd, goal, totalPeriods, remainingPeriods);

        $('percentResult').textContent =
            requiredPercent > 100 ? '100%+' : requiredPercent.toFixed(1) + '%';
        $('perCheckResult').textContent = `${formatDollars(perCheck, 2)} / paycheck`;

        const progress = goal > 0 ? Math.min(100, (ytd / goal) * 100) : 0;
        const bar = $('progressBar');
        bar.style.width = progress + '%';
        bar.parentElement.setAttribute('aria-valuenow', String(Math.round(progress)));
        $('progressLabel').textContent = Math.round(progress) + '% Complete';
        $('remainingDollarLabel').textContent = `${formatDollars(Math.max(0, remainingAmount))} left`;

        const adjustedRate = parseFloat(slider.value);
        sliderValueDisplay.textContent = adjustedRate + '%';

        const { totalYearEnd, diff } = computeScenario(adjustedRate, remainingGrossPay, ytd, goal);
        $('scenarioTotal').textContent = formatDollars(totalYearEnd);

        const diffEl = $('scenarioDiff');
        const statusEl = $('scenarioStatus');

        if (diff >= 0) {
            diffEl.textContent = '+' + formatDollars(diff);
            diffEl.className = 'font-mono text-sm font-medium text-neutral-900';
            statusEl.textContent = 'Goal Met';
            statusEl.className = 'mt-3 px-3 py-2 text-[10px] font-semibold tracking-[0.15em] uppercase text-center border border-neutral-900 bg-neutral-900 text-white';
        } else {
            diffEl.textContent = '-' + formatDollars(Math.abs(diff));
            diffEl.className = 'font-mono text-sm font-medium text-red-700';
            statusEl.textContent = 'Shortfall';
            statusEl.className = 'mt-3 px-3 py-2 text-[10px] font-semibold tracking-[0.15em] uppercase text-center border border-red-700 text-red-700';
        }

        $('goalWarning').classList.toggle('hidden', !(ageBracket.value === 'custom' && goal > goalById['60to63']));
        $('warningBox').classList.toggle('hidden', !(requiredPercent > 100));
    }

    function showToast(message) {
        const toast = $('toast');
        toast.textContent = message;
        toast.className = 'show';
        setTimeout(function () { toast.className = ''; }, 3000);
    }

    async function copyToClipboard() {
        const text = window.location.href;
        try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
                await navigator.clipboard.writeText(text);
            } else {
                const dummy = document.createElement('input');
                document.body.appendChild(dummy);
                dummy.value = text;
                dummy.select();
                document.execCommand('copy');
                document.body.removeChild(dummy);
            }
            showToast('Link copied to clipboard!');
        } catch (err) {
            showToast('Could not copy link');
        }
    }

    async function shareLink() {
        const shareData = {
            title: `${LIMITS.year} 401(k) Pacer`,
            text: `A free tool to estimate your 401(k) contributions for the rest of ${LIMITS.year}.`,
            url: window.location.href,
        };

        if (navigator.share && navigator.canShare && navigator.canShare(shareData)) {
            try {
                await navigator.share(shareData);
            } catch (err) {
                if (err.name !== 'AbortError') copyToClipboard();
            }
        } else {
            copyToClipboard();
        }
    }

    $('copyBtn').addEventListener('click', copyToClipboard);
    $('shareBtn').addEventListener('click', shareLink);

    [salaryInput, ytdInput, ageBracket, customGoalInput, totalPeriodsInput, remainingPeriodsInput, slider].forEach((el) => {
        el.addEventListener('input', calculate);
    });

    initRemainingPeriods();
    calculate();
})();
