#pragma once

struct NoiseStats {
	float leqDbA; // energy-average A-weighted SPL over the window since the last take
	float lmaxDbA; // peak block A-weighted SPL over the window since the last take
};

bool initNoiseLevel();

/**
 * Drains the accumulated A-weighted noise stats since the last call and
 * resets the accumulators. Call this once per reporting window (e.g. right
 * before an MQTT publish) so leqDbA reflects the energy average over that
 * whole window -- calling it more often just shrinks the window.
 * @return false (out left untouched) if no block has completed yet.
 */
bool takeNoiseStats(NoiseStats &out);
