// Lorebook Monitor - SillyTavern extension.
// Shows which lorebook entries went into the last request and why. Nothing is written into chats.
import { startMonitor } from './monitor.js';
import {
	REASON_ICONS, bookSections, entryPlace, entryTitle, groupByBook, groupByPlace, placePanel, reasonText, roomBeside, tokenTotal,
} from './entries.js';
import { openEntry } from './editor.js';

const MODULE = 'LorebookMonitor';

const context = () => SillyTavern.getContext();

let result = null; // { chatId, items, dropped } of the last request; lives only in memory
const tokenCounts = new WeakMap(); // entry -> tokens
const openConstants = new Set(); // books whose constant entries are unfolded
let menuBox, menuItem, menuCount;
let panel, summaryText, totalText, groupSwitch, list;

function settings() {
	const all = context().extensionSettings;
	if (!all[MODULE] || typeof all[MODULE] !== 'object') all[MODULE] = {};
	const own = all[MODULE];
	if (!['book', 'place'].includes(own.groupBy)) own.groupBy = 'book';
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

const messageBox = () => document.getElementById('send_form').getBoundingClientRect();

async function onEntryClick(entry) {
	// The editor is as wide as the chat: a panel that does not fit beside the chat (always so on a phone) would cover it
	if (roomBeside(messageBox()) === null) togglePanel(false);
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
	menuCount.textContent = count || dropped.length ? `(${count})` : '';
	menuItem.classList.toggle('lbm_warning', dropped.length > 0);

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
	const texts = element('div', 'lbm_counts');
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

	const close = element('button', 'lbm_close');
	close.append(element('i', 'fa-solid fa-xmark'));
	close.type = 'button';
	close.title = 'Close';
	close.addEventListener('click', () => togglePanel(false));

	const header = element('div', 'lbm_header');
	header.append(texts, groupSwitch, close);
	list = element('div', 'lbm_list');
	panel.append(header, list);
}

function movePanel() {
	if (panel.hidden) return;
	const form = messageBox();
	const room = roomBeside(form);
	panel.style.maxWidth = room === null ? '' : `${room}px`; // before measuring: a narrower panel is higher
	const { left, top } = placePanel(form, { width: panel.offsetWidth, height: panel.offsetHeight });
	panel.style.left = `${left}px`;
	panel.style.top = `${top}px`;
}

function togglePanel(open = panel.hidden) {
	panel.hidden = !open;
	movePanel();
	countTokens();
}

// ---------------------------------------------------------------- menu

/** An item of the magic wand menu. SillyTavern closes the menu itself after a click. */
function buildMenuItem() {
	menuBox = element('div', 'extension_container');
	menuBox.id = 'lbm_menu_box';
	menuItem = element('div', 'list-group-item flex-container flexGap5');
	menuItem.id = 'lbm_menu';
	menuItem.title = 'Show or hide the lorebook entries of the last request';
	menuCount = element('span', 'lbm_menu_count');
	menuItem.append(element('div', 'fa-solid fa-book-open extensionsMenuExtensionButton'), element('span', '', 'Lorebook Monitor'), menuCount);
	menuItem.addEventListener('click', () => togglePanel());
	menuBox.append(menuItem);
	document.getElementById('extensionsMenu').append(menuBox);
}

/** @param {string | undefined} chatId nothing while no chat is open */
function showInMenu(chatId) {
	menuBox.hidden = !chatId;
	if (!chatId) togglePanel(false);
}

// ---------------------------------------------------------------- start

function init() {
	if (document.getElementById('lorebook_monitor')) return;
	const root = element('div', '');
	root.id = 'lorebook_monitor';

	buildPanel();
	root.append(panel);
	// SillyTavern closes an open drawer on any press outside it. Without this a click on an entry would first
	// close the lorebook editor that it is about to use.
	for (const event of ['mousedown', 'touchstart']) {
		root.addEventListener(event, (e) => e.stopPropagation(), { passive: true });
	}
	document.body.append(root);

	buildMenuItem();
	window.addEventListener('resize', movePanel);
	new ResizeObserver(movePanel).observe(document.getElementById('send_form')); // it grows with the message
	render();

	const { eventSource, eventTypes, getCurrentChatId } = context();
	showInMenu(getCurrentChatId());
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
		showInMenu(chatId);
	});
}

init();
