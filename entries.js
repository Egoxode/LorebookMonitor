// Texts and grouping for the panel. No DOM and no SillyTavern here.

const DEFAULT_DEPTH = 4; // SillyTavern inserts an "@ Depth" entry without a depth at 4
const DEFAULT_ORDER = 100;
const ROLES = ['System', 'User', 'Assistant'];
const NOWHERE = 99; // rank of the entries that SillyTavern inserts nowhere
const NOT_INSERTED = { rank: NOWHERE, label: 'Not inserted: no valid position' };

// entry.position -> place in the prompt. An entry with any other value (or without one) is activated,
// but SillyTavern inserts its text nowhere.
const PLACES = {
	0: { rank: 0, label: 'Before character' },
	1: { rank: 1, label: 'After character' },
	5: { rank: 2, label: 'Before example messages' },
	6: { rank: 3, label: 'After example messages' },
	2: { rank: 4, label: "Before Author's Note" },
	3: { rank: 5, label: "After Author's Note" },
	4: { rank: 6 },
	7: { rank: 7 },
};

export function entryTitle(entry) {
	const comment = String(entry.comment ?? '').trim();
	if (comment) return comment;
	const keys = Array.isArray(entry.key) ? entry.key.join(', ') : '';
	return keys || `Entry ${entry.uid}`;
}

/** @returns {{rank: number, label: string, depth?: number}} */
export function entryPlace(entry) {
	// A string such as "0" or "before_char" is not a position for SillyTavern (it compares strictly)
	const place = typeof entry.position === 'number' ? PLACES[entry.position] : undefined;
	if (!place) return NOT_INSERTED;
	if (entry.position === 4) {
		const depth = entry.depth ?? DEFAULT_DEPTH;
		return { ...place, depth, label: `@ Depth ${depth}, ${ROLES[entry.role ?? 0] ?? ROLES[0]}` };
	}
	if (entry.position === 7) {
		return entry.outletName ? { ...place, label: `Outlet ${entry.outletName}` } : { rank: NOWHERE, label: 'Not inserted: outlet has no name' };
	}
	return place;
}

export function reasonText(reason) {
	switch (reason.type) {
		case 'key': {
			if (!reason.logic) return reason.key;
			return `${reason.key} ${reason.logic} ${reason.secondary.join(', ')}`;
		}
		case 'constant': return 'constant';
		case 'sticky': return 'sticky';
		case 'decorator': return '@@activate';
		case 'external': return 'vector search or another extension';
		default: return 'key unknown';
	}
}

export const REASON_ICONS = {
	key: 'fa-key',
	constant: 'fa-circle-dot',
	sticky: 'fa-thumbtack',
	decorator: 'fa-at',
	external: 'fa-link',
	unknown: 'fa-circle-question',
};

const order = (entry) => entry.order ?? DEFAULT_ORDER;

/** Items in the order in which SillyTavern joins their texts inside one place. */
function promptOrder(items) {
	// Same as SillyTavern: sort by Order descending, then put every text in front of the previous ones,
	// so equal Orders come out reversed. Outlets are the exception: texts are appended.
	const sorted = [...items].sort((a, b) => order(b.entry) - order(a.entry));
	return entryPlace(sorted[0].entry).rank === PLACES[7].rank ? sorted : sorted.reverse();
}

function groupItems(items, keyOf) {
	const groups = new Map();
	for (const item of items) {
		const key = keyOf(item);
		if (!groups.has(key)) groups.set(key, []);
		groups.get(key).push(item);
	}
	return groups;
}

/** One group per place in the prompt, top of the prompt first; deeper "@ Depth" entries come before shallower. */
export function groupByPlace(items) {
	const groups = groupItems(items, (item) => entryPlace(item.entry).label);
	return [...groups]
		.map(([label, list]) => ({ label, place: entryPlace(list[0].entry), items: promptOrder(list) }))
		.sort((a, b) => a.place.rank - b.place.rank
			|| (b.place.depth ?? 0) - (a.place.depth ?? 0)
			|| a.label.localeCompare(b.label))
		.map(({ label, items: list }) => ({ label, items: list }));
}

/** One group per lorebook, by name; inside a book the entries keep the order of groupByPlace(). */
export function groupByBook(items) {
	const inPromptOrder = groupByPlace(items).flatMap((group) => group.items);
	return [...groupItems(inPromptOrder, (item) => item.entry.world)]
		.map(([label, list]) => ({ label, items: list }))
		.sort((a, b) => a.label.localeCompare(b.label));
}

/**
 * How one book is shown: constant entries apart from those that something has triggered.
 * `place` is set if it is the same for the whole book, so that it is written once and not in every row.
 */
export function bookSections(items) {
	const places = new Set(items.map((item) => entryPlace(item.entry).label));
	const isConstant = (item) => item.reason.type === 'constant';
	return {
		place: places.size === 1 ? [...places][0] : null,
		triggered: items.filter((item) => !isConstant(item)),
		constant: items.filter(isConstant),
	};
}

/**
 * Tokens that the entries take in the prompt. Those that SillyTavern inserts nowhere take none.
 * @param {{get: (entry: object) => number | undefined}} counts
 * @returns {number | null} null while some entry has no count
 */
export function tokenTotal(items, counts) {
	let total = 0;
	for (const { entry } of items) {
		if (entryPlace(entry).rank === NOWHERE) continue;
		const count = counts.get(entry);
		if (count === undefined) return null;
		total += count;
	}
	return total;
}

/**
 * Where to put the panel so that it stays next to the icon and inside the window.
 * @param {{left: number, top: number, width: number, height: number}} icon
 * @param {{width: number, height: number}} panel
 * @param {{width: number, height: number}} view
 */
export function placePanel(icon, panel, view, gap = 6) {
	const right = icon.left + icon.width + gap;
	const left = icon.left - gap - panel.width;
	// Grow upwards from an icon in the lower half of the window, downwards from the upper half
	const top = icon.top + icon.height / 2 > view.height / 2 ? icon.top + icon.height - panel.height : icon.top;
	if (right + panel.width <= view.width) return { left: right, top: clamp(top, 0, view.height - panel.height) };
	if (left >= 0) return { left, top: clamp(top, 0, view.height - panel.height) };
	// Narrow screen: no room beside the icon, so above or below it
	const above = icon.top - gap - panel.height;
	return {
		left: clamp(icon.left, 0, view.width - panel.width),
		top: above >= 0 ? above : clamp(icon.top + icon.height + gap, 0, view.height - panel.height),
	};
}

export function clamp(value, min, max) {
	return Math.max(min, Math.min(value, max));
}
