const HTML_NAMESPACE = 'http://www.w3.org/1999/xhtml';

const ALLOWED = new Set(['a', 'strong', 'b', 'em', 'i', 'br', 'p', 'ul', 'ol', 'li', 'code']);

const DROPPED = new Set([
	'script', 'style', 'head', 'title', 'template', 'noscript', 'iframe', 'object', 'embed', 'svg', 'math',
	// raw text elements, their content would show as markup
	'noembed', 'noframes', 'xmp',
]);

const BLOCKS = new Set([
	'address', 'article', 'aside', 'blockquote', 'body', 'caption', 'center', 'dd', 'details', 'dialog', 'div', 'dl',
	'dt', 'fieldset', 'figcaption', 'figure', 'footer', 'form', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hr',
	'li', 'main', 'nav', 'ol', 'p', 'pre', 'section', 'summary', 'table', 'tbody', 'td', 'tfoot', 'th', 'thead', 'tr',
	'ul',
]);

const PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);

// the href resolved by the URL parser like the browser does it, so whitespace or control characters
// (" jav&#x09;ascript:") cannot hide the protocol
function safeUrl(href, baseUrl) {
	if (!href || !href.trim()) {
		return null;
	}
	try {
		const url = new URL(href, baseUrl);
		return PROTOCOLS.has(url.protocol) ? url : null;
	} catch {
		return null;
	}
}

/**
 * Untrusted HTML (e.g. the body of an error response) as a DocumentFragment of new elements: text, links
 * (http, https, mailto, relative) and basic formatting only, without any other attribute. Returns null when
 * nothing readable is left.
 */
export function sanitizeHtml(html, {maxLength = 1000, maxNodes = 1000, baseUrl = location.href} = {}) {
	// DOMParser creates an inert document: no scripts run, no resources load
	const source = new DOMParser().parseFromString(String(html).slice(0, 100000), 'text/html');
	const origin = new URL(baseUrl).origin;
	const result = document.createDocumentFragment();
	let length = 0;
	let nodes = 0;
	let truncated = false;

	// unwrapped block elements would glue their texts together
	const separate = (parent) => {
		const last = parent.lastChild;
		if (last && !(last.nodeType === Node.TEXT_NODE && last.data.endsWith(' '))) {
			parent.append(document.createTextNode(' '));
		}
	};

	const walk = (node, parent) => {
		for (const child of node.childNodes) {
			if (truncated) {
				return;
			}
			if (++nodes > maxNodes) {
				parent.append(document.createTextNode('…'));
				truncated = true;
				return;
			}

			if (child.nodeType === Node.TEXT_NODE) {
				let text = child.data.replace(/\s+/g, ' ');
				if (length + text.length > maxLength) {
					text = text.slice(0, maxLength - length) + '…';
					truncated = true;
				}
				length += text.length;
				parent.append(document.createTextNode(text));
				continue;
			}

			// comments, processing instructions...
			if (child.nodeType !== Node.ELEMENT_NODE) {
				continue;
			}

			const name = child.localName;
			if (child.namespaceURI !== HTML_NAMESPACE || DROPPED.has(name)) {
				continue;
			}

			if (!ALLOWED.has(name)) {
				const block = BLOCKS.has(name);
				if (block) {
					separate(parent);
				}
				walk(child, parent);
				if (block) {
					separate(parent);
				}
				continue;
			}

			if (name === 'a') {
				const url = safeUrl(child.getAttribute('href'), baseUrl);
				if (!url) {
					walk(child, parent);
					continue;
				}
				const link = document.createElement('a');
				link.href = url.href;
				if (url.protocol !== 'mailto:' && url.origin !== origin) {
					link.target = '_blank';
					link.rel = 'noopener noreferrer';
				}
				parent.append(link);
				walk(child, link);
				continue;
			}

			const element = document.createElement(name);
			parent.append(element);
			walk(child, element);
		}
	};

	walk(source.body, result);

	return result.textContent.trim() ? result : null;
}
