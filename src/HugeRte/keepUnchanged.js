// The editor writes its own form of the HTML into the textarea as soon as it loads (plain text wrapped in <p>,
// other indentation, styles and entities), so saving a form nobody edited would rewrite the stored content. As long
// as the content of the editor is the one it loaded, the textarea keeps the value from the server.
//
// save() is wrapped, not the SaveContent event: that gets a copy of the arguments, a change of the content there does
// not reach the textarea. Everything that writes goes through save() - typing, triggerSave() before a submit, remove().
export default function keepUnchanged(editor, element) {
	const original = element.value;
	let initial = null;

	editor.on('init', () => {
		initial = editor.getContent();
	});

	const save = editor.save.bind(editor);
	editor.save = (args) => {
		const html = save(args);
		if (initial !== null && html !== initial) {
			return html;
		}
		element.value = original;
		return original;
	};
}
