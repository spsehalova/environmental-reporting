import { useCallback, useEffect, useRef, useState } from "react";
import "./index.css";
import type { DeviceProperty } from "./lib/types";
import { DevicePanel } from "./components/DevicePanel";
import { CsvExportModal } from "./components/CsvExportModal";
import { SAMPLE_DEVICES } from "./lib/sampleData";

const DEVICES_ENDPOINT = "/api"; // todo: env
const DEVICES_POLL_INTERVAL_MS = 60 * 1000;

// Online rooms first, offline ones pushed to the end. Array.sort is stable,
// so rooms keep the server's order within each group.
const STATE_ORDER: Record<DeviceProperty["state"], number> = { ok: 0, errored: 1, offline: 2 };

export function App() {
	const [devices, setDevices] = useState<Record<string, DeviceProperty>>({});
	const [zoomFactor, setZoomFactor] = useState(1);
	const [csvModalOpen, setCsvModalOpen] = useState(false);
	const [activePage, setActivePage] = useState(0);
	// Only pages within [lo, hi] render their contents; the rest are empty
	// slots. Every page stacks several backdrop-filter layers (progressive blur
	// + card blurs), and with many rooms mounted at once Chrome starts
	// glitching the blurs.
	const [renderRange, setRenderRange] = useState<[number, number]>([-1, 1]);
	const scrollerRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		const zoom = Number(new URLSearchParams(window.location.search).get("zoom"));
		if (Number.isFinite(zoom) && zoom > 0) {
			setZoomFactor(zoom / 100);
		}
	}, []);

	useEffect(() => {
		let cancelled = false;

		async function fetchDevices() {
			try {
				const res = await fetch(DEVICES_ENDPOINT);
				const data: Record<string, DeviceProperty> = await res.json();
				if (!cancelled) {
					setDevices(data);
				}
			} catch {
				// server unreachable; keep showing the last known devices
			}
		}

		fetchDevices();
		const interval = setInterval(fetchDevices, DEVICES_POLL_INTERVAL_MS);
		return () => {
			cancelled = true;
			clearInterval(interval);
		};
	}, []);

	// No real device reachable (sensor offline, or still loading) — fall back
	// to a sample device so the dashboard stays demoable without hardware.
	const usingSample = Object.keys(devices).length === 0 && window.localStorage.getItem("allowSampleData") === "yes";
	const displayDevices = Object.entries(usingSample ? SAMPLE_DEVICES : devices).sort(
		([, a], [, b]) => (STATE_ORDER[a.state] ?? 1) - (STATE_ORDER[b.state] ?? 1),
	);
	const pageCount = displayDevices.length;

	const goToPage = useCallback(
		(page: number) => {
			const scroller = scrollerRef.current;
			if (!scroller || pageCount === 0) return;
			const target = Math.max(0, Math.min(pageCount - 1, page));
			scroller.scrollTo({ left: target * scroller.clientWidth, behavior: "smooth" });
		},
		[pageCount],
	);

	useEffect(() => {
		const scroller = scrollerRef.current;
		if (!scroller) return;
		const onScroll = () => {
			const pos = scroller.scrollLeft / Math.max(1, scroller.clientWidth);
			setActivePage(Math.round(pos));
			// Pages partly on screen are floor(pos)..ceil(pos); keep one more on
			// each side rendered so a page is already painted before it slides in.
			// Functional updates returning the same values let React skip re-renders.
			const lo = Math.floor(pos) - 1;
			const hi = Math.ceil(pos) + 1;
			setRenderRange((prev) => (prev[0] === lo && prev[1] === hi ? prev : [lo, hi]));
		};
		onScroll();
		scroller.addEventListener("scroll", onScroll, { passive: true });
		window.addEventListener("resize", onScroll);
		return () => {
			scroller.removeEventListener("scroll", onScroll);
			window.removeEventListener("resize", onScroll);
		};
	}, []);

	useEffect(() => {
		if (csvModalOpen) return;
		const onKey = (e: KeyboardEvent) => {
			if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
			const target = e.target as HTMLElement | null;
			if (target?.closest("input, textarea, select, [contenteditable]")) return;
			// Always suppress the browser's native arrow-key scrolling of the
			// horizontal scroller: it would page behind an open modal, and
			// otherwise double up with goToPage.
			e.preventDefault();
			// Graph modals portal into #app-root too; don't page behind an open one.
			if (document.querySelector("[data-modal-open]")) return;
			goToPage(activePage + (e.key === "ArrowRight" ? 1 : -1));
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [activePage, goToPage, csvModalOpen]);

	const currentPage = Math.min(activePage, Math.max(0, pageCount - 1));

	return (
		// #app-root is the scaled, non-scrolling frame. Its transform makes it the
		// containing block for every `position: fixed` descendant (modals, pager,
		// CSV button), so it must NOT be the scroller too — otherwise those fixed
		// elements get pinned to page 1 of the scrolled content.
		<div
			id="app-root"
			className="fixed top-0 left-0 overflow-hidden"
			style={{
				width: `${100 / zoomFactor}vw`,
				height: `${100 / zoomFactor}vh`,
				transform: `scale(${zoomFactor})`,
				transformOrigin: "top left",
			}}
		>
			<div ref={scrollerRef} className="no-scrollbar size-full flex overflow-x-auto overflow-y-hidden snap-x snap-mandatory">
				{displayDevices.map(([slug, device], i) => (
					<DevicePanel key={slug} device={device} rendered={i >= renderRange[0] && i <= renderRange[1]} />
				))}
			</div>

			{usingSample && (
				<span className="fixed top-4 left-1/2 z-100 -translate-x-1/2 rounded-full bg-amber-500/90 px-3 py-1 text-xs font-semibold text-black shadow-lg">
					Sample dáta
				</span>
			)}

			<div className="fixed bottom-4 left-1/2 z-100 flex -translate-x-1/2 flex-col items-center gap-2">
				{pageCount > 1 && (
					<nav
						aria-label="Miestnosti"
						className="flex items-center gap-1 rounded-full bg-mist-900/60 px-1.5 py-1 text-sm text-white shadow-lg backdrop-blur-xl"
					>
						<PagerArrow direction="left" disabled={currentPage === 0} onClick={() => goToPage(currentPage - 1)} />
						<span className="min-w-0 max-w-[40vw] truncate px-1 font-medium">{displayDevices[currentPage]?.[1].roomName}</span>
						<div className="flex items-center gap-1.5 px-1">
							{displayDevices.map(([slug, device], i) => (
								<button
									key={slug}
									type="button"
									title={device.roomName}
									aria-label={device.roomName}
									aria-current={i === currentPage ? "page" : undefined}
									onClick={() => goToPage(i)}
									className={`h-2 rounded-full transition-all ${i === currentPage ? "w-5 bg-white" : "w-2 bg-white/40 hover:bg-white/70"} ${device.state === "offline" ? "opacity-50" : ""}`}
								/>
							))}
						</div>
						<PagerArrow
							direction="right"
							disabled={currentPage >= pageCount - 1}
							onClick={() => goToPage(currentPage + 1)}
						/>
					</nav>
				)}

				<button
					type="button"
					onClick={() => setCsvModalOpen(true)}
					className="rounded-full bg-mist-900/60 px-4 py-2 text-sm font-medium text-white shadow-lg backdrop-blur-xl hover:bg-mist-900/80"
				>
					Stiahnuť CSV
				</button>
			</div>

			{csvModalOpen && (
				<CsvExportModal roomNames={displayDevices.map(([slug]) => slug)} onClose={() => setCsvModalOpen(false)} />
			)}
		</div>
	);
}

function PagerArrow({ direction, disabled, onClick }: { direction: "left" | "right"; disabled: boolean; onClick: () => void }) {
	return (
		<button
			type="button"
			onClick={onClick}
			disabled={disabled}
			aria-label={direction === "left" ? "Predchádzajúca miestnosť" : "Ďalšia miestnosť"}
			className="flex size-7 items-center justify-center rounded-full hover:bg-white/15 disabled:opacity-30 disabled:hover:bg-transparent"
		>
			<svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth={2.5}>
				<path d={direction === "left" ? "M15 6l-6 6 6 6" : "M9 6l6 6-6 6"} strokeLinecap="round" strokeLinejoin="round" />
			</svg>
		</button>
	);
}

export default App;
