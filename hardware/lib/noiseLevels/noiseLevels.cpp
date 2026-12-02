#include "noiseLevels.h"
#include "pins.h"
#include <driver/i2s.h>
#include <freertos/FreeRTOS.h>
#include <freertos/task.h>
#include <cmath>

namespace {
	constexpr i2s_port_t MIC_I2S_PORT = I2S_NUM_0;
	constexpr int SAMPLE_RATE = 48000; // SCK = 64 * fs = 3.072 MHz (datasheet max 3.2 MHz)
	constexpr int CHUNK = 480; // 10 ms
	constexpr int CHUNKS_PER_BLOCK = 12; // 120 ms
	constexpr int STARTUP_CHUNKS = 50; // discard 500 ms: mic start-up zeros + filter settling

	constexpr double FULL_SCALE = 8388608.0; // 2^23
	// 94 dB SPL -> -26 dBFS, where 0 dBFS is a full-scale SINE (RMS = -3.01 dB re FULL_SCALE)
	constexpr double SPL_OFFSET_DB = 94.0 + 26.0 + 3.0103;
	constexpr float CAL_OFFSET_DB = 0.0f; // per-station calibration

	struct Biquad {
		float b0, b1, b2, a1, a2;
		float z1, z2;
		float process(float x) {
			float y = b0 * x + z1;
			z1 = b1 * x - a1 * y + z2;
			z2 = b2 * x - a2 * y;
			return y;
		}
	};

	// A-weighting, bilinear transform, valid for 48 kHz only
	Biquad aWeight[] = {
		{0.2341830426f, 0.4683660852f, 0.2341830426f, -0.2245584581f, 0.0126066253f, 0, 0},
		{1.0f, -2.0f, 1.0f, -1.8938704947f, 0.8951597691f, 0, 0},
		{1.0f, -2.0f, 1.0f, -1.9946144560f, 0.9946217070f, 0, 0},
	};

	portMUX_TYPE statsLock = portMUX_INITIALIZER_UNLOCKED;
	double energySum = 0; // sum of block mean squares
	double energyMax = 0;
	uint32_t blockCount = 0;

	float toDbA(double meanSquare) {
		if (meanSquare < 1.0)
			meanSquare = 1.0; // avoid log(0)
		return (float)(10.0 * log10(meanSquare / (FULL_SCALE * FULL_SCALE)) + SPL_OFFSET_DB) + CAL_OFFSET_DB;
	}

	void noiseTask(void *) {
		static int32_t samples[CHUNK];
		int skip = STARTUP_CHUNKS;
		int chunks = 0;
		int sampleCount = 0;
		double blockSquares = 0;

		for (;;) {
			size_t bytesRead = 0;
			if (i2s_read(MIC_I2S_PORT, samples, sizeof(samples), &bytesRead, portMAX_DELAY) != ESP_OK) {
				vTaskDelay(pdMS_TO_TICKS(10));
				continue;
			}
			int count = bytesRead / sizeof(int32_t);

			float chunkSquares = 0;
			for (int i = 0; i < count; i++) {
				float v = (float)(samples[i] >> 8); // 24-bit sample, sign-extended
				for (Biquad &f : aWeight)
					v = f.process(v); // also removes DC
				chunkSquares += v * v;
			}
			if (skip > 0) {
				skip--;
				continue;
			}

			blockSquares += chunkSquares;
			sampleCount += count;
			if (++chunks < CHUNKS_PER_BLOCK || sampleCount == 0)
				continue;

			double meanSquare = blockSquares / sampleCount;
			portENTER_CRITICAL(&statsLock);
			energySum += meanSquare;
			if (meanSquare > energyMax)
				energyMax = meanSquare;
			blockCount++;
			portEXIT_CRITICAL(&statsLock);

			chunks = 0;
			sampleCount = 0;
			blockSquares = 0;
		}
	}
}

bool initNoiseLevel() {
	i2s_config_t i2sConfig = {};
	i2sConfig.mode = (i2s_mode_t)(I2S_MODE_MASTER | I2S_MODE_RX);
	i2sConfig.sample_rate = SAMPLE_RATE;
	i2sConfig.bits_per_sample = I2S_BITS_PER_SAMPLE_32BIT;
	i2sConfig.channel_format = I2S_CHANNEL_FMT_ONLY_LEFT; // L/R tied to GND
	i2sConfig.communication_format = I2S_COMM_FORMAT_STAND_I2S;
	i2sConfig.intr_alloc_flags = ESP_INTR_FLAG_LEVEL1;
	i2sConfig.dma_buf_count = 8;
	i2sConfig.dma_buf_len = CHUNK; // 80 ms of headroom in total
	i2sConfig.use_apll = false;

	i2s_pin_config_t pinConfig = {};
	pinConfig.mck_io_num = I2S_PIN_NO_CHANGE;
	pinConfig.bck_io_num = PIN_MIC_SCK;
	pinConfig.ws_io_num = PIN_MIC_WS;
	pinConfig.data_out_num = I2S_PIN_NO_CHANGE;
	pinConfig.data_in_num = PIN_MIC_SD;

	if (i2s_driver_install(MIC_I2S_PORT, &i2sConfig, 0, nullptr) != ESP_OK)
		return false;
	if (i2s_set_pin(MIC_I2S_PORT, &pinConfig) != ESP_OK)
		return false;
	return xTaskCreate(noiseTask, "noise", 4096, nullptr, 5, nullptr) == pdPASS;
}

bool takeNoiseStats(NoiseStats &out) {
	portENTER_CRITICAL(&statsLock);
	double sum = energySum, max = energyMax;
	uint32_t n = blockCount;
	energySum = 0;
	energyMax = 0;
	blockCount = 0;
	portEXIT_CRITICAL(&statsLock);

	if (n == 0)
		return false;
	out.leqDbA = toDbA(sum / n);
	out.lmaxDbA = toDbA(max);
	return true;
}
