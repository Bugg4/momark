/* Draws a window with the processor, for computers whose graphics card cannot: what Blood gives to the card, drawn
 * as its shaders do (linux/shaders.wgsl.inc of `ui`), but as a program would. What is of one colour is filled, text
 * goes through tables of ready colours, and only what changed since the last picture is drawn again.
 *
 * Colours are linear and premultiplied, 16 bits each; the picture is BGRA, sRGB. linux.c and windows.c have the rest. */
#include <math.h>
#include <stdlib.h>
#include <string.h>

#define SW_GLYPHS 32768u
#define SW_TILE_W 128
#define SW_TILE_H 32
#define SW_ONE 65535u
#ifndef SW_SHARP
#define SW_SHARP(text, bits) ((void)0)
#define SW_DIRTY3(text, y0, y1) false
#define SW_ATLAS3(text) NULL
#endif

typedef struct { uint32_t r, g, b, a; } Ink;
typedef struct { int x0, y0, x1, y1; } Box;
/* A clip in points, the pixels it has something in, and its corners. */
typedef struct { float x0, y0, x1, y1, r[4], round; bool none; Box px; uint64_t hash; } SwClip;
/* A picture as it was given: straight alpha, sRGB. */
typedef struct { uint8_t *px; int w, h; uint32_t made; } SwImage;
/* A picture at the size it is shown, a row at a time: `flat` for what is opaque, `ink` for the rest. */
typedef struct {
    uint32_t image, made; int w, h; float uv[4]; uint64_t tint; uint32_t used;
    uint32_t *flat; uint16_t *ink; uint8_t *ready;
} SwScaled;
typedef enum { SW_QUAD, SW_TRI, SW_IMAGE, SW_STROKE, SW_GLYPH } SwKind;
typedef struct { const void *it; SwKind kind; Box box; } SwItem;
typedef struct { uint64_t key; uint32_t cov[256]; } SwCurve;
typedef struct { uint64_t color; uint32_t curve, bg; bool set; uint32_t out[256]; } SwText;

typedef struct { uint64_t color; uint32_t pol, bg; bool set; uint32_t cov[256], r[256], g[256], b[256]; } SwThree;

typedef struct {
    uint32_t *px; int w, h; float vw, vh, scale, kx, ky;
    bool all; uint32_t back, made, frame;
    SwImage images[UI_MAX_IMAGES + UI_MAX_EXTERNAL];
    SwScaled *scaled; int scaled_n, scaled_cap;
    GlyphInst *glyphs; ClipRect *clips; SwClip *clip; uint32_t clip_n, clip_cap;
    SwItem *items; uint32_t item_n, item_cap;
    uint64_t *tiles, *before; int cols, rows; bool *dirty;
    Box *regions; int region_n;
    Ink *line;
    SwCurve curves[32]; SwText texts[128];
    const uint8_t *atlas;
    /* ClearType, of Windows: letters with a value for each of the three parts of a pixel. `sharp` says which have it. */
    const uint8_t *atlas3; bool three, bgr; float gamma, contrast, level; uint32_t sharp[SW_GLYPHS / 32u];
    SwThree threes[64];
} Soft;

static uint16_t sw_lin[256];
static uint8_t sw_enc[16385];

static float sw_encode(float l) { return l <= 0.0031308f ? l * 12.92f : 1.055f * powf(l, 1.0f / 2.4f) - 0.055f; }
static float sw_decode(float c) { return c <= 0.04045f ? c / 12.92f : powf((c + 0.055f) / 1.055f, 2.4f); }
static float sw_min(float a, float b) { return a < b ? a : b; }
static float sw_max(float a, float b) { return a > b ? a : b; }
static float sw_unit(float x) { return x > 0.0f ? (x < 1.0f ? x : 1.0f) : 0.0f; }
static float sw_mix(float a, float b, float t) { return a + (b - a) * t; }
static float sw_smooth(float a, float b, float x) { float t = sw_unit((x - a) / (b - a)); return t * t * (3.0f - 2.0f * t); }
static int sw_imin(int a, int b) { return a < b ? a : b; }
static int sw_imax(int a, int b) { return a > b ? a : b; }
/* Of the first pixel whose middle is at `x` or after, in pixels; kept in what a picture can have. */
static int sw_first(float x) { x = ceilf(x - 0.5f); return x > -1.0e6f ? (x < 1.0e6f ? (int)x : 1000000) : -1000000; }
static Box sw_cut(Box a, Box b) { return (Box){ sw_imax(a.x0, b.x0), sw_imax(a.y0, b.y0), sw_imin(a.x1, b.x1), sw_imin(a.y1, b.y1) }; }
static bool sw_empty(Box b) { return b.x0 >= b.x1 || b.y0 >= b.y1; }

/* Numbers of 16 bits, read by hand: old processors have no instruction for them. */
static float sw_half(uint16_t h) {
    uint32_t sign = (uint32_t)(h & 0x8000u) << 16, power = (h >> 10) & 31u, rest = h & 1023u;
    if (power == 0u) { float s = (float)rest * 5.9604644775390625e-8f; return sign ? -s : s; }
    uint32_t bits = sign | ((power == 31u ? 255u : power + 112u) << 23) | (rest << 13);
    float f; memcpy(&f, &bits, 4); return f;
}
static void sw_halves(const void *from, float *to, int n) {
    uint16_t h[4]; memcpy(h, from, (size_t)n * 2u);
    for (int i = 0; i < n; i++) to[i] = sw_half(h[i]);
}

static uint32_t sw_16(float x) { return (uint32_t)(sw_unit(x) * 65535.0f + 0.5f); }
static Ink sw_ink(const float c[4]) { return (Ink){ sw_16(c[0]), sw_16(c[1]), sw_16(c[2]), sw_16(c[3]) }; }
static uint32_t sw_pack(uint32_t r, uint32_t g, uint32_t b) {
    return 0xFF000000u | (uint32_t)sw_enc[(r + 2u) >> 2] << 16 | (uint32_t)sw_enc[(g + 2u) >> 2] << 8 | sw_enc[(b + 2u) >> 2];
}
static uint32_t sw_div(uint32_t x) { x += 32768u; return (x + (x >> 16)) >> 16; }
static Ink sw_times(Ink k, uint32_t c) {
    return c >= SW_ONE ? k : (Ink){ sw_div(k.r * c), sw_div(k.g * c), sw_div(k.b * c), sw_div(k.a * c) };
}
static uint32_t sw_over(uint32_t under, Ink k) {
    uint32_t left = SW_ONE - k.a;
    uint32_t r = k.r + sw_div(sw_lin[(under >> 16) & 255u] * left), g = k.g + sw_div(sw_lin[(under >> 8) & 255u] * left);
    uint32_t b = k.b + sw_div(sw_lin[under & 255u] * left);
    return sw_pack(r < SW_ONE ? r : SW_ONE, g < SW_ONE ? g : SW_ONE, b < SW_ONE ? b : SW_ONE);
}

static void sw_fill(uint32_t *to, int n, uint32_t c) { for (int i = 0; i < n; i++) to[i] = c; }
static void sw_span(uint32_t *to, int n, Ink k) {
    if (n <= 0 || k.a <= 33u) return;
    if (k.a >= SW_ONE) { sw_fill(to, n, sw_pack(k.r, k.g, k.b)); return; }
    /* Mostly over one colour. */
    uint32_t under = to[0], made = sw_over(under, k);
    for (int i = 0; i < n; i++) {
        if (to[i] != under) { under = to[i]; made = sw_over(under, k); }
        to[i] = made;
    }
}

/* ---- Clips ---- */

static uint64_t sw_hash(const void *p, size_t n, uint64_t h) {
    const uint8_t *b = p;
    for (; n >= 8; n -= 8, b += 8) { uint64_t w; memcpy(&w, b, 8); h = (h ^ w) * 0x9E3779B97F4A7C15u; h ^= h >> 29; }
    if (n) { uint64_t w = 0; memcpy(&w, b, n); h = (h ^ w) * 0x9E3779B97F4A7C15u; h ^= h >> 29; }
    return h;
}

static SwClip sw_clip_of(const Soft *s, const float rect[4], const float *radii) {
    SwClip c = { 0 };
    float x = rect[0], y = rect[1], w = rect[2], h = rect[3];
    c.px = (Box){ 0, 0, s->w, s->h };
    if (x == 0.0f && y == 0.0f && w == 0.0f && h == 0.0f) { c.none = true; return c; }
    if (!(w > 0.0f && h > 0.0f && w < 1e9f && h < 1e9f)) { c.px = (Box){ 0, 0, 0, 0 }; return c; }
    c.x0 = x; c.y0 = y; c.x1 = x + w; c.y1 = y + h;
    for (int i = 0; radii && i < 4; i++) {
        c.r[i] = radii[i] > 0.01f && radii[i] < 1e9f ? radii[i] : 0.0f;
        c.round = sw_max(c.round, c.r[i]);
    }
    c.px = sw_cut(c.px, (Box){ sw_first(c.x0 * s->kx), sw_first(c.y0 * s->ky), sw_first(c.x1 * s->kx), sw_first(c.y1 * s->ky) });
    return c;
}

static float sw_clip_at(const SwClip *c, float x, float y, float aa) {
    if (c->none) return 1.0f;
    if (!(x >= c->x0 && x <= c->x1 && y >= c->y0 && y <= c->y1)) return 0.0f;
    if (c->round <= 0.0f) return x < c->x1 && y < c->y1 ? 1.0f : 0.0f;
    float qx = sw_max(c->x0 - x, x - c->x1), qy = sw_max(c->y0 - y, y - c->y1), d = sw_min(sw_max(qx, qy), 0.0f);
    float tl = c->r[0], tr = c->r[1], br = c->r[2], bl = c->r[3];
    if (tl > 0.0f && x < c->x0 + tl && y < c->y0 + tl) d = sw_max(d, hypotf(x - c->x0 - tl, y - c->y0 - tl) - tl);
    if (tr > 0.0f && x > c->x1 - tr && y < c->y0 + tr) d = sw_max(d, hypotf(x - c->x1 + tr, y - c->y0 - tr) - tr);
    if (br > 0.0f && x > c->x1 - br && y > c->y1 - br) d = sw_max(d, hypotf(x - c->x1 + br, y - c->y1 + br) - br);
    if (bl > 0.0f && x < c->x0 + bl && y > c->y1 - bl) d = sw_max(d, hypotf(x - c->x0 - bl, y - c->y1 + bl) - bl);
    return sw_unit(0.5f - d / (2.0f * aa));
}

/* The pixels of a row that the clip does not touch at all. The others in its box must be asked one by one. */
static void sw_clip_whole(const Soft *s, const SwClip *c, int row, float aa, int *x0, int *x1) {
    *x0 = c->px.x0; *x1 = c->px.x1;
    if (c->none || c->round <= 0.0f) return;
    float y = ((float)row + 0.5f) / s->ky, in = aa;
    if (y < c->y0 + aa || y > c->y1 - aa) { *x1 = *x0; return; }
    if (y < c->y0 + c->round || y > c->y1 - c->round) in = c->round;
    *x0 = sw_imax(*x0, sw_first((c->x0 + in) * s->kx) + 1);
    *x1 = sw_imin(*x1, sw_first((c->x1 - in) * s->kx) - 1);
    if (*x1 < *x0) *x1 = *x0;
}

static float sw_x(const Soft *s, int x) { return ((float)x + 0.5f) / s->kx; }
static float sw_y(const Soft *s, int y) { return ((float)y + 0.5f) / s->ky; }

/* One colour from x0 to x1, through the clip. */
static void sw_row(Soft *s, const SwClip *c, int y, int x0, int x1, Ink k, float aa) {
    x0 = sw_imax(x0, c->px.x0); x1 = sw_imin(x1, c->px.x1);
    if (x0 >= x1) return;
    uint32_t *row = s->px + (size_t)y * (size_t)s->w;
    int in0, in1;
    sw_clip_whole(s, c, y, aa, &in0, &in1);
    in0 = sw_imin(sw_imax(in0, x0), x1); in1 = sw_imax(sw_imin(in1, x1), in0);
    for (int x = x0; x < x1; x++) {
        if (x == in0 && in1 > in0) { sw_span(row + in0, in1 - in0, k); x = in1 - 1; continue; }
        Ink part = sw_times(k, sw_16(sw_clip_at(c, sw_x(s, x), sw_y(s, y), aa)));
        if (part.a > 33u) row[x] = sw_over(row[x], part);
    }
}
/* Many colours: `line` has those of x0 and after. */
static void sw_row_of(Soft *s, const SwClip *c, int y, int x0, int x1, const Ink *line, float aa) {
    int from = sw_imax(x0, c->px.x0), to = sw_imin(x1, c->px.x1), in0, in1;
    uint32_t *row = s->px + (size_t)y * (size_t)s->w;
    sw_clip_whole(s, c, y, aa, &in0, &in1);
    for (int x = from; x < to; x++) {
        Ink k = line[x - x0];
        if (k.a <= 33u) continue;
        if (x < in0 || x >= in1) k = sw_times(k, sw_16(sw_clip_at(c, sw_x(s, x), sw_y(s, y), aa)));
        if (k.a > 33u) row[x] = sw_over(row[x], k);
    }
}

/* ---- Rectangles ---- */

typedef struct {
    float x, y, w, h, hx, hy, r[4], round, border[4], fill[4], ink[4], shadow[4], aa;
    uint32_t kind, flags; bool casts;
} SwQuad;

static float sw_erf(float x) {
    float a = fabsf(x), t = 1.0f / (1.0f + 0.3275911f * a);
    float y = 1.0f - (((((1.061405429f * t - 1.453152027f) * t) + 1.421413741f) * t - 0.284496736f) * t + 0.254829592f) * t * expf(-a * a);
    return x < 0.0f ? -y : (x > 0.0f ? y : 0.0f);
}

static float sw_shadow(float px, float py, float hx, float hy, float r, float sigma, bool sharp) {
    float s = sw_max(sigma * 0.5f, 0.5f), inv = 1.0f / (1.41421356f * s), qx = fabsf(px), qy = fabsf(py);
    if (sharp) {
        float gx = 0.5f * (sw_erf((hx - qx) * inv) + sw_erf((hx + qx) * inv)), gy = 0.5f * (sw_erf((hy - qy) * inv) + sw_erf((hy + qy) * inv));
        return sw_unit(gx * gy);
    }
    float rad = sw_max(0.0f, sw_min(r, sw_min(hx, hy)));
    qx -= hx - rad; qy -= hy - rad;
    float d = hypotf(sw_max(qx, 0.0f), sw_max(qy, 0.0f)) + sw_min(sw_max(qx, qy), 0.0f) - rad;
    float base = 0.5f * (1.0f - sw_erf(d * inv)), corner = 0.0f;
    if (qx > 0.0f && qy > 0.0f) corner = 1.0f;
    else if (qy > 0.0f) corner = sw_unit(0.5f + qx * (0.5f / s));
    else if (qx > 0.0f) corner = sw_unit(0.5f + qy * (0.5f / s));
    if (corner <= 0.0f) return sw_unit(base);
    float delta = 3.0f * s * s / (2.0f * sw_max(rad, 1e-3f));
    float arc = 0.6666667f * base + 0.3333333f * (0.5f * (1.0f - sw_erf((d + delta) * inv)));
    return sw_unit(sw_mix(base, arc, corner));
}

static float sw_round_box(float px, float py, float hx, float hy, float r, bool squircle) {
    float half = sw_min(hx, hy), rad = sw_min(r, half);
    float qx = fabsf(px) - (hx - rad), qy = fabsf(py) - (hy - rad), ox = sw_max(qx, 0.0f), oy = sw_max(qy, 0.0f), out;
    if (squircle && rad > 1.5f && rad < half * 0.95f && ox > 0.0f && oy > 0.0f) {
        float p = sw_mix(2.7f, 2.0f, sw_smooth(0.55f, 0.95f, rad / sw_max(half, 1e-4f)));
        out = powf(powf(ox / rad, p) + powf(oy / rad, p), 1.0f / p) * rad;
    } else out = ox > 0.0f && oy > 0.0f ? sqrtf(ox * ox + oy * oy) : ox + oy;
    return out + sw_min(sw_max(qx, qy), 0.0f) - rad;
}

static void sw_over4(float *to, const float *top) { float left = 1.0f - top[3]; for (int i = 0; i < 4; i++) to[i] = top[i] + to[i] * left; }

/* What quad_fs of the shaders gives at a point, before the clip. */
static void sw_quad_at(const SwQuad *q, float x, float y, float out[4]) {
    memset(out, 0, 4 * sizeof(float));
    float px = x - (q->x + q->hx), py = y - (q->y + q->hy), aa = q->aa;
    float rad = sw_max(px > 0.0f ? (py > 0.0f ? q->r[2] : q->r[1]) : (py > 0.0f ? q->r[3] : q->r[0]), 0.0f);
    float d = sw_round_box(px, py, q->hx, q->hy, rad, (q->flags & 1u) != 0u);
    float cov = sw_unit(0.5f - d / (2.0f * aa));
    if (q->round <= 0.01f) cov = x >= q->x && x < q->x + q->w && y >= q->y && y < q->y + q->h ? 1.0f : 0.0f;
    if (q->kind == 1u) { out[3] = cov; return; }
    if (q->kind == 4u) {
        float ux = px / sw_max(q->hx, 1e-4f), uy = py / sw_max(q->hy, 1e-4f), d2 = ux * ux + uy * uy;
        if (d2 >= 1.0f) return;
        float sigma = q->shadow[0] > 0.01f ? q->shadow[0] : 0.45f, k = 0.5f / (sigma * sigma), edge = expf(-k);
        float fall = sw_unit((expf(-k * d2) - edge) / sw_max(1.0f - edge, 1e-5f)) * (1.0f - d2);
        for (int i = 0; i < 4; i++) out[i] = q->fill[i] * fall;
        return;
    }
    if (q->kind == 2u || q->kind == 3u) {
        if (cov <= 0.0005f) return;
        bool pill = q->kind == 3u;
        const float *rim = q->border, *lit = q->shadow, *ink = q->ink;
        float cap = sw_max(q->round * 1.25f, 12.0f), kx = sw_min(cap, sw_max(q->hx * 0.85f, 2.0f)), ky = sw_min(cap, sw_max(q->hy * 0.85f, 2.0f));
        float nx = expf(-sw_max(q->hx - px, 0.0f) / kx) - expf(-sw_max(q->hx + px, 0.0f) / kx);
        float ny = expf(-sw_max(q->hy - py, 0.0f) / ky) - expf(-sw_max(q->hy + py, 0.0f) / ky);
        float len = sqrtf(nx * nx + ny * ny + 0.015f); nx /= len; ny /= len;
        float top = sw_unit(-ny), low = sw_unit(ny);
        float tl = powf(sw_unit(-0.64999f * nx - 0.75999f * ny), 2.1f), br = powf(sw_unit(0.64999f * nx + 0.75999f * ny), 2.4f);
        float hi[3] = { 1.0f, 1.0f, 1.0f }, c[4];
        if (ink[3] > 0.0005f) {
            float most = 0.001f;
            for (int i = 0; i < 3; i++) { hi[i] = sw_unit(ink[i] / ink[3]); most = sw_max(most, hi[i]); }
            for (int i = 0; i < 3; i++) hi[i] /= most;
        }
        for (int i = 0; i < 4; i++) c[i] = q->fill[i] * cov;
        if (lit[2] > 0.0005f) {
            float sheen = expf(-sw_max(y - q->y, 0.0f) / sw_min(sw_max(q->h, 1.0f) / 5.2f, 6.0f)) * lit[2] * cov;
            for (int i = 0; i < 3; i++) c[i] += hi[i] * sheen;
            c[3] = sw_unit(c[3] + sheen * 0.4f);
        }
        if (rim[2] > 0.0005f) {
            float g = expf(-sw_max(-d, 0.0f) / (sw_max(rim[1], 1.0f) * 0.36f)) * cov * rim[2] *
                (pill ? 0.45f + 0.65f * top : 0.72f + 0.28f * top + 0.14f * low + lit[1] * (0.25f * tl + 0.18f * br));
            float glow[4] = { hi[0] * g, hi[1] * g, hi[2] * g, sw_min(sw_max(g * 0.82f, 0.0f), 0.88f) };
            sw_over4(c, glow);
        }
        float ring = sw_unit(cov - sw_unit(0.5f - (d + sw_max(rim[0], 0.5f)) / (2.0f * aa)));
        if (ring > 0.0005f && ink[3] > 0.0005f) {
            float w = ring * (pill ? 0.30f + 0.85f * top : 0.45f + 0.55f * top + 0.25f * low + lit[0] * (0.35f * tl + 0.22f * br));
            float edge[4] = { ink[0] * w, ink[1] * w, ink[2] * w, sw_unit(ink[3] * w) };
            if ((q->flags & 16u) == 0u && rim[3] > 0.0005f) {
                float prism = rim[3] * ring * (0.35f + 0.65f * (tl + br)) * 0.35f;
                edge[0] += sw_unit(-nx) * prism; edge[1] += sw_unit(fabsf(ny)) * 0.5f * prism; edge[2] += sw_unit(nx) * prism;
            }
            sw_over4(c, edge);
        }
        memcpy(out, c, sizeof(c));
        return;
    }
    if (q->kind == 5u) {
        if (cov <= 0.0005f) return;
        float t = q->shadow[0] > 0.5f ? sw_unit((y - q->y) / sw_max(q->h, 1.0f)) : sw_unit((x - q->x) / sw_max(q->w, 1.0f)), rim = 0.0f;
        if (q->border[0] > 0.01f && q->shadow[1] > 0.001f)
            rim = sw_unit(q->shadow[1] * sw_unit(cov - sw_unit(0.5f - (d + q->border[0]) / (2.0f * aa))));
        for (int i = 0; i < 4; i++) out[i] = rim + sw_mix(q->fill[i], q->ink[i], t) * sw_max(cov - rim, 0.0f);
        return;
    }
    float edge[4] = { 0 };
    if (q->border[0] > 0.01f && q->ink[3] > 0.001f) {
        float part = sw_unit(cov - sw_unit(0.5f - (d + q->border[0]) / (2.0f * aa)));
        for (int i = 0; i < 4; i++) edge[i] = q->ink[i] * part;
    }
    for (int i = 0; i < 4; i++) out[i] = edge[i] + q->fill[i] * sw_max(cov - edge[3], 0.0f);
    if (q->casts && cov < 1.0f) {
        float s = sw_max(q->shadow[0] * 0.5f, 0.5f), sy = py - q->shadow[1], tx = sw_smooth(-s, s, px), ty = sw_smooth(-s, s, sy);
        float r = sw_mix(sw_mix(sw_max(q->r[0], 0.0f), sw_max(q->r[1], 0.0f), tx), sw_mix(sw_max(q->r[3], 0.0f), sw_max(q->r[2], 0.0f), tx), ty);
        out[3] += sw_shadow(px, sy, q->hx, q->hy, r, q->shadow[0], q->round <= 0.01f) * q->shadow[3] * (1.0f - cov);
    }
}

static SwQuad sw_quad_of(const Soft *s, const QuadInst *it) {
    SwQuad q;
    q.x = it->rect[0]; q.y = it->rect[1]; q.w = it->rect[2]; q.h = it->rect[3]; q.hx = q.w * 0.5f; q.hy = q.h * 0.5f;
    q.kind = it->kind; q.flags = it->flags; q.aa = 0.5f / sw_max(s->scale, 1.0f);
    sw_halves(&it->radii, q.r, 4); sw_halves(&it->border, q.border, 4); sw_halves(&it->fill, q.fill, 4);
    sw_halves(&it->second_ink, q.ink, 4); sw_halves(&it->shadow, q.shadow, 4);
    q.round = sw_max(sw_max(q.r[0], q.r[1]), sw_max(q.r[2], q.r[3]));
    q.casts = q.kind == 0u && q.shadow[0] > 0.01f && q.shadow[3] > 0.001f;
    return q;
}
static bool sw_plain(const SwQuad *q) {
    return q->kind == 0u && !q->casts && q->round <= 0.01f && !(q->border[0] > 0.01f && q->ink[3] > 0.001f);
}
static float sw_quad_pad(const SwQuad *q) { return q->casts ? q->shadow[0] * 2.4f + fabsf(q->shadow[1]) + 2.0f : 1.5f; }

static void sw_quad(Soft *s, const QuadInst *it, const SwClip *c, Box in) {
    SwQuad q = sw_quad_of(s, it);
    if (sw_plain(&q)) {
        Ink k = sw_ink(q.fill);
        for (int y = in.y0; y < in.y1; y++) sw_row(s, c, y, in.x0, in.x1, k, q.aa);
        return;
    }
    /* Far enough from the sides a row has one colour, and far enough from top and bottom all rows are the same. */
    float deep = sw_min(q.round, sw_min(q.hx, q.hy)) + q.aa + sw_max(q.border[0], 0.0f) + 1.0f / s->scale;
    if (q.casts) { float r = sw_max(q.shadow[0] * 0.5f, 0.5f); deep += q.round <= 0.01f ? 3.6f * r : r; }
    bool even = q.r[0] == q.r[1] && q.r[2] == q.r[3];
    bool middle = q.kind <= 1u ? even || !q.casts : q.kind == 5u && q.shadow[0] > 0.5f;
    bool same = q.kind <= 1u && (!q.casts || (even && q.r[0] == q.r[2]));
    int m0 = in.x1, m1 = in.x1;
    if (middle) {
        int a = sw_first((q.x + deep) * s->kx), b = sw_first((q.x + q.w - deep) * s->kx);
        if (a < b && b > in.x0 && a < in.x1) { m0 = sw_imax(a, in.x0); m1 = sw_imin(b, in.x1); }
    }
    float lift = q.casts ? fabsf(q.shadow[1]) : 0.0f;
    int r0 = sw_first((q.y + deep + lift) * s->ky), r1 = sw_first((q.y + q.h - deep - lift) * s->ky);
    bool have = false; Ink mid = { 0 };
    for (int y = in.y0; y < in.y1; y++) {
        bool flat = same && y >= r0 && y < r1;
        if (!have || !flat) {
            float py = sw_y(s, y), v[4];
            for (int x = in.x0; x < in.x1; x++) {
                if (x == m0 && m1 > m0) x = m1;
                if (x >= in.x1) break;
                sw_quad_at(&q, sw_x(s, x), py, v);
                s->line[x - in.x0] = sw_ink(v);
            }
            if (m1 > m0) { sw_quad_at(&q, sw_x(s, (m0 + m1) / 2), py, v); mid = sw_ink(v); }
            have = flat;
        }
        sw_row_of(s, c, y, in.x0, m0, s->line, q.aa);
        if (m1 > m0) {
            sw_row(s, c, y, m0, m1, mid, q.aa);
            sw_row_of(s, c, y, m1, in.x1, s->line + (m1 - in.x0), q.aa);
        }
    }
}

/* ---- Text ---- */

static float sw_text_toward(float a, float lin, float srgb, float bg) {
    float under = sw_decode(bg), gap = lin - under;
    return fabsf(gap) < 0.02f ? a : sw_unit((sw_decode(sw_mix(bg, srgb, a)) - under) / gap);
}
/* How much of the ink there is for each value of the atlas: as text on paper or on dark is expected to look. */
static uint32_t sw_curve(Soft *s, const float c[4], uint32_t pol) {
    float a = sw_max(c[3], 1e-6f), l = sw_unit((c[0] * 0.2126f + c[1] * 0.7152f + c[2] * 0.0722f) / a);
    uint64_t key = ((uint64_t)sw_16(l) << 2 | pol) + 1u;
    uint32_t slot = (uint32_t)(key * 0x9E3779B97F4A7C15u >> 59);
    SwCurve *t = &s->curves[slot];
    if (t->key == key) return slot;
    t->key = key;
    for (int i = 0; i < 128; i++) if (s->texts[i].curve == slot) s->texts[i].set = false;
    float e = l <= 0.0031308f ? l * 12.92f : sw_encode(l);
    for (int i = 0; i < 256; i++) {
        float v = (float)i / 255.0f, r;
        if (pol == 1u) r = sw_text_toward(v, l, e, 0.94f);
        else if (pol == 2u) r = sw_text_toward(v, l, e, 0.06f);
        else r = sw_mix(sw_text_toward(v, l, e, 0.94f), sw_text_toward(v, l, e, 0.06f), sw_smooth(0.35f, 0.65f, e));
        t->cov[i] = i == 0 || r <= 0.002f ? 0u : sw_16(r);
    }
    return slot;
}
static const SwText *sw_text(Soft *s, uint64_t color, Ink ink, uint32_t curve, uint32_t bg) {
    SwText *t = &s->texts[((color ^ (uint64_t)bg << 17 ^ curve) * 0x9E3779B97F4A7C15u) >> 57];
    if (t->set && t->color == color && t->curve == curve && t->bg == bg) return t;
    t->set = true; t->color = color; t->curve = curve; t->bg = bg;
    for (int i = 0; i < 256; i++) {
        uint32_t c = s->curves[curve].cov[i];
        t->out[i] = c ? sw_over(bg, sw_times(ink, c)) : bg;
    }
    return t;
}

/* The same with ClearType, as glyph_ct_fs of the shaders for Windows. */
static float sw_three_toward(float a, float lin, float srgb, float bg, float gamma) {
    float under = sw_decode(bg), gap = lin - under;
    if (fabsf(gap) < 0.02f) return a;
    float mid = sw_mix(powf(bg, gamma), srgb > 0.0f ? powf(srgb, gamma) : 0.0f, a);
    return sw_unit((sw_decode(mid > 0.0f ? powf(mid, 1.0f / gamma) : 0.0f) - under) / gap);
}
static const SwThree *sw_three(Soft *s, uint64_t color, const float c[4], Ink ink, uint32_t pol, uint32_t bg) {
    SwThree *t = &s->threes[((color ^ (uint64_t)bg << 17 ^ pol) * 0x9E3779B97F4A7C15u) >> 58];
    if (t->set && t->color == color && t->pol == pol && t->bg == bg) return t;
    t->set = true; t->color = color; t->pol = pol; t->bg = bg;
    float v[3], e[3], gamma = sw_min(sw_max(s->gamma, 1.0f), 3.0f);
    for (int i = 0; i < 3; i++) { v[i] = sw_unit(c[i] / sw_max(c[3], 1e-6f)); e[i] = sw_encode(v[i]); }
    float l = sw_unit(v[0] * 0.2126f + v[1] * 0.7152f + v[2] * 0.0722f), le = sw_encode(l);
    float k = s->contrast * sw_unit((0.75f - (e[0] * 0.299f + e[1] * 0.587f + e[2] * 0.114f)) * 4.0f);
    for (int i = 0; i < 256; i++) {
        float a = (float)i / 255.0f, r;
        a = a * (k + 1.0f) / (a * k + 1.0f);
        if (pol == 1u) r = sw_three_toward(a, l, le, 0.94f, gamma);
        else if (pol == 2u) r = sw_three_toward(a, l, le, 0.06f, gamma);
        else r = sw_mix(sw_three_toward(a, l, le, 0.94f, gamma), sw_three_toward(a, l, le, 0.06f, gamma), sw_smooth(0.35f, 0.65f, le));
        t->cov[i] = i == 0 || r <= 0.002f ? 0u : sw_16(r);
        uint32_t made = sw_over(bg, sw_times(ink, t->cov[i]));
        if (!t->cov[i]) made = bg;
        t->r[i] = made & 0xFFFF0000u; t->g[i] = made & 0xFF00u; t->b[i] = made & 0xFFu;
    }
    return t;
}
static void sw_glyph_three(Soft *s, const GlyphInst *g, const float color[4], uint64_t bits, int ax, int ay, const SwClip *c, Box in) {
    int px = (int)g->pos[0], py = (int)g->pos[1], r = s->bgr ? 2 : 0;
    float aa = 0.5f / sw_max(s->scale, 1.0f), feather = (float)((g->clip_ix >> 16) & 0x3FFFu);
    Ink ink = sw_ink(color);
    uint32_t bg = s->px[(size_t)in.y0 * (size_t)s->w + (size_t)in.x0], level = (uint32_t)(sw_unit(s->level) * 256.0f + 0.5f);
    const SwThree *t = sw_three(s, bits, color, ink, g->clip_ix >> 30, bg);
    for (int y = in.y0; y < in.y1; y++) {
        uint32_t *row = s->px + (size_t)y * (size_t)s->w;
        const uint8_t *from = s->atlas3 + ((size_t)(ay + y - py) * UI_ATLAS_DIM + (size_t)ax) * 4u;
        float fade = 1.0f;
        if (feather > 0.0f && !c->none) { float at = sw_y(s, y); fade = sw_unit(sw_min(at - c->y0, c->y1 - at) * (64.0f / feather)); }
        int in0, in1;
        sw_clip_whole(s, c, y, aa, &in0, &in1);
        for (int x = in.x0; x < in.x1; x++) {
            const uint8_t *k = from + (size_t)(x - px) * 4u;
            uint32_t m = k[1], a = k[r], b = k[2 - r];
            if (!(m | a | b)) continue;
            if (level < 256u) { a = (m * (256u - level) + a * level + 128u) >> 8; b = (m * (256u - level) + b * level + 128u) >> 8; }
            bool whole = fade >= 1.0f && x >= in0 && x < in1;
            uint32_t under = row[x];
            if (whole && under == bg) { row[x] = t->r[a] | t->g[m] | t->b[b]; continue; }
            uint32_t part = whole ? SW_ONE : sw_16(fade * sw_clip_at(c, sw_x(s, x), sw_y(s, y), aa));
            uint32_t v[3] = { a, m, b };
            for (int i = 0; i < 3; i++) v[i] = sw_over(under, sw_times(ink, sw_div(t->cov[v[i]] * part)));
            row[x] = (v[0] & 0xFFFF0000u) | (v[1] & 0xFF00u) | (v[2] & 0xFFu);
        }
    }
}

static void sw_glyph(Soft *s, const GlyphInst *g, const SwClip *c, Box in) {
    float color[4], size[2], uv[2], uvs[2], aa = 0.5f / sw_max(s->scale, 1.0f);
    uint64_t bits; memcpy(&bits, &g->color, 8);
    sw_halves(&g->color, color, 4); sw_halves(&g->size, size, 2); sw_halves(&g->uv_pos, uv, 2); sw_halves(&g->uv_size, uvs, 2);
    uint32_t curve = sw_curve(s, color, g->clip_ix >> 30);
    const uint32_t *cov = s->curves[curve].cov;
    Ink ink = sw_ink(color);
    float fx = floorf(g->pos[0]), fy = floorf(g->pos[1]), sx = g->pos[0] - fx, sy = g->pos[1] - fy;
    int px = (int)fx, py = (int)fy, ax = (int)(uv[0] * UI_ATLAS_DIM + 0.5f), ay = (int)(uv[1] * UI_ATLAS_DIM + 0.5f);
    float stepx = uvs[0] * UI_ATLAS_DIM / sw_max(size[0], 1.0f), stepy = uvs[1] * UI_ATLAS_DIM / sw_max(size[1], 1.0f);
    bool exact = fabsf(stepx - 1.0f) < 1e-3f && fabsf(stepy - 1.0f) < 1e-3f, still = sx == 0.0f && sy == 0.0f;
    size_t at_list = (size_t)(g - s->glyphs);
    if (s->three && s->atlas3 && exact && still && (s->sharp[at_list >> 5] >> (at_list & 31u) & 1u)) { sw_glyph_three(s, g, color, bits, ax, ay, c, in); return; }
    float feather = (float)((g->clip_ix >> 16) & 0x3FFFu);
    uint32_t bg = s->px[(size_t)in.y0 * (size_t)s->w + (size_t)in.x0];
    const SwText *t = sw_text(s, bits, ink, curve, bg);
    for (int y = in.y0; y < in.y1; y++) {
        uint32_t *row = s->px + (size_t)y * (size_t)s->w;
        float fade = 1.0f;
        if (feather > 0.0f && !c->none) { float at = sw_y(s, y); fade = sw_unit(sw_min(at - c->y0, c->y1 - at) * (64.0f / feather)); }
        int in0, in1;
        sw_clip_whole(s, c, y, aa, &in0, &in1);
        int v = exact ? y - py : (int)(((float)(y - py) + 0.5f) * stepy);
        if (still && ay + v >= (int)UI_ATLAS_DIM) break;
        const uint8_t *from = s->atlas + (size_t)(ay + (still ? v : 0)) * UI_ATLAS_DIM + ax;
        for (int x = in.x0; x < in.x1; x++) {
            uint32_t k;
            if (still) {
                int u = exact ? x - px : (int)(((float)(x - px) + 0.5f) * stepx);
                k = from[u];
            } else {
                /* A part of a pixel right of and below the grid: what is under it, by how much. */
                float sum = 0.0f;
                for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) {
                    int u = x - px - i, w = y - py - j;
                    if (u < 0 || w < 0 || (float)u >= size[0] || (float)w >= size[1]) continue;
                    int at = ay + (int)(((float)w + 0.5f) * stepy);
                    if (at < (int)UI_ATLAS_DIM)
                        sum += (float)s->atlas[(size_t)at * UI_ATLAS_DIM + ax + (int)(((float)u + 0.5f) * stepx)] * (i ? sx : 1.0f - sx) * (j ? sy : 1.0f - sy);
                }
                k = (uint32_t)(sum + 0.5f);
            }
            if (!k) continue;
            if (fade >= 1.0f && x >= in0 && x < in1) {
                if (row[x] == bg) row[x] = t->out[k]; else if (cov[k]) row[x] = sw_over(row[x], sw_times(ink, cov[k]));
            } else {
                Ink part = sw_times(ink, sw_div(cov[k] * sw_16(fade * sw_clip_at(c, sw_x(s, x), sw_y(s, y), aa))));
                if (part.a > 33u) row[x] = sw_over(row[x], part);
            }
        }
    }
}

/* ---- Lines and curves ---- */

typedef struct { float x, y; } V2;
static V2 sw_bezier(V2 a, V2 b, V2 c, float t) {
    float m = 1.0f - t, k0 = m * m, k1 = 2.0f * m * t, k2 = t * t;
    return (V2){ k0 * a.x + k1 * b.x + k2 * c.x, k0 * a.y + k1 * b.y + k2 * c.y };
}
static float sw_bezier_t(V2 p, V2 a, V2 b, V2 c) {
    float t = 0.5f;
    for (int i = 0; i < 5; i++) {
        float m = 1.0f - t, dx = 2.0f * (m * (b.x - a.x) + t * (c.x - b.x)), dy = 2.0f * (m * (b.y - a.y) + t * (c.y - b.y));
        V2 q = sw_bezier(a, b, c, t);
        t = sw_unit(t - ((q.x - p.x) * dx + (q.y - p.y) * dy) / (dx * dx + dy * dy + 1e-5f));
    }
    return t;
}
static float sw_speed(float x, float d2, float eps) {
    float r = sqrtf(x * x + d2), l = d2 > eps ? d2 * logf(sw_max((fabsf(x) + r) / sqrtf(d2), 1.0f)) : 0.0f;
    return 0.5f * (x * r + (x < 0.0f ? -l : l));
}
static float sw_arc_len(V2 a, V2 b, float t) {
    float c2 = a.x * a.x + a.y * a.y, a2 = b.x * b.x + b.y * b.y;
    if (a2 <= 1e-4f * c2) return t * hypotf(a.x + 0.5f * t * b.x, a.y + 0.5f * t * b.y);
    float sa = sqrtf(a2), u0 = (a.x * b.x + a.y * b.y) / sa, d2 = sw_max(c2 - u0 * u0, 0.0f), eps = 1e-10f * sw_max(c2, a2);
    return sw_max((sw_speed(u0 + sa * t, d2, eps) - sw_speed(u0, d2, eps)) / sa, 0.0f);
}
static float sw_t_for(V2 a, V2 b, float total, float s) {
    if (s <= 0.0f || s >= 1.0f || total <= 1e-6f) return s;
    float goal = s * total, lo = 0.0f, hi = 1.0f, t = s;
    for (int i = 0; i < 6; i++) {
        float err = sw_arc_len(a, b, t) - goal;
        if (fabsf(err) <= 1e-5f * total) return t;
        if (err < 0.0f) lo = t; else hi = t;
        float speed = hypotf(a.x + t * b.x, a.y + t * b.y), mid = 0.5f * (lo + hi), next = speed > 1e-5f ? t - err / speed : mid;
        t = next > lo && next < hi ? next : mid;
    }
    return t;
}

typedef struct {
    V2 p0, p1, p2, e0, e1, a, b, dir; float hw, len, aa, s0, s1, feather, period, duty, a0, sweep, r, total, ink[4];
    bool arc, dashed, caps, by_len, straight; float length;
} SwStroke;

static SwStroke sw_stroke_of(const Soft *s, const StrokeInst *it) {
    SwStroke k; memset(&k, 0, sizeof(k));
    float arc[4]; sw_halves(&it->arc, arc, 4); sw_halves(&it->ink, k.ink, 4);
    k.hw = it->end_w[2]; k.len = it->end_w[3]; k.aa = 0.75f / sw_max(s->scale, 1.0f);
    k.s0 = arc[0]; k.s1 = arc[1]; k.feather = arc[2]; k.period = arc[3];
    k.dashed = (it->meta[2] & 16u) != 0u && k.period > 0.01f; k.duty = (float)it->meta[1] / 255.0f;
    k.caps = (it->meta[2] & 1u) != 0u; k.arc = it->meta[3] == 2u;
    k.p0 = (V2){ it->ctrl[0], it->ctrl[1] }; k.p1 = (V2){ it->ctrl[2], it->ctrl[3] }; k.p2 = (V2){ it->end_w[0], it->end_w[1] };
    if (k.arc) {
        k.r = it->end_w[0]; k.a0 = it->ctrl[2]; k.sweep = it->ctrl[3] - k.a0;
        k.e0 = (V2){ k.p0.x + k.r * cosf(k.a0 + k.sweep * k.s0), k.p0.y + k.r * sinf(k.a0 + k.sweep * k.s0) };
        k.e1 = (V2){ k.p0.x + k.r * cosf(k.a0 + k.sweep * k.s1), k.p0.y + k.r * sinf(k.a0 + k.sweep * k.s1) };
        return k;
    }
    k.a = (V2){ k.p1.x - k.p0.x, k.p1.y - k.p0.y }; k.b = (V2){ k.p0.x - 2.0f * k.p1.x + k.p2.x, k.p0.y - 2.0f * k.p1.y + k.p2.y };
    float bb = k.b.x * k.b.x + k.b.y * k.b.y, aa = k.a.x * k.a.x + k.a.y * k.a.y;
    if ((k.s0 > 0.0f || k.s1 < 1.0f || k.feather > 0.01f || k.dashed) && bb > 1e-4f * aa) {
        k.total = sw_arc_len(k.a, k.b, 1.0f); k.by_len = k.total > 1e-6f;
    }
    k.e0 = sw_bezier(k.p0, k.p1, k.p2, k.by_len ? sw_t_for(k.a, k.b, k.total, k.s0) : k.s0);
    k.e1 = sw_bezier(k.p0, k.p1, k.p2, k.by_len ? sw_t_for(k.a, k.b, k.total, k.s1) : k.s1);
    k.length = hypotf(k.p2.x - k.p0.x, k.p2.y - k.p0.y);
    k.straight = bb < 1e-6f && k.length > 1e-3f;
    if (k.straight) k.dir = (V2){ (k.p2.x - k.p0.x) / k.length, (k.p2.y - k.p0.y) / k.length };
    return k;
}

/* How far a point is from the line, and where along it. */
static float sw_near(const SwStroke *k, V2 p, float *t) {
    if (k->arc) {
        float vx = p.x - k->p0.x, vy = p.y - k->p0.y, angle = vx * vx + vy * vy >= 1e-12f ? atan2f(vy, vx) : k->a0;
        float rel = fmodf(angle - k->a0, 6.2831853f);
        if (k->sweep >= 0.0f) { if (rel < 0.0f) rel += 6.2831853f; } else if (rel > 0.0f) rel -= 6.2831853f;
        *t = k->sweep == 0.0f ? 0.0f : rel / k->sweep;
        return fabsf(hypotf(vx, vy) - k->r);
    }
    if (k->straight) {
        float vx = p.x - k->p0.x, vy = p.y - k->p0.y;
        *t = sw_unit((vx * k->dir.x + vy * k->dir.y) / k->length);
        return hypotf(vx - k->dir.x * *t * k->length, vy - k->dir.y * *t * k->length);
    }
    *t = sw_bezier_t(p, k->p0, k->p1, k->p2);
    V2 q = sw_bezier(k->p0, k->p1, k->p2, *t);
    return hypotf(p.x - q.x, p.y - q.y);
}

static float sw_stroke_at(const SwStroke *k, V2 p, float scale) {
    float raw, d = sw_near(k, p, &raw), t = raw;
    if (k->by_len) t = raw <= 0.0f ? 0.0f : raw >= 1.0f ? 1.0f : sw_unit(sw_arc_len(k->a, k->b, raw) / k->total);
    if (k->caps) {
        float d0 = hypotf(p.x - k->e0.x, p.y - k->e0.y), d1 = hypotf(p.x - k->e1.x, p.y - k->e1.y), cap = sw_min(d0, d1);
        if (t < k->s0 || t > k->s1) {
            if (cap > k->hw + k->aa) return 0.0f;
            d = cap; t = d0 <= d1 ? k->s0 : k->s1;
        } else d = sw_min(d, cap);
    } else {
        if (t < k->s0 || t > k->s1) return 0.0f;
        if (!k->arc) {
            V2 a = k->p0, b = k->p1, c = k->p2;
            if (k->s0 <= 0.0f && raw <= 0.0f) {
                float gx = b.x - a.x, gy = b.y - a.y;
                if (gx * gx + gy * gy < 1e-8f) { gx = c.x - a.x; gy = c.y - a.y; }
                if ((p.x - a.x) * gx + (p.y - a.y) * gy < 0.0f) return 0.0f;
            }
            if (k->s1 >= 1.0f && raw >= 1.0f) {
                float gx = c.x - b.x, gy = c.y - b.y;
                if (gx * gx + gy * gy < 1e-8f) { gx = c.x - a.x; gy = c.y - a.y; }
                if ((p.x - c.x) * gx + (p.y - c.y) * gy > 0.0f) return 0.0f;
            }
        }
    }
    float cov = sw_unit((k->hw + 0.5f * k->aa - d) / sw_max(k->aa, 1e-4f));
    if (cov <= 0.002f) return 0.0f;
    if (k->feather > 0.01f) { float f = sw_unit((t - k->s0) * sw_max(k->len * scale, 1e-3f) / k->feather); cov *= f * f; }
    if (k->dashed) { float at = t * k->len / k->period; if (at - floorf(at) > k->duty) return 0.0f; }
    return cov;
}

static Box sw_stroke_box(const Soft *s, const StrokeInst *it) {
    float pad = it->end_w[2] + 1.0f, x0, y0, x1, y1;
    if (it->meta[3] == 2u) {
        float r = it->end_w[0] + pad; x0 = it->ctrl[0] - r; y0 = it->ctrl[1] - r; x1 = it->ctrl[0] + r; y1 = it->ctrl[1] + r;
    } else {
        x0 = sw_min(it->ctrl[0], sw_min(it->ctrl[2], it->end_w[0])) - pad; x1 = sw_max(it->ctrl[0], sw_max(it->ctrl[2], it->end_w[0])) + pad;
        y0 = sw_min(it->ctrl[1], sw_min(it->ctrl[3], it->end_w[1])) - pad; y1 = sw_max(it->ctrl[1], sw_max(it->ctrl[3], it->end_w[1])) + pad;
    }
    return (Box){ sw_first(x0 * s->kx), sw_first(y0 * s->ky), sw_first(x1 * s->kx), sw_first(y1 * s->ky) };
}

static void sw_stroke(Soft *s, const StrokeInst *it, const SwClip *c, Box in) {
    SwStroke k = sw_stroke_of(s, it);
    float aa = 0.5f / sw_max(s->scale, 1.0f), reach = k.hw + k.aa;
    Ink ink = sw_ink(k.ink);
    /* In squares: most of those in the box of a curve are not near it. */
    const int side = 8;
    float away = reach + 0.7072f * (float)side / sw_min(s->kx, s->ky) + 0.5f;
    for (int y0 = in.y0; y0 < in.y1; y0 += side) for (int x0 = in.x0; x0 < in.x1; x0 += side) {
        float t; V2 mid = { ((float)x0 + side * 0.5f) / s->kx, ((float)y0 + side * 0.5f) / s->ky };
        if (sw_near(&k, mid, &t) > away) continue;
        int y1 = sw_imin(y0 + side, in.y1), x1 = sw_imin(x0 + side, in.x1);
        for (int y = y0; y < y1; y++) {
            uint32_t *row = s->px + (size_t)y * (size_t)s->w;
            for (int x = x0; x < x1; x++) {
                V2 p = { sw_x(s, x), sw_y(s, y) };
                float cov = sw_stroke_at(&k, p, s->scale);
                if (cov <= 0.0f) continue;
                Ink part = sw_times(ink, sw_16(cov * sw_clip_at(c, p.x, p.y, aa)));
                if (part.a > 33u) row[x] = sw_over(row[x], part);
            }
        }
    }
}

/* ---- Triangles ---- */

static void sw_tri(Soft *s, const TriInst *it, const SwClip *c, Box in) {
    float ink[3][4], aa = 0.5f / sw_max(s->scale, 1.0f);
    sw_halves(&it->ink_a, ink[0], 4); sw_halves(&it->ink_b, ink[1], 4); sw_halves(&it->ink_c, ink[2], 4);
    /* In 256ths of a pixel, as cards do, so that two that share a side leave nothing between them. */
    int64_t x[3] = { llroundf(it->a[0] * s->kx * 256.0f), llroundf(it->b[0] * s->kx * 256.0f), llroundf(it->c[0] * s->kx * 256.0f) };
    int64_t y[3] = { llroundf(it->a[1] * s->ky * 256.0f), llroundf(it->b[1] * s->ky * 256.0f), llroundf(it->c[1] * s->ky * 256.0f) };
    int64_t area = (x[1] - x[0]) * (y[2] - y[0]) - (x[2] - x[0]) * (y[1] - y[0]);
    if (area == 0) return;
    int o[3] = { 0, 1, 2 };
    if (area < 0) { o[1] = 2; o[2] = 1; area = -area; }
    bool one = memcmp(ink[0], ink[1], sizeof(ink[0])) == 0 && memcmp(ink[0], ink[2], sizeof(ink[0])) == 0;
    Ink all = sw_ink(ink[0]);
    int64_t dx[3], dy[3], at[3];
    for (int i = 0; i < 3; i++) {
        int a = o[(i + 1) % 3], b = o[(i + 2) % 3];
        dx[i] = x[b] - x[a]; dy[i] = y[b] - y[a];
        at[i] = dx[i] * ((int64_t)in.y0 * 256 + 128 - y[a]) - dy[i] * ((int64_t)in.x0 * 256 + 128 - x[a]);
        /* A pixel on a side belongs to the triangle that has it at its top or left. */
        if (!(dy[i] < 0 || (dy[i] == 0 && dx[i] > 0))) at[i] -= 1;
    }
    for (int py = in.y0; py < in.y1; py++) {
        int64_t w[3] = { at[0], at[1], at[2] };
        int from = -1, to = in.x1;
        for (int px = in.x0; px < in.x1; px++) {
            if ((w[0] | w[1] | w[2]) >= 0) {
                if (from < 0) from = px;
                if (!one) {
                    float v[4], k0 = (float)w[0] / (float)area, k1 = (float)w[1] / (float)area, k2 = 1.0f - k0 - k1;
                    for (int i = 0; i < 4; i++) v[i] = ink[o[0]][i] * k0 + ink[o[1]][i] * k1 + ink[o[2]][i] * k2;
                    s->line[px - in.x0] = sw_ink(v);
                }
            } else if (from >= 0) { to = px; break; }
            for (int i = 0; i < 3; i++) w[i] -= dy[i] * 256;
        }
        if (from >= 0) {
            if (one) sw_row(s, c, py, from, to, all, aa); else sw_row_of(s, c, py, from, to, s->line + (from - in.x0), aa);
        }
        for (int i = 0; i < 3; i++) at[i] += dx[i] * 256;
    }
}

/* ---- Pictures ---- */

static uint32_t sw_image_slot(uint32_t id) {
    uint32_t slot = id & ~UI_IMAGE_EXTERNAL;
    if ((id & UI_IMAGE_EXTERNAL) && slot && slot <= UI_MAX_EXTERNAL) return UI_MAX_IMAGES + slot - 1u;
    return id && id <= UI_MAX_IMAGES ? id - 1u : UINT32_MAX;
}
static void sw_scaled_free(SwScaled *z) { free(z->flat); free(z->ink); free(z->ready); memset(z, 0, sizeof(*z)); }

static Box sw_image_box(const Soft *s, const ImageInst *it) {
    /* On whole pixels, as text is: it does not change while it scrolls. */
    int w = sw_first(it->rect[2] * s->kx + 0.5f), h = sw_first(it->rect[3] * s->ky + 0.5f);
    int x = sw_first(it->rect[0] * s->kx), y = sw_first(it->rect[1] * s->ky);
    return (Box){ x, y, x + sw_imax(w, 0), y + sw_imax(h, 0) };
}

static SwScaled *sw_scaled(Soft *s, const ImageInst *it, const SwImage *im, int w, int h) {
    uint64_t tint; memcpy(&tint, &it->tint, 8);
    float uv[4]; memcpy(uv, &it->uv, sizeof(uv));
    for (int i = 0; i < s->scaled_n; i++) {
        SwScaled *z = &s->scaled[i];
        if (z->image == it->image && z->made == im->made && z->w == w && z->h == h && z->tint == tint && memcmp(z->uv, uv, sizeof(uv)) == 0) {
            z->used = s->frame; return z;
        }
    }
    if (s->scaled_n == s->scaled_cap) {
        int cap = s->scaled_cap ? s->scaled_cap * 2 : 64;
        SwScaled *more = realloc(s->scaled, (size_t)cap * sizeof(SwScaled));
        if (!more) return NULL;
        s->scaled = more; s->scaled_cap = cap;
    }
    SwScaled z = { .image = it->image, .made = im->made, .w = w, .h = h, .tint = tint, .used = s->frame };
    memcpy(z.uv, uv, sizeof(uv));
    size_t n = (size_t)w * (size_t)h;
    z.flat = malloc(n * 4u); z.ink = malloc(n * 8u); z.ready = calloc((size_t)h, 1);
    if (!z.flat || !z.ink || !z.ready) { sw_scaled_free(&z); return NULL; }
    s->scaled[s->scaled_n] = z;
    return &s->scaled[s->scaled_n++];
}

static void sw_scaled_row(SwScaled *z, const SwImage *im, const float tint[4], int y) {
    float v = sw_mix(z->uv[1], z->uv[3], ((float)y + 0.5f) / (float)z->h) * (float)im->h - 0.5f, fv = floorf(v);
    int v0 = sw_imin(sw_imax((int)fv, 0), im->h - 1), v1 = sw_imin(sw_imax((int)fv + 1, 0), im->h - 1);
    uint32_t ky = (uint32_t)((v - fv) * 256.0f + 0.5f);
    const uint8_t *top = im->px + (size_t)v0 * (size_t)im->w * 4u, *low = im->px + (size_t)v1 * (size_t)im->w * 4u;
    float u0 = z->uv[0] * (float)im->w - 0.5f, du = (z->uv[2] - z->uv[0]) * (float)im->w / (float)z->w;
    bool plain = tint[0] == 1.0f && tint[1] == 1.0f && tint[2] == 1.0f && tint[3] == 1.0f;
    for (int x = 0; x < z->w; x++) {
        float u = u0 + ((float)x + 0.5f) * du, fu = floorf(u);
        int a = sw_imin(sw_imax((int)fu, 0), im->w - 1) * 4, b = sw_imin(sw_imax((int)fu + 1, 0), im->w - 1) * 4;
        uint32_t kx = (uint32_t)((u - fu) * 256.0f + 0.5f), k[4];
        k[3] = kx * ky; k[2] = (256u - kx) * ky; k[1] = kx * (256u - ky); k[0] = (256u - kx) * (256u - ky);
        const uint8_t *p[4] = { top + a, top + b, low + a, low + b };
        uint64_t sum[4] = { 0, 0, 0, 0 };
        for (int i = 0; i < 4; i++) {
            for (int j = 0; j < 3; j++) sum[j] += (uint64_t)sw_lin[p[i][j]] * k[i];
            sum[3] += (uint64_t)(p[i][3] * 257u) * k[i];
        }
        Ink c = { (uint32_t)((sum[0] + 32768u) >> 16), (uint32_t)((sum[1] + 32768u) >> 16), (uint32_t)((sum[2] + 32768u) >> 16), (uint32_t)((sum[3] + 32768u) >> 16) };
        c.r = sw_div(c.r * c.a); c.g = sw_div(c.g * c.a); c.b = sw_div(c.b * c.a);
        if (!plain) {
            float f[4] = { (float)c.r / 65535.0f * tint[0], (float)c.g / 65535.0f * tint[1], (float)c.b / 65535.0f * tint[2], (float)c.a / 65535.0f * tint[3] };
            c = sw_ink(f);
        }
        size_t at = (size_t)y * (size_t)z->w + (size_t)x;
        z->flat[at] = sw_pack(c.r, c.g, c.b);
        uint16_t *to = z->ink + at * 4u;
        to[0] = (uint16_t)c.r; to[1] = (uint16_t)c.g; to[2] = (uint16_t)c.b; to[3] = (uint16_t)c.a;
    }
    z->ready[y] = 1;
}

static void sw_image(Soft *s, const ImageInst *it, const SwClip *c, Box in) {
    uint32_t slot = sw_image_slot(it->image);
    if (slot == UINT32_MAX || !s->images[slot].px) return;
    const SwImage *im = &s->images[slot];
    Box box = sw_image_box(s, it);
    float tint[4], aa = 0.5f / sw_max(s->scale, 1.0f);
    sw_halves(&it->tint, tint, 4);
    SwScaled *z = sw_scaled(s, it, im, box.x1 - box.x0, box.y1 - box.y0);
    if (!z) return;
    for (int y = in.y0; y < in.y1; y++) {
        int r = y - box.y0;
        if (!z->ready[r]) sw_scaled_row(z, im, tint, r);
        const uint32_t *flat = z->flat + (size_t)r * (size_t)z->w;
        const uint16_t *ink = z->ink + (size_t)r * (size_t)z->w * 4u;
        uint32_t *row = s->px + (size_t)y * (size_t)s->w;
        int in0, in1;
        sw_clip_whole(s, c, y, aa, &in0, &in1);
        for (int x = in.x0; x < in.x1; x++) {
            int u = x - box.x0;
            const uint16_t *p = ink + (size_t)u * 4u;
            if (p[3] <= 33u) continue;
            if (x >= in0 && x < in1) {
                if (p[3] == SW_ONE) { row[x] = flat[u]; continue; }
                row[x] = sw_over(row[x], (Ink){ p[0], p[1], p[2], p[3] });
            } else {
                Ink k = sw_times((Ink){ p[0], p[1], p[2], p[3] }, sw_16(sw_clip_at(c, sw_x(s, x), sw_y(s, y), aa)));
                if (k.a > 33u) row[x] = sw_over(row[x], k);
            }
        }
    }
}

static uint32_t sw_upload(Soft *s, uint32_t image, const uint8_t *rgba, uint64_t len, uint32_t w, uint32_t h) {
    if (!rgba || w == 0u || h == 0u || w > 16384u || h > 16384u || (uint64_t)w * h * 4u > len) return 0u;
    uint32_t slot = image ? sw_image_slot(image) : UINT32_MAX;
    for (uint32_t i = 0u; !image && slot == UINT32_MAX && i < UI_MAX_IMAGES; i++) if (!s->images[i].px) slot = i;
    if (slot == UINT32_MAX) return 0u;
    uint8_t *px = malloc((size_t)w * h * 4u);
    if (!px) return 0u;
    memcpy(px, rgba, (size_t)w * h * 4u);
    free(s->images[slot].px);
    s->images[slot] = (SwImage){ px, (int)w, (int)h, ++s->made };
    return image ? image : slot + 1u;
}
static void sw_release(Soft *s, uint32_t image) {
    uint32_t slot = sw_image_slot(image);
    if (slot == UINT32_MAX) return;
    free(s->images[slot].px);
    s->images[slot] = (SwImage){ NULL, 0, 0, ++s->made };
}

/* ---- The window ---- */

static Soft *sw_new(void) {
    if (!sw_enc[16384]) {
        for (int i = 0; i < 256; i++) sw_lin[i] = (uint16_t)(sw_decode((float)i / 255.0f) * 65535.0f + 0.5f);
        for (int i = 0; i <= 16384; i++) sw_enc[i] = (uint8_t)(sw_unit(sw_encode((float)i / 16383.75f)) * 255.0f + 0.5f);
    }
    Soft *s = calloc(1, sizeof(Soft));
    if (!s) return NULL;
    s->glyphs = malloc(SW_GLYPHS * sizeof(GlyphInst)); s->clips = malloc(UI_CLIP_CAP * sizeof(ClipRect));
    if (!s->glyphs || !s->clips) { free(s->glyphs); free(s->clips); free(s); return NULL; }
    return s;
}
static void sw_free(Soft *s) {
    if (!s) return;
    for (uint32_t i = 0; i < UI_MAX_IMAGES + UI_MAX_EXTERNAL; i++) free(s->images[i].px);
    for (int i = 0; i < s->scaled_n; i++) sw_scaled_free(&s->scaled[i]);
    free(s->scaled); free(s->px); free(s->glyphs); free(s->clips); free(s->clip); free(s->items);
    free(s->tiles); free(s->before); free(s->dirty); free(s->regions); free(s->line); free(s);
}

static bool sw_size(Soft *s, float vw, float vh, float scale) {
    int w = sw_imin(sw_imax((int)roundf(vw * scale), 1), 16384), h = sw_imin(sw_imax((int)roundf(vh * scale), 1), 16384);
    if (s->scale != scale || s->vw != vw || s->vh != vh) s->all = true;
    s->vw = vw; s->vh = vh; s->scale = scale; s->kx = (float)w / vw; s->ky = (float)h / vh;
    if (s->px && s->w == w && s->h == h) return true;
    free(s->px); free(s->tiles); free(s->before); free(s->dirty); free(s->regions); free(s->line);
    s->w = w; s->h = h; s->cols = (w + SW_TILE_W - 1) / SW_TILE_W; s->rows = (h + SW_TILE_H - 1) / SW_TILE_H;
    size_t n = (size_t)s->cols * (size_t)s->rows;
    s->px = malloc((size_t)w * (size_t)h * 4u); s->tiles = calloc(n, 8u); s->before = calloc(n, 8u); s->dirty = calloc(n, 1u);
    s->regions = malloc((size_t)s->rows * sizeof(Box)); s->line = malloc((size_t)w * sizeof(Ink));
    s->all = true;
    if (s->px && s->tiles && s->before && s->dirty && s->regions && s->line) return true;
    free(s->px); s->px = NULL;
    return false;
}

static const SwClip sw_no_clip = { .none = true, .px = { 0, 0, 16384, 16384 } };
static uint32_t sw_slot(uint32_t flags) { return (flags & UI_FLAG_CLIP_INDEX) ? flags >> 16 : UI_NO_CLIP; }
/* The clip of an item: one of the frame's, or its own, which is put in `own`. */
static const SwClip *sw_clip_for(const Soft *s, const SwItem *i, SwClip *own) {
    uint32_t slot = UI_NO_CLIP;
    switch (i->kind) {
        case SW_QUAD: { const QuadInst *q = i->it; slot = sw_slot(q->flags); if (slot == UI_NO_CLIP) { float r[4]; memcpy(r, &q->clip, 16); *own = sw_clip_of(s, r, NULL); return own; } break; }
        case SW_IMAGE: { const ImageInst *q = i->it; slot = sw_slot(q->flags); if (slot == UI_NO_CLIP) { float r[4]; memcpy(r, &q->clip, 16); *own = sw_clip_of(s, r, NULL); return own; } break; }
        case SW_TRI: slot = ((const TriInst *)i->it)->meta[0]; break;
        case SW_STROKE: slot = ((const StrokeInst *)i->it)->meta[0]; break;
        case SW_GLYPH: slot = ((const GlyphInst *)i->it)->clip_ix & 0xFFFFu; break;
    }
    return slot < s->clip_n ? &s->clip[slot] : &sw_no_clip;
}

static bool sw_clips(Soft *s, uint32_t n) {
    if (n > s->clip_cap) {
        SwClip *more = realloc(s->clip, (size_t)n * 2u * sizeof(SwClip));
        if (!more) return false;
        s->clip = more; s->clip_cap = n * 2u;
    }
    for (uint32_t i = s->clip_n; i < n; i++) {
        float rect[4], radii[4]; memcpy(rect, &s->clips[i].rect, 16); memcpy(radii, &s->clips[i].radii, 16);
        s->clip[i] = sw_clip_of(s, rect, radii);
        s->clip[i].hash = sw_hash(&s->clips[i], sizeof(ClipRect), 7u);
    }
    s->clip_n = n;
    return true;
}

/* Puts an item in the list, and in the sums of the squares of the window that it touches. */
static void sw_add(Soft *s, SwKind kind, const void *it) {
    SwItem i = { it, kind, { 0 } };
    uint64_t h = 0;
    switch (kind) {
        case SW_QUAD: {
            SwQuad q = sw_quad_of(s, it); float pad = sw_quad_pad(&q);
            if (sw_plain(&q)) { if (q.fill[3] <= 0.0005f) return; pad = 0.0f; }
            i.box = (Box){ sw_first((q.x - pad) * s->kx), sw_first((q.y - pad) * s->ky), sw_first((q.x + q.w + pad) * s->kx), sw_first((q.y + q.h + pad) * s->ky) };
            QuadInst k = *(const QuadInst *)it; if (k.flags & UI_FLAG_CLIP_INDEX) k.flags &= 0xFFFFu;
            h = sw_hash(&k, sizeof(k), 1u); break;
        }
        case SW_TRI: {
            TriInst k = *(const TriInst *)it;
            float x0 = sw_min(k.a[0], sw_min(k.b[0], k.c[0])), x1 = sw_max(k.a[0], sw_max(k.b[0], k.c[0]));
            float y0 = sw_min(k.a[1], sw_min(k.b[1], k.c[1])), y1 = sw_max(k.a[1], sw_max(k.b[1], k.c[1]));
            i.box = (Box){ sw_first(x0 * s->kx) - 1, sw_first(y0 * s->ky) - 1, sw_first(x1 * s->kx) + 1, sw_first(y1 * s->ky) + 1 };
            k.meta[0] = 0u; h = sw_hash(&k, sizeof(k), 2u); break;
        }
        case SW_IMAGE: {
            ImageInst k = *(const ImageInst *)it;
            uint32_t slot = sw_image_slot(k.image);
            if (slot == UINT32_MAX || !s->images[slot].px) return;
            i.box = sw_image_box(s, it);
            if (k.flags & UI_FLAG_CLIP_INDEX) k.flags &= 0xFFFFu;
            h = sw_hash(&k, sizeof(k), 3u + s->images[slot].made); break;
        }
        case SW_STROKE: { StrokeInst k = *(const StrokeInst *)it; i.box = sw_stroke_box(s, it); k.meta[0] = 0u; h = sw_hash(&k, sizeof(k), 4u); break; }
        case SW_GLYPH: {
            GlyphInst k = *(const GlyphInst *)it; float size[2]; sw_halves(&k.size, size, 2);
            float x = floorf(k.pos[0]), y = floorf(k.pos[1]);
            if (!(fabsf(x) < 1e6f && fabsf(y) < 1e6f)) return;
            i.box = (Box){ (int)x, (int)y, (int)x + (int)size[0] + (k.pos[0] > x), (int)y + (int)size[1] + (k.pos[1] > y) };
            k.clip_ix &= 0xFFFF0000u; h = sw_hash(&k, sizeof(k), 5u); break;
        }
    }
    SwClip own; const SwClip *c = sw_clip_for(s, &i, &own);
    i.box = sw_cut(sw_cut(i.box, c->px), (Box){ 0, 0, s->w, s->h });
    if (sw_empty(i.box)) return;
    if (c != &own) h ^= c->hash * 31u;
    if (s->item_n == s->item_cap) {
        uint32_t cap = s->item_cap ? s->item_cap * 2u : 4096u;
        SwItem *more = realloc(s->items, (size_t)cap * sizeof(SwItem));
        if (!more) return;
        s->items = more; s->item_cap = cap;
    }
    s->items[s->item_n++] = i;
    for (int r = i.box.y0 / SW_TILE_H; r <= (i.box.y1 - 1) / SW_TILE_H; r++) for (int k = i.box.x0 / SW_TILE_W; k <= (i.box.x1 - 1) / SW_TILE_W; k++) {
        uint64_t *t = &s->tiles[r * s->cols + k];
        *t = (*t ^ h) * 0x9E3779B97F4A7C15u; *t ^= *t >> 31;
    }
}

/* Whether nothing under it can be seen in the box. */
static bool sw_covers(const Soft *s, const SwItem *i, Box in) {
    if (i->kind != SW_QUAD || i->box.x0 > in.x0 || i->box.y0 > in.y0 || i->box.x1 < in.x1 || i->box.y1 < in.y1) return false;
    SwQuad q = sw_quad_of(s, i->it);
    if (!sw_plain(&q) || q.fill[3] < 0.99999f) return false;
    SwClip own;
    return sw_clip_for(s, i, &own)->round <= 0.0f;
}

static void sw_region(Soft *s, Box in) {
    uint32_t from = s->item_n;
    while (from > 0u && !sw_covers(s, &s->items[from - 1u], in)) from--;
    if (from > 0u) from--;
    else for (int y = in.y0; y < in.y1; y++) sw_fill(s->px + (size_t)y * (size_t)s->w + in.x0, in.x1 - in.x0, s->back);
    for (uint32_t n = from; n < s->item_n; n++) {
        const SwItem *i = &s->items[n];
        Box box = sw_cut(i->box, in);
        if (sw_empty(box)) continue;
        SwClip own; const SwClip *c = sw_clip_for(s, i, &own);
        switch (i->kind) {
            case SW_QUAD: sw_quad(s, i->it, c, box); break;
            case SW_TRI: sw_tri(s, i->it, c, box); break;
            case SW_IMAGE: sw_image(s, i->it, c, box); break;
            case SW_STROKE: sw_stroke(s, i->it, c, box); break;
            case SW_GLYPH: sw_glyph(s, i->it, c, box); break;
        }
    }
}

/* Everything in a layer and band, in the order of the shaders: rectangles, triangles, pictures, lines, text. */
#define SW_EACH(kind, list, count, over, band, in_clip) \
    if (list) for (uint32_t n = 0u; n < (count); n++) if (((over) != 0u) == layer && (band) == b && (in_clip)) sw_add(s, kind, &(list)[n]);

/* Draws what changed. `regions` then has where; false if there is no memory. */
static bool sw_frame(
    Soft *s, UiText *text, bool light, uint32_t icons,
    const QuadInst *quads, uint32_t qn, const TriInst *tris, uint32_t tn, const TextRun *runs, uint32_t rn, const uint8_t *bytes, uint64_t len,
    const StrokeInst *strokes, uint32_t sn, const ImageInst *images, uint32_t in, const ClipRect *clips, uint32_t cn, float side
) {
    s->frame++;
    uint32_t dark = light ? 0xFFECECECu : 0xFF161618u;
    if (s->back != dark) { s->back = dark; s->all = true; }
    uint32_t own = clips ? (cn < UI_CLIP_CAP ? cn : UI_CLIP_CAP) : 0u;
    QuadInst bar; memset(&bar, 0, sizeof(bar));
    if (isfinite(side) && side > 0.0f) {
        const uint16_t dim[4] = { 0x1C76, 0x1C76, 0x1D40, 0x3C00 };
        bar.rect[2] = side; bar.rect[3] = s->vh; memcpy(&bar.fill, dim, 8);
    }
    /* What there is in each band, to look only at those. */
    uint32_t used[2][UI_BAND_MASK_WORDS] = { 0 }, texts[2][UI_BAND_MASK_WORDS] = { 0 };
    ui_band_mask_set(used[0], 0u);
    for (uint32_t i = 0u; quads && i < qn; i++) ui_band_mask_set(used[(quads[i].flags & UI_FLAG_OVERLAY) != 0u], ui_draw_band(quads[i].flags));
    for (uint32_t i = 0u; images && i < in; i++) ui_band_mask_set(used[(images[i].flags & UI_FLAG_OVERLAY) != 0u], ui_draw_band(images[i].flags));
    for (uint32_t i = 0u; tris && i < tn; i++) ui_band_mask_set(used[(tris[i].meta[1] & UI_FLAG_OVERLAY) != 0u], ui_tri_band(&tris[i]));
    for (uint32_t i = 0u; strokes && i < sn; i++) ui_band_mask_set(used[(strokes[i].meta[2] & UI_STROKE_OVERLAY) != 0u], ui_stroke_band(&strokes[i]));
    if (!runs || !bytes) rn = 0u;
    if (icons > rn) icons = rn;
    for (uint32_t i = 0u; i < rn; i++) { uint32_t o = (runs[i].align & UI_RUN_OVERLAY) != 0u, b = ui_run_band(&runs[i]); ui_band_mask_set(used[o], b); ui_band_mask_set(texts[o], b); }

    bool fresh = SW_BEGIN(text), again;
    do {
        again = false;
        if (own) memcpy(s->clips, clips, (size_t)own * sizeof(ClipRect));
        uint32_t clip_n = own, g = 0u;
        s->clip_n = 0u; s->item_n = 0u;
        if (!sw_clips(s, own)) return false;
        memset(s->tiles, 0, (size_t)s->cols * (size_t)s->rows * 8u);
        for (uint32_t layer = 0u; layer < 2u; layer++)
            for (uint32_t b = ui_band_mask_next(used[layer], 0u); b <= UI_MAX_DRAW_BAND; b = ui_band_mask_next(used[layer], b + 1u)) {
                if (layer == 0u && b == 0u && bar.rect[2] > 0.0f) sw_add(s, SW_QUAD, &bar);
                SW_EACH(SW_QUAD, quads, qn, quads[n].flags & UI_FLAG_OVERLAY, ui_draw_band(quads[n].flags), inst_clip_ok(quads[n].flags, own))
                SW_EACH(SW_TRI, tris, tn, tris[n].meta[1] & UI_FLAG_OVERLAY, ui_tri_band(&tris[n]), clip_ok(tris[n].meta[0], own))
                SW_EACH(SW_IMAGE, images, in, images[n].flags & UI_FLAG_OVERLAY, ui_draw_band(images[n].flags), inst_clip_ok(images[n].flags, own))
                SW_EACH(SW_STROKE, strokes, sn, strokes[n].meta[2] & UI_STROKE_OVERLAY, ui_stroke_band(&strokes[n]), clip_ok(strokes[n].meta[0], own))
                if (!ui_band_mask_has(texts[layer], b)) continue;
                for (int part = icons ? 0 : 1; part < 2; part++) {
                    const TextRun *from = part ? runs + icons : runs;
                    uint32_t count = part ? rn - icons : icons;
                    if (!count || g >= SW_GLYPHS) continue;
                    SW_SHARP(text, part && s->three ? s->sharp : NULL);
                    uint32_t wrote = SW_SHAPE(text, from, count, bytes, len, layer != 0u, b, s->glyphs, g, SW_GLYPHS, s->clips, &clip_n, UI_CLIP_CAP, own);
                    SW_SHARP(text, NULL);
                    if (wrote > SW_GLYPHS - g) wrote = SW_GLYPHS - g;
                    if (!sw_clips(s, clip_n)) return false;
                    for (uint32_t n = g; n < g + wrote; n++) sw_add(s, SW_GLYPH, &s->glyphs[n]);
                    g += wrote;
                }
            }
        /* The letters did not fit with those of before: again, with only these. */
        if (!fresh) again = fresh = SW_BEGIN(text);
    } while (again);
    s->atlas = ui_text_atlas(text);
    uint32_t y0 = 0u, y1 = 0u;
    if (ui_text_take_dirty(text, &y0, &y1)) s->all = true;
    if (SW_DIRTY3(text, &y0, &y1)) s->all = true;
    s->atlas3 = s->three ? SW_ATLAS3(text) : NULL;

    s->region_n = 0;
    for (int r = 0; r < s->rows; r++) {
        int a = s->cols, b = 0;
        for (int k = 0; k < s->cols; k++) if (s->all || s->tiles[r * s->cols + k] != s->before[r * s->cols + k]) { a = sw_imin(a, k); b = k + 1; }
        if (a >= b) continue;
        Box box = { a * SW_TILE_W, r * SW_TILE_H, sw_imin(b * SW_TILE_W, s->w), sw_imin((r + 1) * SW_TILE_H, s->h) };
        Box *last = s->region_n ? &s->regions[s->region_n - 1] : NULL;
        if (last && last->y1 == box.y0) { last->x0 = sw_imin(last->x0, box.x0); last->x1 = sw_imax(last->x1, box.x1); last->y1 = box.y1; }
        else s->regions[s->region_n++] = box;
    }
    for (int i = 0; i < s->region_n; i++) sw_region(s, s->regions[i]);
    uint64_t *old = s->before; s->before = s->tiles; s->tiles = old;
    s->all = false;
    /* Pictures at a size that is no longer shown. */
    for (int i = 0; i < s->scaled_n;) {
        if (s->frame - s->scaled[i].used > 240u) { sw_scaled_free(&s->scaled[i]); s->scaled[i] = s->scaled[--s->scaled_n]; } else i++;
    }
    return true;
}

/* The picture as PNG files want it, or nothing. */
static uint8_t *sw_rgba(const Soft *s) {
    size_t n = (size_t)s->w * (size_t)s->h;
    uint8_t *px = s->px ? malloc(n * 4u) : NULL;
    for (size_t i = 0; px && i < n; i++) {
        uint32_t c = s->px[i];
        px[i * 4u] = (uint8_t)(c >> 16); px[i * 4u + 1u] = (uint8_t)(c >> 8); px[i * 4u + 2u] = (uint8_t)c; px[i * 4u + 3u] = 255u;
    }
    return px;
}
