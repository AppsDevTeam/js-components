import assert from 'node:assert/strict';
import test from 'node:test';
import keepUnchanged from '../src/HugeRte/keepUnchanged.js';

// what the wrapper needs from the editor: getContent() returns its own form of the HTML, save() writes it
function setup(value) {
	const element = { value };
	const listeners = {};
	const editor = {
		content: `<p>${value}</p>`,
		on: (name, listener) => { listeners[name] = listener; },
		getContent() { return this.content; },
		save() { element.value = this.content; return element.value; },
	};
	keepUnchanged(editor, element);
	return { editor, element, init: () => listeners.init() };
}

test('untouched content keeps the value from the server', () => {
	const { editor, element, init } = setup('plain text');
	assert.equal(editor.save(), 'plain text', 'before init');
	init();
	assert.equal(editor.save(), 'plain text');
	assert.equal(element.value, 'plain text');
});

test('edited content is saved, content edited back is the original again', () => {
	const { editor, element, init } = setup('plain text');
	init();
	editor.content = '<p>edited</p>';
	assert.equal(editor.save(), '<p>edited</p>');
	assert.equal(element.value, '<p>edited</p>');
	editor.content = '<p>plain text</p>';
	editor.save();
	assert.equal(element.value, 'plain text');
});

test('content deleted by the user is saved empty', () => {
	const { editor, element, init } = setup('plain text');
	init();
	editor.content = '';
	editor.save();
	assert.equal(element.value, '');
});
