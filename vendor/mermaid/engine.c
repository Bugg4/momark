// Runs Mermaid, which is JavaScript, in QuickJS: text in, text out. The scripts have no files, no network and no
// clock to wait on, a limit of memory and one of time.
#include <stdbool.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include "quickjs.h"
#ifdef _WIN32
#include <windows.h>
#include <process.h>
#else
#include <pthread.h>
#endif

static const char MERMAID[] = {
#embed "mermaid.js.inc" suffix(, )
    0};

#define MEMORY ((size_t)512 << 20)
#define STACK ((size_t)16 << 20)
#define SECONDS 4.0

// One, used by the thread of the window only.
static JSRuntime *runtime;
static JSContext *context;
static double limit;
static char *answer;
static size_t answer_len;

static double now(void) {
#ifdef _WIN32
    return (double)GetTickCount64() / 1000.0;
#else
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return (double)t.tv_sec + (double)t.tv_nsec / 1e9;
#endif
}

static int is_late(JSContext *of, void *opaque) {
    (void)of; (void)opaque;
    return now() > limit;
}

static void stop(void) {
    if (context) JS_FreeContext(context);
    if (runtime) JS_FreeRuntime(runtime);
    context = NULL;
    runtime = NULL;
}

static bool start(void) {
    runtime = JS_NewRuntime();
    if (!runtime) return false;
    JS_SetMemoryLimit(runtime, MEMORY);
    JS_SetMaxStackSize(runtime, STACK * 3 / 4);
    JS_SetInterruptHandler(runtime, is_late, NULL);
    context = JS_NewContext(runtime);
    if (!context) return false;
    JSValue made = JS_Eval(context, MERMAID, sizeof MERMAID - 1, "mermaid.js", JS_EVAL_TYPE_GLOBAL);
    bool good = !JS_IsException(made);
    JS_FreeValue(context, made);
    return good;
}

typedef struct { const char *text; size_t len; } Work;

static void draw(const Work *work) {
    limit = now() + SECONDS;
    if (!context && !start()) { stop(); return; }
    JS_UpdateStackTop(runtime);
    JSValue global = JS_GetGlobalObject(context);
    JSValue f = JS_GetPropertyStr(context, global, "draw");
    JSValue text = JS_NewStringLen(context, work->text, work->len);
    JSValue made = JS_Call(context, f, global, 1, &text);
    bool good = !JS_IsException(made);
    JS_FreeValue(context, made);
    JS_FreeValue(context, text);
    JS_FreeValue(context, f);
    // What it promised.
    JSContext *of;
    int more = 1;
    while (good && more > 0) more = JS_ExecutePendingJob(runtime, &of);
    if (good && more == 0) {
        JSValue got = JS_GetPropertyStr(context, global, "answer");
        size_t len = 0;
        const char *s = JS_ToCStringLen(context, &len, got);
        if (s) {
            answer = malloc(len + 1);
            if (answer) { memcpy(answer, s, len); answer_len = len; }
            JS_FreeCString(context, s);
        }
        JS_FreeValue(context, got);
    }
    JS_FreeValue(context, global);
    // After being stopped in the middle it could be in any state: the next one starts again.
    if (!good || more < 0) stop();
}

#ifdef _WIN32
static unsigned __stdcall run(void *work) { draw(work); return 0; }
#else
static void *run(void *work) { draw(work); return NULL; }
#endif

// Draws, and says how long the answer is; 0 if there is none. In a thread only for its larger stack: the caller waits.
uint64_t momark_diagram_draw(const uint8_t *text, size_t len) {
    free(answer);
    answer = NULL;
    answer_len = 0;
    Work work = {(const char *)text, len};
#ifdef _WIN32
    HANDLE thread = (HANDLE)_beginthreadex(NULL, (unsigned)STACK, run, &work, STACK_SIZE_PARAM_IS_A_RESERVATION, NULL);
    if (!thread) return 0;
    WaitForSingleObject(thread, INFINITE);
    CloseHandle(thread);
#else
    pthread_attr_t size;
    pthread_attr_init(&size);
    pthread_attr_setstacksize(&size, STACK);
    pthread_t thread;
    int wrong = pthread_create(&thread, &size, run, &work);
    pthread_attr_destroy(&size);
    if (wrong) return 0;
    pthread_join(thread, NULL);
#endif
    return answer_len;
}

// The answer of the last drawing, as much as there is room for.
void momark_diagram_take(uint8_t *out, size_t len) {
    if (answer && len) memcpy(out, answer, len < answer_len ? len : answer_len);
}
