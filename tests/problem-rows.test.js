const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const css = fs.readFileSync(path.join(__dirname, '../src/common/carboncode.css'), 'utf8');

test('only rejected problem rows vary their dark tint with parity', () => {
    const rule = css.match(/:root\[data-carboncode-theme=dark\] \.datatable\s*\{([\s\S]*?)^\}/m)?.[1];
    assert.ok(rule, 'missing dark problem rows rule');
    assert.match(rule, /& tr\.accepted-problem\s*\{[^{}]*--cc-share:14%\}/);
    assert.match(rule, /& tr\.rejected-problem\s*\{[^{}]*--cc-share:8%;\s*&:nth-child\(even\)\s*\{--cc-share:14%\}\s*\}/);
    assert.equal((rule.match(/nth-child\(/g) || []).length, 1, 'accepted problem rows must not alternate');
    assert.match(rule, /& tr:is\(\.accepted-problem,\.rejected-problem\)\s*\{\s*&:hover\s*\{--cc-share:21%\}/);
    assert.match(css, /\.datatable tr:not\(\.header\):not\(\.accepted-problem\):not\(\.rejected-problem\) > td\.dark\s*\{\s*background:var\(--stripe\)!important/);
    assert.match(css, /\.datatable :is\(\.accepted-problem,\.accepted-problem td\)\s*\{background:color-mix\(in srgb,var\(--paper\) 89%,var\(--positive\)\)!important/);
});
