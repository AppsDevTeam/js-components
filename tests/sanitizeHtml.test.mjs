import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

const { window } = new JSDOM('', { url: 'https://app.example/form' });
Object.assign(globalThis, {
	document: window.document,
	DOMParser: window.DOMParser,
	Node: window.Node,
	location: window.location,
});

const { sanitizeHtml } = await import('../src/sanitizeHtml.js');

const ALLOWED = ['A', 'STRONG', 'B', 'EM', 'I', 'BR', 'P', 'UL', 'OL', 'LI', 'CODE'];

// nothing but allowed elements, attributes only href/target/rel of links, hrefs only http(s)/mailto
function assertSafe(fragment) {
	if (!fragment) {
		return;
	}
	const walker = document.createTreeWalker(fragment, window.NodeFilter.SHOW_ALL);
	for (let node = walker.nextNode(); node; node = walker.nextNode()) {
		if (node.nodeType === Node.TEXT_NODE) {
			continue;
		}
		assert.equal(node.nodeType, Node.ELEMENT_NODE, 'only elements and text');
		assert.ok(ALLOWED.includes(node.tagName), `element ${node.tagName}`);
		for (const attr of node.attributes) {
			assert.ok(node.tagName === 'A' && ['href', 'target', 'rel'].includes(attr.name), `attribute ${attr.name} of ${node.tagName}`);
		}
		if (node.tagName === 'A') {
			assert.ok(['http:', 'https:', 'mailto:'].includes(new URL(node.getAttribute('href')).protocol), node.getAttribute('href'));
		}
	}
}

function render(html, options) {
	const fragment = sanitizeHtml(html, options);
	assertSafe(fragment);
	if (!fragment) {
		return null;
	}
	const div = document.createElement('div');
	div.append(fragment);
	return div.innerHTML.trim();
}

const XSS = [
	['<img src=x onerror=alert(1)>', null],
	['<img src=x onerror=alert(1)>text', 'text'],
	['<a href="javascript:alert(1)">klik</a>', 'klik'],
	['<a href=" jav&#x09;ascript:alert(1)">klik</a>', 'klik'],
	['<a href="JaVaScRiPt:alert(1)">klik</a>', 'klik'],
	['<a href="&#106;avascript&#58;alert(1)">klik</a>', 'klik'],
	['<a href="java\nscript:alert(1)">klik</a>', 'klik'],
	['<a href="\x01javascript:alert(1)">klik</a>', 'klik'],
	['<a href="data:text/html,<script>alert(1)</script>">klik</a>', 'klik'],
	['<a href="vbscript:msgbox(1)">klik</a>', 'klik'],
	['<a href="https://ok.example/" onclick="alert(1)" target="_self" style="x" id="y">klik</a>', '<a href="https://ok.example/" target="_blank" rel="noopener noreferrer">klik</a>'],
	['<svg onload=alert(1)><a href="https://x.example/">svg</a></svg>', null],
	['<math><mtext><a href="https://x.example/">math</a></mtext></math>ok', 'ok'],
	['<style>body{display:none}</style>text', 'text'],
	['<script><script>alert(1)</script></script>text', 'text'],
	['<scr<script>ipt>alert(1)</script>', 'ipt&gt;alert(1)'],
	['<iframe srcdoc="<script>alert(1)</script>"></iframe>', null],
	['<object data="javascript:alert(1)">o</object><embed src="javascript:alert(1)">', null],
	['<template><img src=x onerror=alert(1)></template>', null],
	['<noscript><p title="</noscript><img src=x onerror=alert(1)>">', null],
	['&lt;script&gt;alert(1)&lt;/script&gt;', '&lt;script&gt;alert(1)&lt;/script&gt;'],
	['<!-- <script>alert(1)</script> -->text', 'text'],
	['<!--><img src=x onerror=alert(1)>-->', '--&gt;'],
	['<p onclick="alert(1)" class="x" style="color:red">t</p>', '<p>t</p>'],
	['<form action="javascript:alert(1)"><button formaction="javascript:alert(1)">b</button></form>', 'b'],
	['<base href="javascript:/"><a href="x">relative</a>', '<a href="https://app.example/x">relative</a>'],
	['<meta http-equiv="refresh" content="0;url=javascript:alert(1)">', null],
	['<div onmouseover="alert(1)">x</div>', 'x'],
	['<a href="https://ok.example/"><img src=x onerror=alert(1)></a>', null],
];

for (const [html, expected] of XSS) {
	test(`XSS ${JSON.stringify(html)}`, () => {
		assert.equal(render(html), expected);
	});
}

test('links', () => {
	assert.equal(render('<a href="/help">help</a>'), '<a href="https://app.example/help">help</a>');
	assert.equal(render('<a href="https://app.example/x">same</a>'), '<a href="https://app.example/x">same</a>');
	assert.equal(render('<a href="mailto:a@b.example">mail</a>'), '<a href="mailto:a@b.example">mail</a>');
	assert.equal(render('<a href="http://other.example/">other</a>'), '<a href="http://other.example/" target="_blank" rel="noopener noreferrer">other</a>');
	assert.equal(render('<a>no href</a> <a href="">empty</a> <a href="http://[">invalid</a>'), 'no href empty invalid');
});

test('allowed formatting stays, other elements are unwrapped', () => {
	assert.equal(
		render('<p>A <strong>b</strong> <em>c</em> <code>d</code><br>e</p><ul><li>f</li></ul>'),
		'<p>A <strong>b</strong> <em>c</em> <code>d</code><br>e</p><ul><li>f</li></ul>',
	);
	assert.equal(render('<span>a</span><span>b</span>'), 'ab');
});

test('blocks do not glue the text together', () => {
	assert.equal(render('<div>first</div><div>second</div>'), 'first second');
	assert.equal(render('<h1>Title</h1><table><tr><td>a</td><td>b</td></tr></table>'), 'Title a b');
});

test('nginx error page', () => {
	const html = '<html>\r\n<head><title>502 Bad Gateway</title></head>\r\n<body>\r\n<center><h1>502 Bad Gateway</h1></center>\r\n<hr><center>nginx</center>\r\n</body>\r\n</html>\r\n';
	assert.equal(sanitizeHtml(html).textContent.replace(/\s+/g, ' ').trim(), '502 Bad Gateway nginx');
});

test('plain sentence', () => {
	const text = 'Omlouváme se, ale při zpracování Vašeho požadavku nastala chyba. Zkuste to, prosím, později.';
	assert.equal(render(text), text);
});

test('nothing readable = null', () => {
	assert.equal(sanitizeHtml(''), null);
	assert.equal(sanitizeHtml('  \n '), null);
	assert.equal(sanitizeHtml('<br><p> </p>'), null);
});

test('limits', () => {
	assert.equal(sanitizeHtml('a'.repeat(5000)).textContent, 'a'.repeat(1000) + '…');
	assert.equal(sanitizeHtml('<b>x</b>'.repeat(5000), {maxNodes: 10}).textContent, 'xxxxx…');
	assert.equal(sanitizeHtml('<div>'.repeat(300) + 'deep').textContent.trim(), 'deep');
});
