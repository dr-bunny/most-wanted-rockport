#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <string>
#include <thread>
#include <vector>

namespace fs = std::filesystem;

static uint32_t crcTable[256];
static void initCrc() {
  for (uint32_t i = 0; i < 256; i++) {
    uint32_t c = i;
    for (int k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320u ^ (c >> 1)) : (c >> 1);
    crcTable[i] = c;
  }
}
static uint32_t crc32Update(uint32_t crc, const uint8_t* data, size_t len) {
  crc ^= 0xFFFFFFFFu;
  for (size_t i = 0; i < len; i++) crc = crcTable[(crc ^ data[i]) & 0xFFu] ^ (crc >> 8);
  return crc ^ 0xFFFFFFFFu;
}
static void writeBE32(std::vector<uint8_t>& out, uint32_t v) {
  out.push_back((v >> 24) & 0xFF);
  out.push_back((v >> 16) & 0xFF);
  out.push_back((v >> 8) & 0xFF);
  out.push_back(v & 0xFF);
}
static void appendChunk(std::vector<uint8_t>& out, const char type[4], const uint8_t* data, size_t len) {
  writeBE32(out, (uint32_t)len);
  size_t typePos = out.size();
  out.insert(out.end(), type, type + 4);
  if (len > 0) out.insert(out.end(), data, data + len);
  uint32_t crc = crc32Update(0, out.data() + typePos, 4 + len);
  writeBE32(out, crc);
}

// Writes a 100% spec-compliant uncompressed-deflate RGBA PNG (fast decode on Android, zero compression overhead)
static void writePNG(const fs::path& path, int w, int h, const std::vector<uint8_t>& rgba) {
  fs::create_directories(path.parent_path());
  const size_t rowBytes = (size_t)w * 4 + 1;
  const size_t rawLen = rowBytes * (size_t)h;

  std::vector<uint8_t> raw(rawLen);
  uint32_t s1 = 1, s2 = 0;
  for (int y = 0; y < h; y++) {
    uint8_t* dst = raw.data() + (size_t)y * rowBytes;
    dst[0] = 0; // filter None
    std::memcpy(dst + 1, rgba.data() + (size_t)y * w * 4, (size_t)w * 4);
    for (size_t i = 0; i < rowBytes; i++) {
      s1 += dst[i];
      if (s1 >= 65521u) s1 -= 65521u;
      s2 += s1;
      if (s2 >= 65521u) s2 -= 65521u;
    }
  }
  uint32_t adler = (s2 << 16) | s1;

  // Zlib stream using uncompressed stored blocks (max 65535 bytes per block)
  const size_t maxBlk = 65535;
  size_t numBlocks = (rawLen + maxBlk - 1) / maxBlk;
  std::vector<uint8_t> zlib;
  zlib.reserve(rawLen + numBlocks * 5 + 16);
  zlib.push_back(0x78); // CMF
  zlib.push_back(0x01); // FLG
  size_t off = 0;
  while (off < rawLen) {
    size_t chunk = std::min(maxBlk, rawLen - off);
    uint8_t bfinal = (off + chunk >= rawLen) ? 1 : 0;
    zlib.push_back(bfinal);
    uint16_t len16 = (uint16_t)chunk;
    uint16_t nlen16 = (uint16_t)(~len16);
    zlib.push_back(len16 & 0xFF); zlib.push_back(len16 >> 8);
    zlib.push_back(nlen16 & 0xFF); zlib.push_back(nlen16 >> 8);
    zlib.insert(zlib.end(), raw.data() + off, raw.data() + off + chunk);
    off += chunk;
  }
  writeBE32(zlib, adler);

  std::vector<uint8_t> png;
  png.reserve(zlib.size() + 128);
  const uint8_t sig[8] = {137, 80, 78, 71, 13, 10, 26, 10};
  png.insert(png.end(), sig, sig + 8);
  std::vector<uint8_t> ihdr;
  writeBE32(ihdr, (uint32_t)w);
  writeBE32(ihdr, (uint32_t)h);
  ihdr.push_back(8); // bit depth
  ihdr.push_back(6); // RGBA
  ihdr.push_back(0); ihdr.push_back(0); ihdr.push_back(0);
  appendChunk(png, "IHDR", ihdr.data(), ihdr.size());
  appendChunk(png, "IDAT", zlib.data(), zlib.size());
  appendChunk(png, "IEND", nullptr, 0);

  std::ofstream f(path, std::ios::binary);
  f.write((const char*)png.data(), (std::streamsize)png.size());
}

static inline float hash2(int x, int y, uint32_t seed) {
  uint32_t h = (uint32_t)x * 374761393u + (uint32_t)y * 668265263u + seed * 1442695041u;
  h = (h ^ (h >> 13)) * 1274126177u;
  return ((h ^ (h >> 16)) & 0x00FFFFFFu) / 16777216.0f;
}
static inline float smoothNoise(float x, float y, int period, uint32_t seed) {
  int xi = (int)std::floor(x), yi = (int)std::floor(y);
  float xf = x - xi, yf = y - yi;
  float u = xf * xf * (3.0f - 2.0f * xf);
  float v = yf * yf * (3.0f - 2.0f * yf);
  int x0 = ((xi % period) + period) % period;
  int y0 = ((yi % period) + period) % period;
  int x1 = (x0 + 1) % period;
  int y1 = (y0 + 1) % period;
  float a = hash2(x0, y0, seed), b = hash2(x1, y0, seed);
  float c = hash2(x0, y1, seed), d = hash2(x1, y1, seed);
  return (a + (b - a) * u) * (1.0f - v) + (c + (d - c) * u) * v;
}
static inline float tileFbm(float u, float v, int baseFreq, int octaves, uint32_t seed) {
  float sum = 0.0f, amp = 0.5f, norm = 0.0f;
  int freq = baseFreq;
  for (int i = 0; i < octaves; i++) {
    sum += smoothNoise(u * freq, v * freq, freq, seed + i * 31u) * amp;
    norm += amp;
    amp *= 0.5f;
    freq *= 2;
  }
  return sum / norm;
}
static inline uint8_t clampU8(float v) {
  return (uint8_t)std::max(0, std::min(255, (int)(v * 255.0f)));
}

// Bake 2K PBR Track Pack (Albedo + Sobel Normal + Wet Puddle Roughness + Neon Glass City Facade + Billboard Atlas)
static void bakeTrackPack(const fs::path& baseDir, const std::string& id, uint32_t seed, float rTint, float gTint, float bTint) {
  const int N = 2048;
  fs::path dir = baseDir / id;
  std::vector<float> height(N * N);
  std::vector<uint8_t> albedo(N * N * 4);
  std::vector<uint8_t> rough(N * N * 4);

  for (int y = 0; y < N; y++) {
    float v = (float)y / N;
    for (int x = 0; x < N; x++) {
      float u = (float)x / N;
      float grain = tileFbm(u, v, 32, 4, seed);
      float fine = hash2(x, y, seed + 99u);
      float crackField = std::abs(tileFbm(u, v, 8, 3, seed + 555u) - 0.5f);
      float crack = crackField < 0.018f ? (1.0f - crackField / 0.018f) : 0.0f;

      float h = grain * 0.65f + fine * 0.25f - crack * 0.48f;
      height[y * N + x] = h;

      float baseV = (0.19f + grain * 0.16f + fine * 0.05f) * (1.0f - crack * 0.65f);
      size_t idx = ((size_t)y * N + x) * 4;
      albedo[idx + 0] = clampU8(baseV * rTint);
      albedo[idx + 1] = clampU8(baseV * gTint);
      albedo[idx + 2] = clampU8(baseV * bTint);
      albedo[idx + 3] = 255;

      // Wet rain puddles (elongated along road V axis)
      float pud = tileFbm(u * 1.4f, v * 0.6f, 6, 4, seed + 777u);
      float puddleMask = std::max(0.0f, std::min(1.0f, (pud - 0.36f) * 2.4f));
      rough[idx + 0] = clampU8(puddleMask);
      rough[idx + 1] = clampU8(1.0f - puddleMask * 0.85f);
      rough[idx + 2] = clampU8(crack);
      rough[idx + 3] = 255;
    }
  }
  writePNG(dir / "road_albedo.png", N, N, albedo);
  writePNG(dir / "road_rough.png", N, N, rough);

  // Tangent-space Normal Map via Sobel operator on heightfield
  std::vector<uint8_t> normal(N * N * 4);
  for (int y = 0; y < N; y++) {
    int ym = (y - 1 + N) % N, yp = (y + 1) % N;
    for (int x = 0; x < N; x++) {
      int xm = (x - 1 + N) % N, xp = (x + 1) % N;
      float dx = (height[y * N + xm] - height[y * N + xp]) * 2.8f;
      float dy = (height[ym * N + x] - height[yp * N + x]) * 2.8f;
      float dz = 1.0f;
      float inv = 1.0f / std::sqrt(dx * dx + dy * dy + dz * dz);
      size_t idx = ((size_t)y * N + x) * 4;
      normal[idx + 0] = clampU8(dx * inv * 0.5f + 0.5f);
      normal[idx + 1] = clampU8(dy * inv * 0.5f + 0.5f);
      normal[idx + 2] = clampU8(dz * inv * 0.5f + 0.5f);
      normal[idx + 3] = 255;
    }
  }
  writePNG(dir / "road_normal.png", N, N, normal);

  // 2K Illuminated Glass Skyscraper Curtain-Wall Facade
  std::vector<uint8_t> city(N * N * 4);
  const int cols = 32, rows = 48;
  for (int y = 0; y < N; y++) {
    int ry = (y * rows) / N;
    float fy = (float)(y * rows % N) / N;
    for (int x = 0; x < N; x++) {
      int cx = (x * cols) / N;
      float fx = (float)(x * cols % N) / N;
      size_t idx = ((size_t)y * N + x) * 4;
      bool mullion = (fx < 0.10f || fx > 0.90f || fy < 0.14f || fy > 0.86f);
      if (mullion) {
        city[idx + 0] = 18; city[idx + 1] = 22; city[idx + 2] = 32; city[idx + 3] = 255;
      } else {
        float h = hash2(cx, ry, seed + 1234u);
        if (h > 0.64f) {
          float pal = hash2(cx * 3, ry * 7, seed + 5678u);
          float blind = 0.72f + 0.28f * std::sin(fy * 12.0f);
          float r, g, b;
          if (pal < 0.40f) { r = 1.0f; g = 0.74f; b = 0.34f; }
          else if (pal < 0.72f) { r = 0.26f; g = 0.86f; b = 1.0f; }
          else if (pal < 0.88f) { r = 0.96f; g = 0.94f; b = 0.90f; }
          else { r = 1.0f; g = 0.24f; b = 0.62f; }
          city[idx + 0] = clampU8(r * blind);
          city[idx + 1] = clampU8(g * blind);
          city[idx + 2] = clampU8(b * blind);
          city[idx + 3] = 255;
        } else {
          float refl = 0.08f + 0.10f * (1.0f - fy) + 0.05f * h;
          city[idx + 0] = clampU8(refl * 0.75f);
          city[idx + 1] = clampU8(refl * 0.95f);
          city[idx + 2] = clampU8(refl * 1.45f);
          city[idx + 3] = 255;
        }
      }
    }
  }
  writePNG(dir / "city_facade.png", N, N, city);

  // 2K Neon Billboard & Signage Texture Atlas
  std::vector<uint8_t> bb(N * N * 4);
  for (int y = 0; y < N; y++) {
    float v = (float)y / N;
    for (int x = 0; x < N; x++) {
      float u = (float)x / N;
      float diag = std::sin((u * 8.0f + v * 3.0f) * 3.14159f) * 0.5f + 0.5f;
      float border = (u < 0.03f || u > 0.97f || v < 0.05f || v > 0.95f) ? 1.0f : 0.0f;
      float scan = 0.88f + 0.12f * std::sin(y * 0.75f);
      size_t idx = ((size_t)y * N + x) * 4;
      float r = (0.08f + 0.75f * diag * rTint + border * 0.95f) * scan;
      float g = (0.06f + 0.55f * (1.0f - diag) * gTint + border * 0.75f) * scan;
      float b = (0.14f + 0.88f * (1.0f - diag) * bTint + border * 0.98f) * scan;
      bb[idx + 0] = clampU8(r); bb[idx + 1] = clampU8(g); bb[idx + 2] = clampU8(b); bb[idx + 3] = 255;
    }
  }
  writePNG(dir / "billboard_atlas.png", N, N, bb);
}

// Bake 6-Face 1024x1024 Rainy Neon Dusk CubeMap HDRI
static void bakeEnvCube(const fs::path& baseDir) {
  const int S = 1024;
  fs::path dir = baseDir / "env";
  const char* names[6] = {"px", "nx", "py", "ny", "pz", "nz"};
  for (int f = 0; f < 6; f++) {
    std::vector<uint8_t> img(S * S * 4);
    for (int y = 0; y < S; y++) {
      float v = (float)y / S;
      for (int x = 0; x < S; x++) {
        float u = (float)x / S;
        float r = 0.03f, g = 0.05f, b = 0.12f;
        if (f == 2) {
          // +Y Sky zenith + bright overhead highway lightboxes for gleaming car roof reflections
          float cl = tileFbm(u, v, 4, 4, 888u);
          r = 0.05f + cl * 0.12f; g = 0.08f + cl * 0.15f; b = 0.22f + cl * 0.24f;
          if ((v > 0.16f && v < 0.23f && u > 0.10f && u < 0.90f)) { r = 1.0f; g = 0.85f; b = 0.62f; }
          if ((v > 0.77f && v < 0.84f && u > 0.10f && u < 0.90f)) { r = 0.35f; g = 0.88f; b = 1.0f; }
        } else if (f == 3) {
          r = 0.05f; g = 0.06f; b = 0.10f;
        } else {
          // Side faces: dramatic Rainy Neon Dusk twilight + glowing neon skyline horizon!
          float h = 1.0f - v; // 1 top -> 0 bottom
          if (h > 0.50f) {
            float t = (h - 0.50f) * 2.0f;
            float cl = tileFbm(u, t, 5, 4, 400u + f * 17u);
            r = (0.72f * (1.0f - t) + 0.04f * t) * (0.7f + 0.4f * cl);
            g = (0.28f * (1.0f - t) + 0.06f * t) * (0.7f + 0.4f * cl);
            b = (0.38f * (1.0f - t) + 0.18f * t) * (0.7f + 0.4f * cl);
          } else {
            float t = h * 2.0f;
            r = 0.04f + 0.18f * t; g = 0.05f + 0.12f * t; b = 0.09f + 0.22f * t;
          }
          // Glowing neon skyline strip right at horizon (reflects vividly across curved car doors!)
          if (h > 0.45f && h < 0.55f) {
            int blk = (int)(u * 36.0f);
            float rnd = hash2(blk, f, 909u);
            if (rnd > 0.48f) {
              float glow = std::exp(-std::pow((h - 0.50f) * 28.0f, 2.0f));
              if (rnd < 0.66f) { r += 0.95f * glow; g += 0.58f * glow; b += 0.12f * glow; }
              else if (rnd < 0.84f) { r += 0.12f * glow; g += 0.85f * glow; b += 1.0f * glow; }
              else { r += 1.0f * glow; g += 0.16f * glow; b += 0.58f * glow; }
            }
          }
          if (f == 5) {
            float sd = std::hypot(u - 0.64f, v - 0.44f);
            float sun = std::exp(-sd * 7.5f);
            r += 1.25f * sun; g += 0.72f * sun; b += 0.38f * sun;
          }
        }
        size_t idx = ((size_t)y * S + x) * 4;
        img[idx + 0] = clampU8(r); img[idx + 1] = clampU8(g); img[idx + 2] = clampU8(b); img[idx + 3] = 255;
      }
    }
    writePNG(dir / (std::string("cube_") + names[f] + ".png"), S, S, img);
  }
}

// Bake 5x 2K Car Livery Packs (real high-res metallic striping & carbon weave patterns)
static void bakeCarLiveries(const fs::path& baseDir) {
  const int N = 2048;
  fs::path dir = baseDir / "cars";
  struct LivSpec { const char* name; float r, g, b; int mode; };
  LivSpec specs[5] = {
    {"livery_m3_gtr",      0.08f, 0.42f, 0.95f, 0},
    {"livery_jdm_tuner",   0.95f, 0.18f, 0.28f, 1},
    {"livery_v10_exotic",  0.96f, 0.68f, 0.10f, 2},
    {"livery_muscle_boss", 0.10f, 0.12f, 0.16f, 3},
    {"livery_awd_rally",   0.08f, 0.84f, 0.96f, 4}
  };
  for (auto& s : specs) {
    std::vector<uint8_t> img(N * N * 4, 0);
    for (int y = 0; y < N; y++) {
      float v = (float)y / N;
      for (int x = 0; x < N; x++) {
        float u = (float)x / N;
        float a = 0.0f;
        float r = s.r, g = s.g, b = s.b;
        if (s.mode == 0) {
          bool band = (u > 0.30f - v * 0.03f && u < 0.43f - v * 0.03f) ||
                      (u > 0.57f + v * 0.03f && u < 0.70f + v * 0.03f) ||
                      (u < 0.24f && v > 0.12f + u * 0.7f) ||
                      (u > 0.76f && v > 0.12f + (1.0f - u) * 0.7f);
          if (band) a = 1.0f;
        } else if (s.mode == 1) {
          float wave = std::fmod(v * 3.0f + u * 0.65f, 1.0f);
          if (wave < 0.28f) a = 0.95f;
        } else if (s.mode == 2) {
          if (std::abs(u - 0.5f) < 0.18f && v < 0.52f) {
            float weave = ((x + y) & 8) ? 0.16f : 0.09f;
            r = weave; g = weave * 1.05f; b = weave * 1.15f; a = 0.96f;
          }
        } else if (s.mode == 3) {
          if ((u > 0.38f && u < 0.47f) || (u > 0.53f && u < 0.62f)) a = 1.0f;
        } else {
          if (std::abs(u - 0.5f) > 0.36f && v > 0.20f) a = 0.92f;
        }
        size_t idx = ((size_t)y * N + x) * 4;
        img[idx + 0] = clampU8(r); img[idx + 1] = clampU8(g); img[idx + 2] = clampU8(b); img[idx + 3] = clampU8(a);
      }
    }
    writePNG(dir / (std::string(s.name) + ".png"), N, N, img);
  }
}

// Write 48kHz 16-bit Stereo PCM WAV
static void writeWAV(const fs::path& path, int sampleRate, const std::vector<int16_t>& pcmInterleaved) {
  fs::create_directories(path.parent_path());
  uint32_t dataBytes = (uint32_t)(pcmInterleaved.size() * sizeof(int16_t));
  uint32_t riffSize = 36 + dataBytes;
  uint16_t channels = 2, bits = 16, fmt = 1;
  uint32_t byteRate = sampleRate * channels * (bits / 8);
  uint16_t blockAlign = channels * (bits / 8);
  uint32_t fmtSize = 16;

  std::ofstream f(path, std::ios::binary);
  f.write("RIFF", 4); f.write((const char*)&riffSize, 4);
  f.write("WAVE", 4);
  f.write("fmt ", 4); f.write((const char*)&fmtSize, 4);
  f.write((const char*)&fmt, 2); f.write((const char*)&channels, 2);
  f.write((const char*)&sampleRate, 4); f.write((const char*)&byteRate, 4);
  f.write((const char*)&blockAlign, 2); f.write((const char*)&bits, 2);
  f.write("data", 4); f.write((const char*)&dataBytes, 4);
  f.write((const char*)pcmInterleaved.data(), (std::streamsize)dataBytes);
}

// Synthesize CD-quality 48kHz Stereo Underground Racing Synthwave/Breakbeat Soundtrack Track
static void bakeSoundtrack(const fs::path& path, float bpm, float rootHz, float durationSec, uint32_t seed) {
  const int SR = 48000;
  const size_t frames = (size_t)(SR * durationSec);
  std::vector<int16_t> pcm(frames * 2);
  const float beatSec = 60.0f / bpm;
  const float scale[8] = {1.0f, 1.1892f, 1.3348f, 1.4983f, 1.5874f, 1.7818f, 2.0f, 1.4983f};
  const float bassProg[4] = {1.0f, 0.8909f, 0.7937f, 0.7491f};

  uint32_t rng = seed;
  auto noise = [&]() -> float {
    rng = rng * 1664525u + 1013904223u;
    return ((int32_t)rng) / 2147483648.0f;
  };

  float lpL = 0.0f, lpR = 0.0f;
  for (size_t i = 0; i < frames; i++) {
    float t = (float)i / SR;
    float beatPos = t / beatSec;
    int beatIdx = (int)beatPos;
    float beatFrac = beatPos - beatIdx;
    int barIdx = (beatIdx / 4) % 4;
    int step16 = (int)(beatPos * 4.0f);
    float stepFrac = beatPos * 4.0f - step16;

    // Punchy Electronic Kick on beats 0 & 2 (+ syncopation)
    float kick = 0.0f;
    if ((beatIdx % 2 == 0) || (beatIdx % 4 == 3 && beatFrac > 0.5f)) {
      float kf = beatFrac < 0.5f ? beatFrac : (beatFrac - 0.5f);
      float env = std::exp(-kf * 18.0f);
      float freq = 46.0f + 135.0f * std::exp(-kf * 35.0f);
      kick = std::sin(2.0f * 3.1415926f * freq * kf) * env * 0.42f;
    }

    // Crisp Snare on beats 1 & 3
    float snare = 0.0f;
    if (beatIdx % 2 == 1) {
      float env = std::exp(-beatFrac * 24.0f);
      snare = (noise() * 0.65f + std::sin(2.0f * 3.1415926f * 195.0f * beatFrac) * 0.35f) * env * 0.24f;
    }

    // 16th-note driving Dark Underground Saw Bass
    float bHz = rootHz * bassProg[barIdx];
    float bPhase = std::fmod(t * bHz, 1.0f);
    float saw = (bPhase * 2.0f - 1.0f);
    float bEnv = std::exp(-stepFrac * 3.5f);
    float bass = std::tanh(saw * 2.2f) * bEnv * 0.26f;

    // Arpeggiated Neon Synth Lead (stereo widened!)
    float arpHz = rootHz * 4.0f * scale[(step16 + barIdx * 2 + (int)(seed % 5)) % 8];
    float aEnv = std::exp(-stepFrac * 5.2f);
    float leadL = std::sin(2.0f * 3.1415926f * arpHz * t) * aEnv * 0.14f;
    float leadR = std::sin(2.0f * 3.1415926f * (arpHz * 1.004f) * t) * aEnv * 0.14f;

    // Atmospheric Minor Pad Swell
    float pad = (std::sin(2.0f * 3.1415926f * rootHz * 2.0f * t) +
                 std::sin(2.0f * 3.1415926f * rootHz * 2.378f * t) * 0.7f +
                 std::sin(2.0f * 3.1415926f * rootHz * 3.0f * t) * 0.6f) * 0.06f;

    float rawL = kick + snare + bass + leadL + pad;
    float rawR = kick + snare + bass + leadR + pad;
    lpL += (rawL - lpL) * 0.38f;
    lpR += (rawR - lpR) * 0.38f;

    float fade = 1.0f;
    if (t < 0.5f) fade = t / 0.5f;
    else if (t > durationSec - 0.5f) fade = (durationSec - t) / 0.5f;

    pcm[i * 2 + 0] = (int16_t)(std::max(-0.98f, std::min(0.98f, std::tanh(lpL * 1.15f) * fade)) * 32000.0f);
    pcm[i * 2 + 1] = (int16_t)(std::max(-0.98f, std::min(0.98f, std::tanh(lpR * 1.15f) * fade)) * 32000.0f);
  }
  writeWAV(path, SR, pcm);
}

// Synthesize Stereo Rain Downpour + Distant Rolling Thunder WAV
static void bakeRainStorm(const fs::path& path, float durationSec) {
  const int SR = 48000;
  const size_t frames = (size_t)(SR * durationSec);
  std::vector<int16_t> pcm(frames * 2);
  uint32_t rng = 777123u;
  auto noise = [&]() -> float {
    rng = rng * 1664525u + 1013904223u;
    return ((int32_t)rng) / 2147483648.0f;
  };
  float lpL = 0, lpR = 0, thLp = 0;
  for (size_t i = 0; i < frames; i++) {
    float t = (float)i / SR;
    float nL = noise(), nR = noise();
    lpL += (nL - lpL) * 0.16f;
    lpR += (nR - lpR) * 0.16f;
    // Distant rolling thunder swell every ~22 seconds
    float thPhase = std::fmod(t + 6.0f, 22.0f);
    float thEnv = thPhase < 4.5f ? std::sin((thPhase / 4.5f) * 3.14159f) * std::exp(-thPhase * 0.55f) : 0.0f;
    thLp += (noise() - thLp) * 0.008f;
    float thunder = thLp * thEnv * 4.5f;

    float sL = (lpL * 0.34f + nL * 0.05f + thunder) * 0.85f;
    float sR = (lpR * 0.34f + nR * 0.05f + thunder) * 0.85f;
    pcm[i * 2 + 0] = (int16_t)(std::max(-0.95f, std::min(0.95f, sL)) * 32000.0f);
    pcm[i * 2 + 1] = (int16_t)(std::max(-0.95f, std::min(0.95f, sR)) * 32000.0f);
  }
  writeWAV(path, SR, pcm);
}

int main(int argc, char** argv) {
  initCrc();
  fs::path outDir = (argc > 1) ? fs::path(argv[1]) : fs::path("app/src/main/assets/www/packs");
  std::cout << "Baking v2.0 High-Res 2K PBR Texture & 48kHz WAV Packs into: " << outDir << "\n";

  std::vector<std::thread> workers;
  workers.emplace_back([&]() { bakeTrackPack(outDir, "rosewood", 101u, 1.05f, 0.96f, 0.94f); });
  workers.emplace_back([&]() { bakeTrackPack(outDir, "camden",   202u, 0.94f, 0.98f, 1.08f); });
  workers.emplace_back([&]() { bakeTrackPack(outDir, "downtown", 303u, 0.92f, 0.95f, 1.12f); });
  workers.emplace_back([&]() { bakeEnvCube(outDir); bakeCarLiveries(outDir); });
  workers.emplace_back([&]() {
    bakeSoundtrack(outDir / "audio/ost_menu.wav",     124.0f, 55.0f, 210.0f, 11u);
    bakeSoundtrack(outDir / "audio/ost_rosewood.wav", 136.0f, 61.7f, 210.0f, 22u);
  });
  workers.emplace_back([&]() {
    bakeSoundtrack(outDir / "audio/ost_camden.wav",   142.0f, 65.4f, 210.0f, 33u);
    bakeSoundtrack(outDir / "audio/ost_downtown.wav", 150.0f, 73.4f, 210.0f, 44u);
    bakeRainStorm(outDir / "audio/rain_storm_loop.wav", 95.0f);
  });

  for (auto& t : workers) t.join();

  uintmax_t total = 0;
  for (auto& p : fs::recursive_directory_iterator(outDir)) {
    if (p.is_regular_file()) total += p.file_size();
  }
  std::cout << "BAKE_COMPLETE: Total High-Res Packs = " << (total / (1024.0 * 1024.0)) << " MB\n";
  return 0;
}
