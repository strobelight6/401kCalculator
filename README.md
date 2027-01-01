# 401k Calculator

A clean, editorial-styled retirement savings calculator.

Enter your salary, year-to-date contributions, age bracket, and pay schedule to estimate the contribution rate and per-paycheck amount needed to reach the 2027 IRS limit. Includes a "what-if" slider to preview how any chosen rate affects your year-end total.

**Live:** https://401kpacer.com/

![401k Pacer screenshot](sample.png)

## Updating for a new tax year

Edit the `LIMITS` object at the top of `calculator.js`, then search the HTML files for the old year and limit amounts (page text, footer, custom-goal default). Run the tests with `node --test --experimental-test-coverage --test-coverage-include=calculator.js tests/`.

## Disclaimer

This tool gives estimates for informational purposes only and is not financial, tax, or legal advice. See [Terms of Use](terms.html) and [Privacy](privacy.html).
