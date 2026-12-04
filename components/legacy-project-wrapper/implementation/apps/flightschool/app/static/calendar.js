// Simple 7-day calendar widget for booking UI
// Renders a week view, allows navigation, and emits selected datetime

class WeekCalendar {
    constructor(containerId, onSelect, options = {}) {
        this.container = document.getElementById(containerId);
        this.onSelect = onSelect;
        this.selectedStart = null;
        this.selectedEnd = null;
        this.currentStart = this.getStartOfWeek(new Date());
        this.isDragging = false;
        this.touchSelecting = false;
        this.touchGesture = null;
        this.ignoreMouseUntil = 0;
        // Booking block rendering support
        this.bookingBlocks = options.bookingBlocks || [];
        this.aircraftBlockColor = options.aircraftBlockColor || '#ffcccc';
        this.instructorBlockColor = options.instructorBlockColor || '#cce5ff';
        this.render();
    }

    getStartOfWeek(date) {
        const d = new Date(date);
        d.setHours(0,0,0,0);
        d.setDate(d.getDate() - d.getDay()); // Sunday as first day
        return d;
    }

    addDays(date, days) {
        const d = new Date(date);
        d.setDate(d.getDate() + days);
        return d;
    }

    formatDate(date) {
        return date.toISOString().slice(0, 10);
    }

    formatDayHeader(date) {
        return date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
    }

    overlaps(start1, end1, start2, end2) {
        return (start1 < end2 && start2 < end1);
    }

    notifySelection() {
        if (this.onSelect && this.selectedStart && this.selectedEnd) {
            this.onSelect(new Date(Math.min(this.selectedStart, this.selectedEnd)),
                new Date(Math.max(this.selectedStart, this.selectedEnd)));
        }
    }

    render() {
        const oldScroll = this.container.querySelector('.calendar-scroll');
        const scrollLeft = oldScroll ? oldScroll.scrollLeft : 0;
        const active = document.activeElement;
        const focusedId = active && this.container.contains(active) ? active.id : null;
        this.container.innerHTML = '';
        const nav = document.createElement('div');
        nav.className = 'calendar-nav mb-2';
        const prev = document.createElement('button');
        prev.type = 'button'; prev.id = 'cal-prev';
        prev.className = 'btn btn-sm btn-outline-secondary';
        prev.textContent = '< Prev';
        const range = document.createElement('span');
        range.className = 'calendar-range fw-bold';
        range.textContent = this.formatDayHeader(this.currentStart) + ' - ' +
            this.formatDayHeader(this.addDays(this.currentStart, 6));
        const next = document.createElement('button');
        next.type = 'button'; next.id = 'cal-next';
        next.className = 'btn btn-sm btn-outline-secondary';
        next.textContent = 'Next >';
        nav.appendChild(prev); nav.appendChild(range); nav.appendChild(next);
        this.container.appendChild(nav);
        const help = document.createElement('p');
        help.id = this.container.id + '-help';
        help.className = 'calendar-help';
        help.textContent = 'Scroll to see all seven days. Drag to select, or tap a start then an end. Outlined cells are selected.';
        this.container.appendChild(help);

        const table = document.createElement('table');
        table.className = 'table table-bordered calendar-table';
        const thead = document.createElement('thead');
        const tr = document.createElement('tr');
        for (let i = 0; i < 7; i++) {
            const d = this.addDays(this.currentStart, i);
            const th = document.createElement('th');
            th.scope = 'col';
            th.textContent = d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' });
            tr.appendChild(th);
        }
        thead.appendChild(tr);
        table.appendChild(thead);

        const tbody = document.createElement('tbody');
        const slots = [];
        for (let slot = 8 * 2; slot <= 18 * 2; slot++) {
            const row = document.createElement('tr');
            for (let i = 0; i < 7; i++) {
                const d = this.addDays(this.currentStart, i);
                const hour = Math.floor(slot / 2);
                const min = (slot % 2) * 30;
                const slotTime = new Date(d);
                slotTime.setHours(hour, min, 0, 0);
                const td = document.createElement('td');
                td.className = 'calendar-cell';
                td.dataset.datetime = slotTime.toISOString();
                td.textContent = `${hour.toString().padStart(2, '0')}:${min === 0 ? '00' : '30'}`;
                td.style.cursor = 'pointer';
                slots.push({td, slotTime});
                // Highlight if in selection
                if (this.selectedStart && this.selectedEnd) {
                    const s = new Date(this.selectedStart).getTime();
                    const e = new Date(this.selectedEnd).getTime();
                    const t = slotTime.getTime();
                    if (t >= Math.min(s, e) && t <= Math.max(s, e)) {
                        td.classList.add('bg-primary', 'text-white');
                    }
                } else if (this.selectedStart && new Date(this.selectedStart).toISOString() === slotTime.toISOString()) {
                    td.classList.add('bg-primary', 'text-white');
                }
                // Highlight booking blocks
                if (this.bookingBlocks && this.bookingBlocks.length > 0) {
                    this.bookingBlocks.forEach(block => {
                        const blockStart = new Date(block.start);
                        const blockEnd = new Date(block.end);
                        // Aircraft block
                        if (block.type === 'aircraft' && block.id && block.id == document.getElementById('aircraft_id').value && this.overlaps(slotTime, new Date(slotTime.getTime()+30*60000), blockStart, blockEnd)) {
                            td.style.backgroundColor = this.aircraftBlockColor;
                            td.classList.add('calendar-booked');
                            td.style.setProperty('--calendar-booking-color', this.aircraftBlockColor);
                        }
                        // Instructor block
                        if (block.type === 'instructor' && block.id && block.id == document.getElementById('instructor_id').value && this.overlaps(slotTime, new Date(slotTime.getTime()+30*60000), blockStart, blockEnd)) {
                            td.style.backgroundColor = this.instructorBlockColor;
                            td.classList.add('calendar-booked');
                            td.style.setProperty('--calendar-booking-color', this.instructorBlockColor);
                        }
                    });
                }
                // Touch taps select endpoints; native panning remains available.
                td.onpointerdown = ev => {
                    if (ev.pointerType !== 'touch') return;
                    this.ignoreMouseUntil = performance.now() + 750;
                    this.touchGesture = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, moved: false };
                };
                td.onpointermove = ev => {
                    const g = this.touchGesture;
                    if (g && g.id === ev.pointerId &&
                        Math.hypot(ev.clientX - g.x, ev.clientY - g.y) > 10) g.moved = true;
                };
                td.onpointercancel = () => {
                    this.ignoreMouseUntil = performance.now() + 750;
                    this.touchGesture = null;
                };
                td.onpointerup = ev => {
                    if (ev.pointerType !== 'touch') return;
                    this.ignoreMouseUntil = performance.now() + 750;
                    const g = this.touchGesture;
                    this.touchGesture = null;
                    if (!g || g.id !== ev.pointerId || g.moved) return;
                    ev.preventDefault();
                    if (!this.touchSelecting) this.selectedStart = slotTime;
                    this.selectedEnd = slotTime;
                    this.touchSelecting = !this.touchSelecting;
                    this.render();
                    this.notifySelection();
                };
                // Ignore compatibility mouse events following a touch gesture.
                td.onmousedown = ev => {
                    if (ev.button !== 0 || performance.now() < this.ignoreMouseUntil) return;
                    this.touchSelecting = false;
                    this.isDragging = true;
                    this.selectedStart = slotTime;
                    this.selectedEnd = slotTime;
                    this.render();
                };
                td.onmouseenter = () => {
                    if (this.isDragging && this.selectedStart) {
                        this.selectedEnd = slotTime;
                        this.render();
                    }
                };
                td.onmouseup = () => {
                    if (this.isDragging) {
                        this.isDragging = false;
                        this.notifySelection();
                    }
                };
                row.appendChild(td);
            }
            tbody.appendChild(row);
        }
        table.appendChild(tbody);
        const scroll = document.createElement('div');
        scroll.id = this.container.id + '-scroll';
        scroll.className = 'calendar-scroll';
        scroll.tabIndex = 0;
        scroll.setAttribute('role', 'region');
        scroll.setAttribute('aria-label', 'Weekly booking calendar');
        scroll.setAttribute('aria-describedby', help.id);
        scroll.appendChild(table);
        this.container.appendChild(scroll);
        scroll.scrollLeft = scrollLeft;
        document.getElementById('cal-prev').onclick = () => {
            this.touchSelecting = false;
            this.currentStart = this.addDays(this.currentStart, -7);
            this.render();
        };
        document.getElementById('cal-next').onclick = () => {
            this.touchSelecting = false;
            this.currentStart = this.addDays(this.currentStart, 7);
            this.render();
        };
        // Mouse up anywhere ends dragging
        document.onmouseup = () => {
            if (this.isDragging) {
                this.isDragging = false;
                this.render();
            }
        };
        if (focusedId) {
            const replacement = document.getElementById(focusedId);
            if (replacement && this.container.contains(replacement)) replacement.focus({ preventScroll: true });
        }
    }
}

// Expose to window for use in HTML
window.WeekCalendar = WeekCalendar;
