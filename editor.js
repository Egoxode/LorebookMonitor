// Opens one entry in SillyTavern's own lorebook editor. SillyTavern has no function for this, so the page of the
// entry is found through the editor's pagination.
import { loadWorldInfo, openWorldInfoEditor, sortWorldInfoEntries, world_names } from '../../../world-info.js';
import { flashHighlight } from '../../../utils.js';

const TIMEOUT_MS = 5000;
const POLL_MS = 30;

async function waitFor(check) {
	const deadline = Date.now() + TIMEOUT_MS;
	while (!check()) {
		if (Date.now() > deadline) throw new Error('The lorebook editor did not open in time.');
		await new Promise((resolve) => setTimeout(resolve, POLL_MS));
	}
}

/** Pages to look at: the expected one first, then all the others (the editor may sort by fields the file lacks). */
function pagesToTry(entries, uid, pageSize) {
	const sorted = sortWorldInfoEntries(entries.map((e) => ({ ...e, displayIndex: e.displayIndex ?? e.uid })));
	const expected = Math.floor(sorted.findIndex((e) => Number(e.uid) === uid) / pageSize) + 1;
	const all = Array.from({ length: Math.ceil(entries.length / pageSize) }, (_, i) => i + 1);
	return [expected, ...all.filter((page) => page !== expected)];
}

let opening = false;

export async function openEntry(world, entryUid) {
	if (opening) return;
	opening = true;
	try {
		const uid = Number(entryUid);
		if (!world_names.includes(world)) throw new Error(`Lorebook "${world}" no longer exists.`);
		const entries = Object.values((await loadWorldInfo(world))?.entries ?? {});
		if (!entries.some((e) => Number(e.uid) === uid)) throw new Error(`The entry is no longer in "${world}".`);

		const pager = $('#world_info_pagination');
		const list = $('#world_popup_entries_list');
		const pagerData = () => pager.data('pagination');
		// A page is drawn asynchronously. Asking for the next one before that would draw both into the list.
		const drawn = () => waitFor(() => list.is(':visible') && list.find('.world_entry').length > 0);

		const before = pagerData()?.initialized ? pagerData() : null;
		openWorldInfoEditor(world); // also clears the editor's search box, so the entry cannot be filtered out
		await waitFor(() => pagerData()?.initialized && pagerData() !== before);
		await drawn();

		for (const page of pagesToTry(entries, uid, pagerData().model.pageSize)) {
			if (page !== pagerData().model.pageNumber) {
				pager.pagination('go', page);
				await drawn();
			}
			if (pagerData().currentPageData.some((e) => Number(e.uid) === uid)) break;
		}

		const row = list.find(`.world_entry[uid="${uid}"]`);
		if (!row.length) throw new Error('The editor does not show this entry.');
		row.find('.inline-drawer-toggle').first().trigger('click');
		row[0].scrollIntoView({ block: 'center' });
		flashHighlight(row);
	} finally {
		opening = false;
	}
}
