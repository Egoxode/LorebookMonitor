// Watches SillyTavern's World Info scan and reports which entries went into the last request and why.
//
// The entries, scan loops and budget come from SillyTavern events. The keyword that matched is written only to
// the browser console, so console.debug is wrapped while a scan of a real request runs, and only then.
// Every fact is tied to the entry object itself, not to its UID: a dry run scans its own copies of the entries,
// so it can never leak into the result, and neither can another book with the same UIDs.

const ENTRY_LINE = /^\[WI\] Entry (\d+)$/;
const PRIMARY_THEN_SECONDARY = 'Entry with primary key match';

// SillyTavern's console text -> reason. Anything that is not here ends up as "unknown", never as a guess.
const PLAIN_REASONS = {
	'activated by @@activate decorator': 'decorator',
	'externally activated': 'external',
	'activated because of constant': 'constant',
	'activated because active sticky': 'sticky',
};
const SECONDARY_LOGIC = {
	'activated. (AND ANY) Found match secondary keyword': 'AND ANY',
	'activated. (NOT ALL) Found not matching secondary keyword': 'NOT ALL',
	'activated. (NOT ANY) No secondary keywords found': 'NOT ANY',
	'activated. (AND ALL) All secondary keywords found': 'AND ALL',
};

const entryId = (entry) => `${entry.world}\n${entry.uid}`;

/** Turns the console lines of one scan into { type, key, logic, secondary } per entry object. */
export class ReasonReader {
	#reasons = new WeakMap();
	#entry = null; // the entry whose lines are being printed now
	#key = null; // its primary key, while the secondary keys are still being checked

	get(entry) {
		return this.#reasons.get(entry);
	}

	/** @param {any[]} args arguments of one console.debug call */
	read(args) {
		const line = typeof args[0] === 'string' && ENTRY_LINE.exec(args[0]);
		if (!line || typeof args[1] !== 'string') return;
		const [, text, value] = args;

		// "from 'Book' processing" opens the lines of an entry and is the only one that carries the entry itself
		if (text.endsWith(' processing') && value && typeof value === 'object') {
			this.#entry = value;
			this.#key = null;
			return;
		}
		if (!this.#entry || Number(this.#entry.uid) !== Number(line[1])) return;

		if (text === 'activated by primary key match') {
			this.#set({ type: 'key', key: String(value) });
		} else if (text === PRIMARY_THEN_SECONDARY) {
			this.#key = String(value);
		} else if (Object.hasOwn(SECONDARY_LOGIC, text) && this.#key !== null) {
			const secondary = (Array.isArray(value) ? value : [value]).map(String);
			this.#set({ type: 'key', key: this.#key, logic: SECONDARY_LOGIC[text], secondary });
		} else if (Object.hasOwn(PLAIN_REASONS, text)) {
			this.#set({ type: PLAIN_REASONS[text] });
		}
	}

	#set(reason) {
		this.#reasons.set(this.#entry, reason);
	}
}

/** Calls `onLine(args)` for every console.debug call between start() and stop(). */
export class ConsoleTap {
	#onLine;
	#wrapper = null;
	#previous = null;
	#active = false;

	constructor(onLine) {
		this.#onLine = onLine;
	}

	start() {
		this.#active = true;
		if (this.#wrapper) return; // still in the chain, see stop()
		const previous = console.debug;
		const tap = this;
		this.#previous = previous;
		this.#wrapper = function (...args) {
			if (tap.#active) {
				try { tap.#onLine(args); } catch { /* never break the caller's logging */ }
			}
			return previous.apply(this, args);
		};
		console.debug = this.#wrapper;
	}

	stop() {
		this.#active = false;
		// Somebody else may have wrapped console.debug after us. Then our wrapper stays as a pass-through:
		// restoring the old function would silently remove theirs.
		if (this.#wrapper && console.debug === this.#wrapper) {
			console.debug = this.#previous;
			this.#wrapper = null;
			this.#previous = null;
		}
	}
}

/**
 * @typedef {object} MonitorItem
 * @property {object} entry the World Info entry as SillyTavern used it
 * @property {{type: string, key?: string, logic?: string, secondary?: string[]}} reason
 * @property {number} loop number of the scan loop that activated the entry (1 is the first)
 */

/**
 * @param {object} options
 * @param {object} options.eventSource SillyTavern's event emitter
 * @param {Record<string, string>} options.eventTypes
 * @param {(result: {items: MonitorItem[], dropped: MonitorItem[]}) => void} options.onResult
 *   called once per real request; `dropped` are the entries that did not fit into the World Info budget
 */
export function startMonitor({ eventSource, eventTypes, onResult }) {
	const reader = new ReasonReader();
	const tap = new ConsoleTap((args) => reader.read(args));

	let request = null; // the real request being built: { activated, lastScan }
	const scans = new WeakMap(); // map of activated entries (one per scan) -> { loops, dropped }
	const scanOf = new WeakMap(); // activated entry -> its scan

	const item = (entry, scan) => ({
		entry,
		reason: scan?.reasons.get(entry) ?? { type: entry.constant ? 'constant' : 'unknown' },
		loop: scan?.loops.get(entry) ?? 1,
	});

	function onStarted(type, _options, dryRun) {
		if (dryRun) return;
		tap.stop(); // the previous request may have been aborted halfway
		request = type === 'quiet' ? null : { activated: null, lastScan: null };
	}

	function onScanStarting() {
		if (request) tap.start();
	}

	function onScanLoop({ state, new: found, activated, sortedEntries }) {
		if (!request) return;
		let scan = scans.get(activated.entries);
		if (!scan) {
			scan = { loops: new Map(), reasons: new Map(), dropped: new Set(), size: 0 };
			scans.set(activated.entries, scan);
		}
		for (const entry of found.successful) {
			if (scan.loops.has(entry)) continue;
			scan.loops.set(entry, state.loopCount);
			// An entry activated by another extension is that extension's own object: look at the scanned one
			const scanned = reader.get(entry) ? entry : sortedEntries.find((e) => entryId(e) === entryId(entry));
			const reason = scanned && reader.get(scanned);
			if (reason) scan.reasons.set(entry, reason);
		}
		const added = new Set(activated.entries.values());
		for (const entry of found.successful) {
			if (added.has(entry)) {
				scanOf.set(entry, scan);
				scan.dropped.delete(entry);
			} else {
				scan.dropped.add(entry);
			}
		}
		scan.size = added.size;
		request.lastScan = scan;
	}

	function onActivated(entries) {
		tap.stop();
		if (request) request.activated = [...entries];
	}

	function onRequestReady(_data, dryRun) {
		if (dryRun || !request) return;
		tap.stop();
		const { activated, lastScan } = request;
		request = null;
		// SillyTavern sends no "activated" event when nothing was activated
		const entries = activated ?? [];
		const scan = entries.map((e) => scanOf.get(e)).find(Boolean) ?? (lastScan?.size === 0 ? lastScan : null);
		onResult({
			items: entries.map((entry) => item(entry, scan)),
			dropped: [...(scan?.dropped ?? [])].map((entry) => item(entry, scan)),
		});
	}

	const listeners = [
		[eventTypes.GENERATION_STARTED, onStarted],
		[eventTypes.WORLDINFO_ENTRIES_LOADED, onScanStarting],
		[eventTypes.WORLDINFO_SCAN_DONE, onScanLoop],
		[eventTypes.WORLD_INFO_ACTIVATED, onActivated],
		[eventTypes.GENERATE_AFTER_DATA, onRequestReady],
	];
	for (const [event, listener] of listeners) eventSource.on(event, listener);
}
