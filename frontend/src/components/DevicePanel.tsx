import { getNiceBackgroundFilter, getNightTintOpacity } from "../lib/niceBackgroundFilter";
import { useRoomImage } from "../lib/useRoomImage";
import type { DeviceProperty } from "../lib/types";
import { IaqCard } from "./IaqCard";
import { CO2Card } from "./CO2Card";
import { PM25Card } from "./PM25Card";
import { HumidityCard } from "./HumidityCard";
import { LuxCard } from "./LuxCard";
import { VOCCard } from "./VOCCard";
import { NoiseCard } from "./NoiseCard";
import { DevicesCard } from "./DevicesCard";
import { PressureCard } from "./PressureCard";
import { MoldRiskCard } from "./MoldRiskCard";
import { HeatIndexCard } from "./HeatIndexCard";

const CARDS = [
	IaqCard,
	CO2Card,
	PM25Card,
	HumidityCard,
	LuxCard,
	VOCCard,
	NoiseCard,
	DevicesCard,
	PressureCard,
	MoldRiskCard,
	HeatIndexCard,
];

interface DevicePanelProps {
	device: DeviceProperty;
	/** False for pages far off screen: only the empty slot is kept (so scroll width and snapping stay intact) and none of its blur layers exist. */
	rendered: boolean;
}

export function DevicePanel({ device, rendered }: DevicePanelProps) {
	return (
		// Outer box: one viewport-sized page. Its transform makes it the containing
		// block for the mobile `position: fixed` blur below, so each page keeps its
		// own blur pinned to the screen bottom instead of all pages' blurs stacking
		// on the viewport.
		<div className="w-full h-full shrink-0 snap-center relative" style={{ transform: "translateZ(0)" }}>
			{rendered && <DevicePanelContent device={device} />}
		</div>
	);
}

function DevicePanelContent({ device }: { device: DeviceProperty }) {
	const measurement = device.latestMeasurement ?? {};
	const roomImage = useRoomImage(device.roomName);

	return (
		<div className="size-full overflow-y-auto overflow-x-hidden lg:flex lg:items-center lg:justify-center">
			<div className="lg:w-[95%] lg:min-h-[90%] lg:h-[90%] w-full min-h-full mx-auto relative lg:rounded-4xl overflow-hidden grid grid-cols-1 lg:grid-cols-3 lg:grid-rows-1">
				<div
					className="absolute inset-0 -z-10 nice-backgound"
					style={{
						filter: getNiceBackgroundFilter(measurement.lux),
						backgroundImage: roomImage ? `url(${roomImage})` : undefined,
					}}
				/>
				<div
					className="absolute inset-0 -z-10 transition-opacity duration-1000"
					style={{
						backgroundColor: "#1c3a66",
						mixBlendMode: "overlay",
						opacity: getNightTintOpacity(measurement.lux),
					}}
				/>
				<div className="progressive-blur-container">
					<div className="blur-filter"></div>
					<div className="blur-filter"></div>
					<div className="blur-filter"></div>
					<div className="blur-filter"></div>
					<div className="blur-filter"></div>
					<div className="blur-filter"></div>
					<div className="blur-filter"></div>
					<div className="gradient"></div>
				</div>

				<div className="absolute inset-0 z-50">
					<div className="size-2 rounded-full" style={{ backgroundColor: device.state == "ok" ? "#00ff00" : "#ffffff" }} />
				</div>

				<div className="flex flex-col justify-center content-center p-6 sm:p-8 text-center gap-2 sm:gap-3 z-100 text-shadow-lg tempback">
					<p className="text-2xl sm:text-3xl">{device.roomName}</p>
					<p className="text-7xl sm:text-8xl lg:text-9xl">{measurement.temperature?.toFixed(0)}°</p>
					<p className="text-lg sm:text-xl">abcd</p>
				</div>
				<div className="lg:col-span-2 lg:row-span-2 lg:flex lg:items-center lg:justify-center content-center p-4 pt-0 pb-32 lg:p-0 z-100">
					<div className="w-full max-w-[734px] mx-auto gap-2.5 grid grid-cols-2 sm:grid-cols-[repeat(auto-fit,minmax(140px,150px))] lg:grid-cols-[repeat(auto-fit,minmax(140px,176px))] justify-center">
						{CARDS.map((Card, i) => (
							<Card key={i} measurement={measurement} roomName={device.roomName} />
						))}
					</div>
				</div>
			</div>
		</div>
	);
}
