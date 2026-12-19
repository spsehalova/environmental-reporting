import { useEffect, useState } from "react";

const EXTENSIONS = ["jpg", "jpeg", "png", "webp"];

// Lookup results per room (null = no custom image). Pages far off screen are
// unmounted (see DevicePanel), so without this a page sliding back into view
// would flash the default background while the lookup re-ran.
const cache = new Map<string, string | null>();

// Drop an image named after the room (e.g. roomImages/NEJ1.jpg) to give that
// room a custom background. Falls back to the default .nice-backgound image
// (set in index.css) when no matching file exists.
export function useRoomImage(roomName: string): string | null {
	const [url, setUrl] = useState<string | null>(() => cache.get(roomName) ?? null);

	useEffect(() => {
		if (cache.has(roomName)) {
			setUrl(cache.get(roomName) ?? null);
			return;
		}
		let cancelled = false;
		setUrl(null);

		async function findImage() {
			for (const ext of EXTENSIONS) {
				const candidate = `/roomImages/${encodeURIComponent(roomName)}.${ext}`;
				const found = await new Promise<boolean>((resolve) => {
					const img = new Image();
					img.onload = () => resolve(true);
					img.onerror = () => resolve(false);
					img.src = candidate;
				});
				if (cancelled) return;
				if (found) {
					cache.set(roomName, candidate);
					setUrl(candidate);
					return;
				}
			}
			cache.set(roomName, null);
		}

		findImage();
		return () => {
			cancelled = true;
		};
	}, [roomName]);

	return url;
}
