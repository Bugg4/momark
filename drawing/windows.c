/* The renderer of Blood's `ui` for Windows, and ours beside it for computers whose graphics card cannot do what that
 * one asks. tools/ui.sh has this built in place of d3d12_win.c, which is included here whole: its functions have
 * another name, and those below, with the usual names, choose. */
#define ui_gpu_create card_create
#define ui_gpu_destroy card_destroy
#define ui_gpu_resize card_resize
#define ui_gpu_render card_render
#define ui_gpu_pending_fence card_pending_fence
#define ui_gpu_upload_image card_upload_image
#define ui_gpu_release_image card_release_image
#define ui_gpu_upload_external_pixels card_upload_external_pixels
#define ui_gpu_clear_external_texture card_clear_external_texture
#define ui_gpu_read_pixels card_read_pixels
#define ui_gpu_save_png card_save_png
#include "d3d12_win.c"
#undef ui_gpu_create
#undef ui_gpu_destroy
#undef ui_gpu_resize
#undef ui_gpu_render
#undef ui_gpu_pending_fence
#undef ui_gpu_upload_image
#undef ui_gpu_release_image
#undef ui_gpu_upload_external_pixels
#undef ui_gpu_clear_external_texture
#undef ui_gpu_read_pixels
#undef ui_gpu_save_png

/* It starts again by itself, at the next picture, when the letters did not fit. */
static bool sw_begin(UiText *t) { ui_text_begin_frame(t); return true; }
#define SW_BEGIN(text) sw_begin(text)
#define SW_SHAPE(text, runs, n, bytes, len, over, band, out, start, cap, clips, cn, ccap, own) \
    ui_text_shape_band(text, runs, n, bytes, len, over, band, out, start, cap, clips, cn, ccap, own)
#define SW_SHARP(text, bits) ui_text_set_ct_mask(text, bits, SW_GLYPHS)
#define SW_DIRTY3(text, y0, y1) ui_text_take_dirty_rgba(text, y0, y1)
#define SW_ATLAS3(text) ui_text_atlas_rgba(text)
#include <malloc.h>
#include "soft.h"

HRESULT WINAPI DwmFlush(void);

/* `gpu` is what the rest of `ui` knows; without what is shared by the windows of a card it is one of ours. */
typedef struct { UiGpu gpu; Soft *soft; QuadInst *quads; uint32_t cap; uint64_t shown; HMONITOR monitor; uint64_t ct_gen; } Ours;
static Ours *ours(UiGpu *g) { return g && !g->shared ? (Ours *)g : NULL; }

static int g_processor = -1;

/* Whether the card that the other renderer would take is a real one that has its shaders: those of version 6, which
 * cards before about 2012 do not have even with Direct3D 12. MOMARK_DRAWING=processor or =card, to try one of them. */
static bool with_processor(void) {
    if (g_processor >= 0) return g_processor == 1;
    char asked[16] = { 0 };
    DWORD n = GetEnvironmentVariableA("MOMARK_DRAWING", asked, sizeof(asked));
    if (n < sizeof(asked) && strcmp(asked, "processor") == 0) return (g_processor = 1) == 1;
    if (n < sizeof(asked) && strcmp(asked, "card") == 0) return (g_processor = 0) == 1;
    g_processor = 1;
    IDXGIFactory6 *factory = NULL;
    if (FAILED(CreateDXGIFactory2(0u, &UI_IID_IDXGIFactory6, (void **)&factory)) || !factory) return true;
    for (UINT i = 0u;; i++) {
        IDXGIAdapter1 *card = NULL;
        if (FAILED(IDXGIFactory6_EnumAdapterByGpuPreference(factory, i, DXGI_GPU_PREFERENCE_MINIMUM_POWER, &IID_IDXGIAdapter1, (void **)&card)) || !card) break;
        DXGI_ADAPTER_DESC1 is;
        memset(&is, 0, sizeof(is));
        bool real = SUCCEEDED(IDXGIAdapter1_GetDesc1(card, &is)) && !(is.Flags & DXGI_ADAPTER_FLAG_SOFTWARE) && !(is.VendorId == 0x1414u && is.DeviceId == 0x008cu);
        ID3D12Device *device = NULL;
        if (real && SUCCEEDED(D3D12CreateDevice((IUnknown *)card, D3D_FEATURE_LEVEL_11_0, &IID_ID3D12Device, (void **)&device)) && device) {
            D3D12_FEATURE_DATA_SHADER_MODEL has = { D3D_SHADER_MODEL_6_0 };
            if (SUCCEEDED(ID3D12Device_CheckFeatureSupport(device, D3D12_FEATURE_SHADER_MODEL, &has, sizeof(has))) && has.HighestShaderModel >= D3D_SHADER_MODEL_6_0) g_processor = 0;
            COM_RELEASE(device);
            COM_RELEASE(card);
            break;
        }
        COM_RELEASE(card);
    }
    COM_RELEASE(factory);
    return g_processor == 1;
}

static void ours_free(Ours *o) {
    if (o->gpu.text) ui_text_destroy(o->gpu.text);
    sw_free(o->soft);
    _aligned_free(o->quads);
    free(o);
}

UiGpu *ui_gpu_create(const UiWinSurface *surf, uint32_t width_pt, uint32_t height_pt, float scale) {
    if (!with_processor()) {
        UiGpu *g = card_create(surf, width_pt, height_pt, scale);
        if (g || (surf && surf->kind == UI_WIN_SURFACE_DCOMP)) return g;
        g_processor = 1;
    }
    /* In a window as they have always been, where a picture can be put: `ui` tries it after this one. */
    if (surf && surf->kind == UI_WIN_SURFACE_DCOMP) return NULL;
    Ours *o = calloc(1, sizeof(Ours));
    if (!o) return NULL;
    UiGpu *g = &o->gpu;
    InitializeSRWLock(&g->pso_mu);
    InitializeConditionVariable(&g->shader_cv);
    if (surf) g->surf = *surf;
    ui_gpu_refresh_cleartype();
    g->headless = !surf || surf->kind == UI_WIN_SURFACE_HEADLESS;
    g->theme_light = g->surf.theme_light;
    g->width_pt = width_pt > 0u ? width_pt : 1u;
    g->height_pt = height_pt > 0u ? height_pt : 1u;
    g->scale = isfinite(scale) && scale >= 0.5f ? scale : 1.0f;
    g->text = ui_text_create(g->scale);
    o->soft = sw_new();
    if (!g->text || !o->soft) { ours_free(o); return NULL; }
    return g;
}
void ui_gpu_destroy(UiGpu *g) { Ours *o = ours(g); if (o) ours_free(o); else card_destroy(g); }

bool ui_gpu_resize(UiGpu *g, uint32_t width_pt, uint32_t height_pt, float scale) {
    if (!ours(g)) return card_resize(g, width_pt, height_pt, scale);
    g->width_pt = width_pt > 0u ? width_pt : 1u;
    g->height_pt = height_pt > 0u ? height_pt : 1u;
    if (isfinite(scale) && scale >= 0.5f && scale != g->scale) { g->scale = scale; ui_text_set_scale(g->text, scale); }
    return true;
}
uint64_t ui_gpu_pending_fence(UiGpu *g, uint64_t token) { return ours(g) ? 0u : card_pending_fence(g, token); }

uint32_t ui_gpu_upload_image(UiGpu *g, uint32_t image, const uint8_t *rgba, uint64_t len, uint32_t w, uint32_t h) {
    Ours *o = ours(g);
    return o ? sw_upload(o->soft, image, rgba, len, w, h) : card_upload_image(g, image, rgba, len, w, h);
}
void ui_gpu_release_image(UiGpu *g, uint32_t image) { Ours *o = ours(g); if (o) sw_release(o->soft, image); else card_release_image(g, image); }
/* MoMark has none of these. */
bool ui_gpu_upload_external_pixels(UiGpu *g, uint32_t slot, const uint8_t *px, uint64_t len, uint32_t w, uint32_t h, uint32_t row, uint32_t order) {
    return ours(g) ? false : card_upload_external_pixels(g, slot, px, len, w, h, row, order);
}
bool ui_gpu_clear_external_texture(UiGpu *g, uint32_t slot) { return ours(g) ? false : card_clear_external_texture(g, slot); }

/* As sharp as Windows has been asked to make text. */
static void sharpen(Ours *o) {
    UiGpu *g = &o->gpu; Soft *s = o->soft;
    bool wanted = false; int env = -1; uint64_t gen = 0u;
    UiClearTypeParams p = { .gamma = 1.8f, .enhanced_contrast = 0.5f, .cleartype_level = 1.0f };
    (void)ct_read_cfg(&wanted, &env, &gen, &p);
    if (env == 0 || g->headless || !(wanted || env == 1)) { s->three = false; ui_text_set_cleartype(g->text, false); return; }
    HMONITOR on = MonitorFromWindow((HWND)g->surf.hwnd, MONITOR_DEFAULTTONEAREST);
    if (s->three && o->monitor == on && o->ct_gen == gen) return;
    o->monitor = on; o->ct_gen = gen;
    (void)ui_text_query_cleartype_params(g->text, (void *)on, &p);
    s->three = !p.flat && p.cleartype_level > 0.0f;
    s->gamma = p.gamma; s->contrast = p.enhanced_contrast; s->level = p.cleartype_level; s->bgr = p.bgr;
    memset(s->threes, 0, sizeof(s->threes));
    s->all = true;
    ui_text_set_cleartype(g->text, s->three);
}

static void show(Ours *o) {
    Soft *s = o->soft; HWND window = (HWND)o->gpu.surf.hwnd;
    HDC dc = GetDC(window);
    if (!dc) { s->all = true; return; }
    for (int i = 0; i < s->region_n; i++) {
        Box r = s->regions[i];
        BITMAPINFO is;
        memset(&is, 0, sizeof(is));
        is.bmiHeader.biSize = sizeof(is.bmiHeader); is.bmiHeader.biWidth = s->w; is.bmiHeader.biHeight = -(r.y1 - r.y0);
        is.bmiHeader.biPlanes = 1; is.bmiHeader.biBitCount = 32; is.bmiHeader.biCompression = BI_RGB;
        int rows = r.y1 - r.y0;
        if (SetDIBitsToDevice(dc, r.x0, r.y0, (DWORD)(r.x1 - r.x0), (DWORD)rows, r.x0, 0, 0u, (UINT)rows,
                s->px + (size_t)r.y0 * (size_t)s->w, &is, DIB_RGB_COLORS) == 0) s->all = true;
    }
    ReleaseDC(window, dc);
    (void)GdiFlush();
}

uint64_t ui_gpu_render(
    UiGpu *g, const QuadInst *quads, uint32_t qn, const TriInst *tris, uint32_t tn, const TextRun *runs, uint32_t rn, const uint8_t *bytes, uint64_t len,
    const StrokeInst *strokes, uint32_t sn, const ImageInst *images, uint32_t in, const ClipRect *clips, uint32_t cn, float side, uint64_t flags
) {
    Ours *o = ours(g);
    if (!o) return card_render(g, quads, qn, tris, tn, runs, rn, bytes, len, strokes, sn, images, in, clips, cn, side, flags);
    Soft *s = o->soft;
    uint32_t icons = g->icon_run_prefix;
    g->icon_run_prefix = 0u;
    uint64_t t0 = now_us();
    if (!sw_size(s, (float)g->width_pt, (float)g->height_pt, g->scale)) return 0u;
    g->px_w = (uint32_t)s->w; g->px_h = (uint32_t)s->h;
    sharpen(o);
    if (!quads) qn = 0u;
    if (qn > o->cap) {
        QuadInst *more = _aligned_realloc(o->quads, (size_t)qn * 2u * sizeof(QuadInst), 16u);
        if (!more) return 0u;
        o->quads = more; o->cap = qn * 2u;
    }
    if (qn) { memcpy(o->quads, quads, (size_t)qn * sizeof(QuadInst)); snap_hairline_quads(o->quads, qn, s->kx, s->ky); }
    if (!sw_frame(s, g->text, g->theme_light, icons, o->quads, qn, tris, tn, runs, rn, bytes, len, strokes, sn, images, in, clips, cn, side)) return 0u;
    if (g->headless) { uint64_t us = now_us() - t0; return us ? us : 1u; }
    if ((flags & UI_PRESENT_OFFSCREEN) != 0u) { s->all = true; return 1u; }
    show(o);
    /* Not more often than the screen shows them. */
    if (s->region_n && t0 - o->shown < 14000u) (void)DwmFlush();
    o->shown = now_us();
    uint64_t us = o->shown - t0;
    return us ? us : 1u;
}

uint64_t ui_gpu_read_pixels(UiGpu *g, uint8_t *dst, uint64_t cap) {
    Ours *o = ours(g);
    if (!o) return card_read_pixels(g, dst, cap);
    Soft *s = o->soft;
    if (!s->px) return 0u;
    if (!dst || cap == 0u) return (uint64_t)s->w << 32 | (uint64_t)s->h;
    uint64_t total = (uint64_t)s->w * (uint64_t)s->h * 4u;
    if (cap < total) return 0u;
    memcpy(dst, s->px, (size_t)total);
    return total;
}
bool ui_gpu_save_png(UiGpu *g, const char *path) {
    Ours *o = ours(g);
    if (!o) return card_save_png(g, path);
    uint8_t *px = path && path[0] ? sw_rgba(o->soft) : NULL;
    bool ok = px && write_png_rgba(path, px, (uint32_t)o->soft->w, (uint32_t)o->soft->h);
    free(px);
    return ok;
}
