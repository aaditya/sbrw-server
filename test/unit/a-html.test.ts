import assert from 'node:assert/strict';
import { test } from 'node:test';
import { escapeHtml } from '../../src/account/html.js';

test('escapeHtml makes text safe in an element and in an attribute', () => {
  assert.equal(escapeHtml('<a href="x">\'&'), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;');
});
