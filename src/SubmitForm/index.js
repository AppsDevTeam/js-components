import Scrollparent from "scrollparent";

function isList(el) {
	return el.type === 'checkbox' && el.name.endsWith('[]') || el.type === 'radio';
}

function getErrorElementId(el) {
	return isList(el) ? el.id.split('-').slice(0, -1).join('-') : el.id;
}

function toggleInvalid(el, invalid) {
	el.classList.toggle('is-invalid', invalid);
	// because of radio lists and checkbox lists
	if (isList(el)) {
		el.parentNode.classList.toggle('is-invalid', invalid);
	}
	// because of https://github.com/twbs/bootstrap/issues/25110
	if (el.parentNode.classList.contains('input-group')) {
		el.parentNode.classList.toggle('has-validation', invalid);
		el.parentNode.classList.toggle('is-invalid', invalid);
	}
}

function hasErrors(errorElement) {
	return Array.from(errorElement.childNodes).some(node => node.nodeName !== 'SCRIPT' && node.textContent.trim() !== '');
}

function markErrorsFor(errorElement) {
	const el = document.getElementById(errorElement.getAttribute('data-adt-errors-for'));
	if (el && el.tagName !== 'FORM') {
		toggleInvalid(el, hasErrors(errorElement));
	}
}

function scrollToFirstError(form) {
	const el = $(form).find('.alert-danger:first, .is-invalid:first')[0];

	// we have to find first scrollable element (it can be document or modal for example)
	let scrollParent = Scrollparent(el);

	if (scrollParent.tagName === 'BODY') {
		scrollParent = document.scrollingElement || document.documentElement;
	}

	scrollParent.scrollBy({top: el.getBoundingClientRect().top - 100, behavior: 'smooth'});
}

function getErrorMessage(xhr, options) {
	// no response at all (dropped connection, proxy, browser refusing the upload) - jQuery leaves
	// responseText undefined and the form showed just "undefined"
	if (!xhr.status) {
		return options.networkErrorMessage || 'The server could not be reached. Check your connection and try again.';
	}

	// the body comes from the server or a proxy - never parsed as HTML, an error page would only show its source
	if ((xhr.getResponseHeader('Content-Type') || '').startsWith('text/plain') && xhr.responseText) {
		return xhr.responseText.slice(0, 1000);
	}

	return (options.serverErrorMessage || 'The server responded with an error (HTTP %status%).').replace('%status%', xhr.status);
}

function run(options) {
	function applyEventHandlers(el) {
		$(el).find('input, textarea, select').on('input', function(e) {
			this.classList.remove('is-invalid');
			if (isList(this)) {
				$(this).parent().parent().find('.is-invalid').removeClass('is-invalid');
			}
			if (this.parentNode.classList.contains('input-group')) {
				this.parentNode.classList.remove('is-invalid');
			}
		});
	}

	$.nette.ext('live').after(function($el) {
		$el.find('[data-adt-errors-for]').addBack('[data-adt-errors-for]').each(function() {
			markErrorsFor(this);
		});

		window.addEventListener('pageshow', (e) => {
			if (e.persisted) {
				$el.find('[data-adt-submit-form]').each(function(e) {
					$(this).find('button').each(function () {
						if ($(this).data('originalContent')) {
							$(this).html($(this).data('originalContent'));
						}
					});
					if ($(this).data('enabledButtons')) {
						$(this).data('enabledButtons').each(function () {
							$(this).prop('disabled', false);
						});
					}
				});
			}
		});

		$el.find('[data-adt-submit-form]').each(function(e) {
			const observer = new MutationObserver(function(mutationsList, observer) {
				mutationsList.forEach(function(mutation) {
					if (mutation.type === 'childList' && mutation.addedNodes.length > 0) {
						$(mutation.addedNodes).each(function() {
							applyEventHandlers(this);
						});
					}
				});
			});

			observer.observe(this, { childList: true, subtree: true });

			applyEventHandlers(this);
		});
	});

	if (typeof Nette !== "undefined") {
		Nette.showFormErrors = function(form, errors) {
			// remove previously displayed error messages
			form.querySelectorAll('[id$="-errors"]').forEach(el => {
				el.innerHTML = '';
			});

			const alertErrors = [];
			for (const error of errors) {
				// because radio lists and checkbox lists contains one error message multiple times
				const errorElementId = 'snippet-' + getErrorElementId(error.element) + '-errors';
				const errorElement = document.getElementById(errorElementId);
				if (!errorElement) {
					alertErrors.push(error.message);
					console.warn(`Element with ID "${errorElementId}" no exist.`);
				} else if (!errorElement.innerHTML.includes(error.message)) {
					errorElement.innerHTML += `<div>${error.message}</div>`;
				}

				toggleInvalid(error.element, true);
			}

			if (errors.length) {
				scrollToFirstError(form);
			}

			if (alertErrors.length) {
				alert(alertErrors.join('\n'));
			}
		};
	} else {
		console.error('Package nette-forms is missing!');
	}

	$.nette.ext("submitForm", {
		before: function (xhr, settings) {
			if (settings.nette && settings.nette.el) {
				const pendingXhr = settings.nette.el.data('pendingXhr');
				if (pendingXhr) {
					pendingXhr.abort();
				}
				settings.nette.el.data('pendingXhr', xhr);
			}

			if (settings.nette && settings.nette.form && settings.nette.form.attr('data-adt-submit-form') !== undefined) {
				let beforeCallback = settings.nette.el.attr('data-adt-submit-form-before-callback');
				if (beforeCallback) {
					if (!window[beforeCallback]()) {
						return false;
					}
				}

				settings.nette.form.data('enabledButtons', settings.nette.form.find('button:enabled'));
				settings.nette.form.find('button').prop('disabled', true);
				settings.nette.el.css('width', settings.nette.el.outerWidth());
				settings.nette.el.data('originalContent', settings.nette.el.html());
				settings.nette.el.html('<span class="spinner-border spinner-border-sm"></span>');
				settings.nette.form.find('.alert-danger').remove();
				settings.nette.form.find('.is-invalid').removeClass('is-invalid');
			}
		},
		success: function (payload, status, xhr, settings) {
			if (!payload.redirect && settings.nette && settings.nette.form && settings.nette.form.attr('data-adt-submit-form') !== undefined) {
				let afterCallback = settings.nette.el.attr('data-adt-submit-form-after-callback');
				if (afterCallback) {
					window[afterCallback](payload, status, xhr, settings);
				}

				// the form or the entire page may be redrawn
				if (settings.nette.el.data('originalContent')) {
					settings.nette.el.html(settings.nette.el.data('originalContent'));
				}
				if (settings.nette.form.data('enabledButtons')) {
					settings.nette.form.data('enabledButtons').each(function () {
						$(this).prop('disabled', false);
					});
				}
			}
		},
		error: function (xhr, status, error, settings) {
			if (settings.nette && settings.nette.form && settings.nette.form.attr('data-adt-submit-form') !== undefined) {
				if (status !== 'abort') {
					const errorAlert = document.createElement('div');
					errorAlert.className = 'alert alert-danger';
					errorAlert.textContent = getErrorMessage(xhr, options);
					settings.nette.form.prepend(errorAlert);
				}

				settings.nette.el.html(settings.nette.el.data('originalContent'));
				settings.nette.form.data('enabledButtons').each(function () {
					$(this).prop('disabled', false);
				});
			}
		},
		complete:  function (xhr, status, settings) {
			if (settings.nette && settings.nette.el) {
				settings.nette.el.data('pendingXhr', null);
			}

			// if there are errors we will scroll to first of them
			if (settings.nette && settings.nette.form && settings.nette.form.attr('data-adt-submit-form') !== undefined && settings.nette.form.find('.alert-danger, .is-invalid').length > 0) {
				scrollToFirstError(settings.nette.form);
			}
		}
	});
}

export default { run }
