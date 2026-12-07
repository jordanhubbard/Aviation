/* Existing native POST navigation; no asynchronous dispatch or automatic replay. */
(function () {
    'use strict';
    document.querySelectorAll('form[data-booking-cancel]').forEach(function (form) {
        form.addEventListener('submit', function (event) {
            if (form.dataset.cancelSubmitted === 'true') {
                event.preventDefault();
                return;
            }
            if (!window.confirm('Are you sure you want to cancel this booking?')) {
                event.preventDefault();
                return;
            }
            form.dataset.cancelSubmitted = 'true';
            form.querySelector('button[type="submit"]').disabled = true;
            form.querySelector('[data-cancel-status]').classList.remove('d-none');
        });
    });
}());
