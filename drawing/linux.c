/* The renderer of Blood's `ui` for Linux, and ours beside it for computers without a graphics card that has Vulkan.
 * tools/ui.sh has this built in place of wgpu_linux.c, which is included here whole: its functions have another name,
 * and those below, with the usual names, choose. */
#define _GNU_SOURCE
#define ui_gpu_create card_create
#define ui_gpu_destroy card_destroy
#define ui_gpu_render_scene card_render_scene
#define ui_gpu_upload_image card_upload_image
#define ui_gpu_release_image card_release_image
#define ui_gpu_read_pixels card_read_pixels
#define ui_gpu_save_png card_save_png
#define ui_gpu_resize card_resize
#define ui_gpu_retire_swapchain card_retire_swapchain
#include "wgpu_linux.c"
#undef ui_gpu_create
#undef ui_gpu_destroy
#undef ui_gpu_render_scene
#undef ui_gpu_upload_image
#undef ui_gpu_release_image
#undef ui_gpu_read_pixels
#undef ui_gpu_save_png
#undef ui_gpu_resize
#undef ui_gpu_retire_swapchain

#include <sys/mman.h>
#include <unistd.h>
#include <wayland-client.h>
#include <xcb/xcb.h>

#define SW_BEGIN(text) ui_text_begin_frame(text)
#define SW_SHAPE(text, runs, n, bytes, len, over, band, out, start, cap, clips, cn, ccap, own) \
    ui_text_shape_band(text, runs, n, bytes, len, over, out, start, cap, clips, cn, ccap, own, (int32_t)(band))
#include "soft.h"

typedef struct { struct wl_buffer *buffer; uint32_t *px; size_t size; int w, h; bool busy; Box stale; } Sheet;
/* `gpu` is what the rest of `ui` knows; without a device it is one of ours. */
typedef struct {
    UiGpu gpu; Soft *soft; UiSurfaceKind kind; uint64_t shown;
    struct wl_display *wl; struct wl_event_queue *queue; struct wl_shm *shm; struct wl_surface *surface; Sheet sheets[3];
    xcb_connection_t *xcb; xcb_window_t window; xcb_gcontext_t gc; uint8_t depth;
} Ours;

static Ours *ours(UiGpu *g) { return g && !g->instance ? (Ours *)g : NULL; }

/* MOMARK_DRAWING=processor or =card, to try one of them. */
static bool with_processor(void) {
    static int known = -1;
    if (known >= 0) return known == 1;
    const char *asked = getenv("MOMARK_DRAWING");
    if (asked && strcmp(asked, "processor") == 0) return (known = 1) == 1;
    if (asked && strcmp(asked, "card") == 0) return (known = 0) == 1;
    known = 1;
    WGPUInstance instance = acquire_instance();
    if (!instance) return true;
    WGPUInstanceEnumerateAdapterOptions only = { .nextInChain = NULL, .backends = WGPUInstanceBackend_Vulkan };
    size_t n = wgpuInstanceEnumerateAdapters(instance, &only, NULL);
    WGPUAdapter *all = n ? calloc(n, sizeof(WGPUAdapter)) : NULL;
    if (all) {
        n = wgpuInstanceEnumerateAdapters(instance, &only, all);
        for (size_t i = 0; i < n; i++) {
            WGPUAdapterInfo info = WGPU_ADAPTER_INFO_INIT;
            if (wgpuAdapterGetInfo(all[i], &info) == WGPUStatus_Success) {
                if (info.adapterType != WGPUAdapterType_CPU) known = 0;
                wgpuAdapterInfoFreeMembers(info);
            }
            wgpuAdapterRelease(all[i]);
        }
        free(all);
    }
    release_instance();
    return known == 1;
}

static void sheet_free(Sheet *b) {
    if (b->buffer) wl_buffer_destroy(b->buffer);
    if (b->px) munmap(b->px, b->size);
    memset(b, 0, sizeof(*b));
}
static void sheet_released(void *of, struct wl_buffer *buffer) { (void)buffer; ((Sheet *)of)->busy = false; }
static const struct wl_buffer_listener sheet_l = { .release = sheet_released };

static void shm_found(void *of, struct wl_registry *r, uint32_t name, const char *what, uint32_t version) {
    (void)version;
    if (strcmp(what, wl_shm_interface.name) == 0) ((Ours *)of)->shm = wl_registry_bind(r, name, &wl_shm_interface, 1);
}
static void shm_gone(void *of, struct wl_registry *r, uint32_t name) { (void)of; (void)r; (void)name; }
static const struct wl_registry_listener shm_l = { .global = shm_found, .global_remove = shm_gone };

static bool open_wayland(Ours *o, const UiSurface *surf) {
    o->wl = surf->display; o->surface = surf->wl_surface;
    o->queue = wl_display_create_queue(o->wl);
    if (!o->queue) return false;
    struct wl_display *own = wl_proxy_create_wrapper(o->wl);
    if (!own) return false;
    wl_proxy_set_queue((struct wl_proxy *)own, o->queue);
    struct wl_registry *r = wl_display_get_registry(own);
    wl_proxy_wrapper_destroy(own);
    if (!r) return false;
    wl_registry_add_listener(r, &shm_l, o);
    bool ok = wl_display_roundtrip_queue(o->wl, o->queue) >= 0;
    wl_registry_destroy(r);
    return ok && o->shm;
}

static bool sheet_make(Ours *o, Sheet *b, int w, int h) {
    sheet_free(b);
    b->size = (size_t)w * (size_t)h * 4u;
    int fd = memfd_create("momark", MFD_CLOEXEC);
    if (fd < 0) return false;
    if (ftruncate(fd, (off_t)b->size) == 0) {
        void *at = mmap(NULL, b->size, PROT_READ | PROT_WRITE, MAP_SHARED, fd, 0);
        if (at != MAP_FAILED) b->px = at;
    }
    if (b->px) {
        struct wl_shm_pool *pool = wl_shm_create_pool(o->shm, fd, (int32_t)b->size);
        b->buffer = wl_shm_pool_create_buffer(pool, 0, w, h, w * 4, WL_SHM_FORMAT_XRGB8888);
        wl_shm_pool_destroy(pool);
        wl_buffer_add_listener(b->buffer, &sheet_l, b);
    }
    close(fd);
    b->w = w; b->h = h; b->stale = (Box){ 0, 0, w, h };
    return b->buffer != NULL;
}

static Box both(Box a, Box b) {
    if (sw_empty(a)) return b;
    if (sw_empty(b)) return a;
    return (Box){ sw_imin(a.x0, b.x0), sw_imin(a.y0, b.y0), sw_imax(a.x1, b.x1), sw_imax(a.y1, b.y1) };
}

static bool show_wayland(Ours *o) {
    Soft *s = o->soft;
    if (wl_display_dispatch_queue_pending(o->wl, o->queue) < 0) return false;
    Sheet *b = NULL;
    for (int tries = 0; !b && tries < 50; tries++) {
        for (int i = 0; i < 3 && !b; i++) if (!o->sheets[i].busy) b = &o->sheets[i];
        if (!b && wl_display_roundtrip_queue(o->wl, o->queue) < 0) return false;
        if (!b) nanosleep(&(struct timespec){ 0, 1000000L }, NULL);
    }
    if (!b) return false;
    if (b->w != s->w || b->h != s->h) { if (!sheet_make(o, b, s->w, s->h)) return false; }
    /* Each of them lacks what was drawn since it was shown. */
    Box now = { 0, 0, 0, 0 };
    for (int i = 0; i < s->region_n; i++) now = both(now, s->regions[i]);
    for (int i = 0; i < 3; i++) o->sheets[i].stale = both(o->sheets[i].stale, now);
    Box copy = sw_cut(b->stale, (Box){ 0, 0, s->w, s->h });
    for (int y = copy.y0; y < copy.y1; y++) {
        size_t at = (size_t)y * (size_t)s->w + (size_t)copy.x0;
        if (copy.x1 > copy.x0) memcpy(b->px + at, s->px + at, (size_t)(copy.x1 - copy.x0) * 4u);
    }
    b->stale = (Box){ 0, 0, 0, 0 }; b->busy = true;
    wl_surface_attach(o->surface, b->buffer, 0, 0);
    if (wl_proxy_get_version((struct wl_proxy *)o->surface) >= 4u) {
        for (int i = 0; i < s->region_n; i++) {
            Box r = s->regions[i];
            wl_surface_damage_buffer(o->surface, r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0);
        }
    } else wl_surface_damage(o->surface, 0, 0, INT32_MAX, INT32_MAX);
    wl_surface_commit(o->surface);
    return true;
}

static bool show_xcb(Ours *o) {
    Soft *s = o->soft;
    if (!o->gc) {
        xcb_get_geometry_reply_t *is = xcb_get_geometry_reply(o->xcb, xcb_get_geometry(o->xcb, o->window), NULL);
        if (!is) return false;
        o->depth = is->depth; free(is);
        o->gc = xcb_generate_id(o->xcb);
        xcb_create_gc(o->xcb, o->gc, o->window, 0, NULL);
    }
    size_t most = (size_t)xcb_get_maximum_request_length(o->xcb) * 4u - 64u;
    for (int i = 0; i < s->region_n; i++) {
        /* Whole rows: they are together in memory. */
        int step = sw_imax(1, (int)(most / ((size_t)s->w * 4u)));
        for (int y = s->regions[i].y0; y < s->regions[i].y1; y += step) {
            int rows = sw_imin(step, s->regions[i].y1 - y);
            xcb_put_image(o->xcb, XCB_IMAGE_FORMAT_Z_PIXMAP, o->window, o->gc, (uint16_t)s->w, (uint16_t)rows, 0, (int16_t)y, 0, o->depth,
                (uint32_t)s->w * (uint32_t)rows * 4u, (const uint8_t *)(s->px + (size_t)y * (size_t)s->w));
        }
    }
    /* It has drawn when it answers: pictures do not wait in a row. */
    free(xcb_get_input_focus_reply(o->xcb, xcb_get_input_focus(o->xcb), NULL));
    return xcb_connection_has_error(o->xcb) == 0;
}

static void ours_free(Ours *o) {
    for (int i = 0; i < 3; i++) sheet_free(&o->sheets[i]);
    if (o->shm) wl_shm_destroy(o->shm);
    if (o->queue) wl_event_queue_destroy(o->queue);
    if (o->gc) xcb_free_gc(o->xcb, o->gc);
#if UI_LINUX_MEASURE_DIRECT_HB
    if (o->gpu.text) ui_measure_forget_text(o->gpu.text);
#endif
    if (o->gpu.text) ui_text_destroy(o->gpu.text);
    sw_free(o->soft);
    free(o);
}

UiGpu *ui_gpu_create(const UiSurface *surf, uint32_t width_pt, uint32_t height_pt, float scale) {
    if (!with_processor()) return card_create(surf, width_pt, height_pt, scale);
    Ours *o = calloc(1, sizeof(Ours));
    if (!o) return NULL;
    UiGpu *g = &o->gpu;
    g->width_pt = width_pt > 0u ? width_pt : 1u; g->height_pt = height_pt > 0u ? height_pt : 1u;
    g->scale = isfinite(scale) && scale >= 0.25f ? scale : 1.0f;
    g->max_dim = UI_MAX_IMAGE_DIM;
    o->kind = surf ? surf->kind : UI_SURFACE_HEADLESS;
    g->headless = o->kind == UI_SURFACE_HEADLESS;
    g->text = ui_text_create(g->scale);
    o->soft = sw_new();
    bool ok = g->text && o->soft;
    if (ok && o->kind == UI_SURFACE_WAYLAND) ok = open_wayland(o, surf);
    if (o->kind == UI_SURFACE_XCB) { o->xcb = surf->display; o->window = surf->xcb_window; }
    if (!ok) { ours_free(o); return NULL; }
    return g;
}
void ui_gpu_destroy(UiGpu *g) { Ours *o = ours(g); if (o) ours_free(o); else card_destroy(g); }

void ui_gpu_resize(UiGpu *g, uint32_t width_pt, uint32_t height_pt, float scale) {
    if (!ours(g)) { card_resize(g, width_pt, height_pt, scale); return; }
    if (width_pt) g->width_pt = width_pt;
    if (height_pt) g->height_pt = height_pt;
    if (isfinite(scale) && scale >= 0.25f && scale != g->scale) { g->scale = scale; ui_text_set_scale(g->text, scale); }
}
void ui_gpu_retire_swapchain(UiGpu *g) { Ours *o = ours(g); if (o) o->soft->all = true; else card_retire_swapchain(g); }

uint32_t ui_gpu_upload_image(UiGpu *g, uint32_t image, const uint8_t *rgba, uint64_t len, uint32_t w, uint32_t h) {
    Ours *o = ours(g);
    return o ? sw_upload(o->soft, image, rgba, len, w, h) : card_upload_image(g, image, rgba, len, w, h);
}
void ui_gpu_release_image(UiGpu *g, uint32_t image) { Ours *o = ours(g); if (o) sw_release(o->soft, image); else card_release_image(g, image); }

uint64_t ui_gpu_render_scene(
    UiGpu *g, const TriInst *tris, uint32_t tn, const QuadInst *quads, uint32_t qn, const TextRun *runs, uint32_t rn, const uint8_t *bytes, uint64_t len,
    const StrokeInst *strokes, uint32_t sn, const ImageInst *images, uint32_t in, const ClipRect *clips, uint32_t cn, float side
) {
    Ours *o = ours(g);
    if (!o) return card_render_scene(g, tris, tn, quads, qn, runs, rn, bytes, len, strokes, sn, images, in, clips, cn, side);
    uint32_t icons = g->icon_run_prefix;
    g->icon_run_prefix = 0u;
    uint64_t t0 = now_ns();
    if (!sw_size(o->soft, (float)g->width_pt, (float)g->height_pt, g->scale)) return 0u;
    g->px_w = (uint32_t)o->soft->w; g->px_h = (uint32_t)o->soft->h;
    /* Not more often than a screen shows them. Wayland tells by itself. */
    if (o->kind == UI_SURFACE_XCB && t0 - o->shown < 14000000u) nanosleep(&(struct timespec){ 0, (long)(14000000u - (t0 - o->shown)) }, NULL);
    if (!sw_frame(o->soft, g->text, g->theme_light, icons, quads, qn, tris, tn, runs, rn, bytes, len, strokes, sn, images, in, clips, cn, side)) return 0u;
    if (o->kind == UI_SURFACE_WAYLAND && !show_wayland(o)) { o->soft->all = true; return 0u; }
    if (o->kind == UI_SURFACE_XCB && !show_xcb(o)) return 0u;
    o->shown = now_ns();
    uint64_t us = (o->shown - t0) / 1000u;
    return us ? us : 1u;
}

uint64_t ui_gpu_read_pixels(UiGpu *g, uint8_t *dst, uint64_t cap) {
    Ours *o = ours(g);
    if (!o) return card_read_pixels(g, dst, cap);
    Soft *s = o->soft;
    if (!g->headless || !s->px) return 0u;
    if (cap == 0u) return (uint64_t)s->w << 32 | (uint64_t)s->h;
    uint64_t total = (uint64_t)s->w * (uint64_t)s->h * 4u;
    if (!dst || cap < total) return 0u;
    memcpy(dst, s->px, total);
    return total;
}

bool ui_gpu_save_png(UiGpu *g, const char *path) {
    Ours *o = ours(g);
    if (!o) return card_save_png(g, path);
    if (!g->headless || !path || !o->soft->px) return false;
    uint8_t *px = sw_rgba(o->soft);
    if (!px) return false;
    bool ok = write_png(path, px, (uint32_t)o->soft->w, (uint32_t)o->soft->h);
    free(px);
    return ok;
}
