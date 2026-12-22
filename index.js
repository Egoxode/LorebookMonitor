// Lorebook Monitor - SillyTavern extension.
// Shows which lorebook entries went into the last request and why. Nothing is written into chats.
import { startMonitor } from './monitor.js';
import { REASON_ICONS, clamp, entryPlace, entryTitle, groupByBook, groupByPlace, placePanel, reasonText } from './entries.js';
import { openEntry } from './editor.js';

const MODULE = 'LorebookMonitor';
const NARROW_SCREEN = 1000; // SillyTavern's own limit for the mobile layout
const DRAG_START = 5; // px; a smaller movement is still a click

const context = () => SillyTavern.getContext();

let result = null; // { chatId, items, dropped } of the last request; lives only in memory
let icon, badge, panel;

function settings() {
	const all = context().extensionSettings;
	if (!all[MODULE] || typeof all[MODULE] !== 'object') all[MODULE] = {};
	const own = all[MODULE];
	if (!['book', 'place'].includes(own.groupBy)) own.groupBy = 'book';
	if (!Number.isFinite(own.position?.left) || !Number.isFinite(own.position?.top)) own.position = null;
	return own;
}

function element(tag, className, text) {
	const el = document.createElement(tag);
	el.className = className;
	if (text !== undefined) el.textContent = text;
	return el;
}

const plural = (n) => (n === 1 ? '1 entry' : `${n} entries`);

// ---------------------------------------------------------------- panel

async function onEntryClick(entry) {
	// On a phone the editor takes the whole screen and the panel would cover it
	if (window.innerWidth <= NARROW_SCREEN) togglePanel(false);
	try {
		await openEntry(entry.world, entry.uid);
	} catch (err) {
		toastr.warning(err.message, 'Lorebook Monitor');
	}
}

function entryRow({ entry, reason, loop }, groupBy) {
	const row = element('button', 'lbm_entry');
	row.type = 'button';
	row.title = entry.content || '(empty content)';

	const details = [reasonText(reason), groupBy === 'book' ? entryPlace(entry).label : entry.world];
	if (loop > 1) details.push(`loop ${loop}`);

	const texts = element('span', 'lbm_texts');
	texts.append(element('span', 'lbm_title', entryTitle(entry)), element('span', 'lbm_details', details.join(' · ')));
	row.append(element('i', `lbm_reason fa-solid fa-fw ${REASON_ICONS[reason.type] ?? REASON_ICONS.unknown}`), texts);
	row.addEventListener('click', () => onEntryClick(entry));
	return row;
}

function summary() {
	if (!result) return 'Entries appear here after the next reply.';
	if (!result.items.length) return 'No entries activated.';
	return `${plural(result.items.length)} activated`; // not "in the request": some are inserted nowhere
}

function render() {
	const count = result?.items.length ?? 0;
	const dropped = result?.dropped ?? [];
	badge.textContent = String(count);
	badge.hidden = !count && !dropped.length;
	icon.classList.toggle('lbm_warning', dropped.length > 0);
	icon.title = `Lorebook Monitor: ${summary()}`;

	const { groupBy } = settings();
	const header = element('div', 'lbm_header');
	header.append(element('span', 'lbm_summary', summary()));
	if (count) {
		const toggle = element('button', 'lbm_group_by', groupBy === 'book' ? 'By book' : 'By position');
		toggle.type = 'button';
		toggle.title = 'Switch grouping: by book or by position in the prompt';
		toggle.addEventListener('click', () => {
			settings().groupBy = groupBy === 'book' ? 'place' : 'book';
			context().saveSettingsDebounced();
			render();
		});
		header.append(toggle);
	}
	panel.replaceChildren(header);

	const groups = groupBy === 'book' ? groupByBook(result?.items ?? []) : groupByPlace(result?.items ?? []);
	for (const group of groups) {
		panel.append(element('div', 'lbm_group', group.label), ...group.items.map((item) => entryRow(item, groupBy)));
	}
	if (dropped.length) {
		panel.append(
			element('div', 'lbm_group lbm_dropped', `Did not fit into the World Info budget (${dropped.length})`),
			...dropped.map((item) => entryRow(item, 'book')),
		);
	}
	movePanel();
}

function movePanel() {
	if (panel.hidden) return;
	const { left, top } = placePanel(
		icon.getBoundingClientRect(),
		{ width: panel.offsetWidth, height: panel.offsetHeight },
		{ width: window.innerWidth, height: window.innerHeight },
	);
	panel.style.left = `${left}px`;
	panel.style.top = `${top}px`;
}

function togglePanel(open = panel.hidden) {
	panel.hidden = !open;
	icon.setAttribute('aria-expanded', String(open));
	movePanel();
}

// ---------------------------------------------------------------- icon

/** Puts the icon at the saved place, but never outside the window; the saved place itself is not changed. */
function moveIcon(position = settings().position) {
	if (position) {
		icon.style.left = `${clamp(position.left, 0, window.innerWidth - icon.offsetWidth)}px`;
		icon.style.top = `${clamp(position.top, 0, window.innerHeight - icon.offsetHeight)}px`;
		icon.style.bottom = 'auto';
	}
	movePanel();
}

function makeDraggable() {
	let start = null; // { x, y, left, top } while the button is held
	let dragged = false;

	icon.addEventListener('pointerdown', (e) => {
		if (e.button !== 0) return;
		const { left, top } = icon.getBoundingClientRect();
		start = { x: e.clientX, y: e.clientY, left, top };
		dragged = false;
		icon.setPointerCapture(e.pointerId);
	});
	icon.addEventListener('pointermove', (e) => {
		if (!start) return;
		const dx = e.clientX - start.x;
		const dy = e.clientY - start.y;
		if (!dragged && Math.hypot(dx, dy) < DRAG_START) return;
		dragged = true;
		moveIcon({ left: start.left + dx, top: start.top + dy });
	});
	const finish = () => {
		if (start && dragged) {
			const { left, top } = icon.getBoundingClientRect();
			settings().position = { left, top };
			context().saveSettingsDebounced();
		}
		start = null;
	};
	icon.addEventListener('pointerup', finish);
	icon.addEventListener('pointercancel', finish);
	icon.addEventListener('click', () => {
		// The browser sends a click after a drag as well
		if (!dragged) togglePanel();
		dragged = false;
	});
}

// ---------------------------------------------------------------- start

function init() {
	if (document.getElementById('lorebook_monitor')) return;
	const root = element('div', '');
	root.id = 'lorebook_monitor';

	icon = element('button', '');
	icon.id = 'lbm_icon';
	icon.type = 'button';
	badge = element('span', 'lbm_badge');
	icon.append(element('i', 'fa-solid fa-book-open'), badge);

	panel = element('div', '');
	panel.id = 'lbm_panel';
	panel.hidden = true;

	root.append(icon, panel);
	// SillyTavern closes an open drawer on any press outside it. Without this a click on an entry would first
	// close the lorebook editor that it is about to use.
	for (const event of ['mousedown', 'touchstart']) {
		root.addEventListener(event, (e) => e.stopPropagation(), { passive: true });
	}
	document.body.append(root);

	makeDraggable();
	moveIcon();
	window.addEventListener('resize', () => moveIcon());
	render();

	const { eventSource, eventTypes } = context();
	startMonitor({
		eventSource,
		eventTypes,
		onResult: ({ items, dropped }) => {
			result = { chatId: context().getCurrentChatId(), items, dropped };
			render();
		},
	});
	eventSource.on(eventTypes.CHAT_CHANGED, (chatId) => {
		// The event also comes when the same chat is reloaded: keep the result then
		if (result && result.chatId !== chatId) {
			result = null;
			render();
		}
	});
}

init();
