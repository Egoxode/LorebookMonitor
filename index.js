// Lorebook Monitor - SillyTavern extension.
// Shows which lorebook entries went into the last request and why. Nothing is written into chats.
import { startMonitor } from './monitor.js';
import {
	REASON_ICONS, bookSections, clamp, entryPlace, entryTitle, groupByBook, groupByPlace, placePanel, reasonText, tokenTotal,
} from './entries.js';
import { openEntry } from './editor.js';

const MODULE = 'LorebookMonitor';
const NARROW_SCREEN = 1000; // SillyTavern's own limit for the mobile layout
const DRAG_START = 5; // px; a smaller movement is still a click

const context = () => SillyTavern.getContext();

let result = null; // { chatId, items, dropped } of the last request; lives only in memory
const tokenCounts = new WeakMap(); // entry -> tokens
const openConstants = new Set(); // books whose constant entries are unfolded
let icon, badge, panel, summaryText, totalText, groupSwitch, list;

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

/** @param {string[]} details what to write under the title */
function entryRow({ entry, reason, loop }, details) {
	const row = element('button', 'lbm_entry');
	row.type = 'button';
	row.title = entry.content || '(empty content)';

	const lines = loop > 1 ? [...details, `loop ${loop}`] : details;
	const texts = element('span', 'lbm_texts');
	texts.append(element('span', 'lbm_title', entryTitle(entry)));
	if (lines.length) texts.append(element('span', 'lbm_details', lines.join(' · ')));
	row.append(
		element('i', `lbm_reason fa-solid fa-fw ${REASON_ICONS[reason.type] ?? REASON_ICONS.unknown}`),
		texts,
		element('span', 'lbm_tokens', tokenCounts.get(entry)),
	);
	row.addEventListener('click', () => onEntryClick(entry));
	return row;
}

function bookGroup({ label, items }) {
	const { place, triggered, constant } = bookSections(items);
	const placeOf = ({ entry }) => (place ? [] : [entryPlace(entry).label]);
	const nodes = [element('div', 'lbm_group', label)];
	if (place) nodes.push(element('div', 'lbm_place', place));
	nodes.push(...triggered.map((item) => entryRow(item, [reasonText(item.reason), ...placeOf(item)])));
	if (constant.length) {
		const fold = element('details', 'lbm_constant');
		fold.open = openConstants.has(label);
		const line = element('summary', '');
		line.append(
			element('span', 'lbm_constant_label', `Constant (${constant.length})`),
			element('span', 'lbm_tokens', tokenTotal(constant, tokenCounts) ?? undefined),
		);
		fold.append(line, ...constant.map((item) => entryRow(item, placeOf(item))));
		// Remembered on the click, before the browser changes "open": "toggle" comes later, when the list may be a new one
		line.addEventListener('click', () => openConstants[fold.open ? 'delete' : 'add'](label));
		fold.addEventListener('toggle', movePanel);
		nodes.push(fold);
	}
	return nodes;
}

function placeGroup({ label, items }) {
	return [element('div', 'lbm_group', label), ...items.map((item) => entryRow(item, [reasonText(item.reason), item.entry.world]))];
}

/** Only while the panel is open: on a phone the server is busy enough during a reply. */
async function countTokens() {
	if (panel.hidden || !result) return;
	const counted = result;
	const missing = [...result.items, ...result.dropped].map((item) => item.entry).filter((entry) => !tokenCounts.has(entry));
	if (!missing.length) return;
	// An entry whose count fails stays without a number
	await Promise.allSettled(missing.map(async (entry) => {
		tokenCounts.set(entry, await context().getTokenCountAsync(entry.content));
	}));
	if (result === counted) render();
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
	const total = count ? tokenTotal(result.items, tokenCounts) : null;
	summaryText.textContent = summary();
	totalText.textContent = total === null ? '' : `~${total} tokens`;
	groupSwitch.hidden = !count;
	for (const button of groupSwitch.children) button.setAttribute('aria-pressed', String(button.value === groupBy));

	const items = result?.items ?? [];
	const nodes = groupBy === 'book' ? groupByBook(items).flatMap(bookGroup) : groupByPlace(items).flatMap(placeGroup);
	if (dropped.length) {
		nodes.push(
			element('div', 'lbm_group lbm_dropped', `Did not fit into the World Info budget (${dropped.length})`),
			...dropped.map((item) => entryRow(item, [reasonText(item.reason), entryPlace(item.entry).label])),
		);
	}
	const { scrollTop } = list;
	list.replaceChildren(...nodes);
	list.scrollTop = scrollTop;
	movePanel();
}

function setGroupBy(value) {
	settings().groupBy = value;
	context().saveSettingsDebounced();
	render();
	list.scrollTop = 0;
}

function buildPanel() {
	panel = element('div', '');
	panel.id = 'lbm_panel';
	panel.hidden = true;

	summaryText = element('div', 'lbm_summary');
	totalText = element('div', 'lbm_total');
	totalText.title = 'Approximate: counted by SillyTavern, entry by entry';
	const texts = element('div', '');
	texts.append(summaryText, totalText);

	groupSwitch = element('div', 'lbm_switch');
	groupSwitch.setAttribute('role', 'group');
	groupSwitch.setAttribute('aria-label', 'Group entries by');
	for (const [value, text, title] of [['book', 'Book', 'Group by lorebook'], ['place', 'Position', 'Group by position in the prompt']]) {
		const button = element('button', '', text);
		button.type = 'button';
		button.value = value;
		button.title = title;
		button.addEventListener('click', () => setGroupBy(value));
		groupSwitch.append(button);
	}

	const header = element('div', 'lbm_header');
	header.append(texts, groupSwitch);
	list = element('div', 'lbm_list');
	panel.append(header, list);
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
	countTokens();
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

	buildPanel();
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
			countTokens();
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
