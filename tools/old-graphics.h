/* For Linux on old computers. Their graphics cards have no Vulkan, so Mesa draws with the processor; and on those
 * without F16C, up to about 2012, it cannot read numbers of 16 bits in shaders. Blood's shaders do, and the window
 * would be empty. When they are refused, they are tried again with that function written out.
 *
 * setup.sh adds this to the end of the renderer's header, which Blood's own code includes. */
#ifndef MOMARK_OLD_GRAPHICS_H
#define MOMARK_OLD_GRAPHICS_H
#include <stdlib.h>
#include <string.h>

static void momark_shader_refused(WGPUPopErrorScopeStatus status, WGPUErrorType type, WGPUStringView message, void *refused, void *unused) {
    (void)message; (void)unused;
    *(int *)refused = status == WGPUPopErrorScopeStatus_Success && type != WGPUErrorType_NoError;
}

static WGPUShaderModule momark_shader_try(WGPUDevice device, const WGPUShaderModuleDescriptor *d, int *refused) {
    /* wgpu-native answers before it returns; if it ever does not, the first module is kept. */
    static int answer;
    answer = 0;
    wgpuDevicePushErrorScope(device, WGPUErrorFilter_Validation);
    WGPUShaderModule made = wgpuDeviceCreateShaderModule(device, d);
    WGPUPopErrorScopeCallbackInfo info = WGPU_POP_ERROR_SCOPE_CALLBACK_INFO_INIT;
    info.mode = WGPUCallbackMode_AllowSpontaneous;
    info.callback = momark_shader_refused;
    info.userdata1 = &answer;
    wgpuDevicePopErrorScope(device, info);
    *refused = answer;
    return made;
}

static WGPUShaderModule momark_shader(WGPUDevice device, const WGPUShaderModuleDescriptor *d) {
    /* Of the same length, so that the text can be changed in place. */
    static const char theirs[] = "unpack2x16float(", ours[] = "momark_unpack16(";
    static const char added[] =
        "\nfn momark_half(h: u32) -> f32 {\n"
        "    let sign = (h & 0x8000u) << 16u;\n"
        "    let power = (h >> 10u) & 31u;\n"
        "    let rest = h & 1023u;\n"
        "    if power == 0u { let small = f32(rest) * 5.9604644775390625e-8; return select(small, -small, sign != 0u); }\n"
        "    return bitcast<f32>(sign | (select(power + 112u, 255u, power == 31u) << 23u) | (rest << 13u));\n"
        "}\n"
        "fn momark_unpack16(v: u32) -> vec2<f32> { return vec2<f32>(momark_half(v & 0xffffu), momark_half(v >> 16u)); }\n";
    _Static_assert(sizeof(theirs) == sizeof(ours), "of the same length");
    int refused = 0;
    WGPUShaderModule made = momark_shader_try(device, d, &refused);
    if (!refused || !d->nextInChain || d->nextInChain->sType != WGPUSType_ShaderSourceWGSL) return made;
    const WGPUShaderSourceWGSL *source = (const WGPUShaderSourceWGSL *)d->nextInChain;
    size_t length = source->code.length == WGPU_STRLEN ? strlen(source->code.data) : source->code.length;
    char *text = malloc(length + sizeof(added));
    if (!text) return made;
    memcpy(text, source->code.data, length);
    memcpy(text + length, added, sizeof(added));
    for (size_t i = 0; i + sizeof(theirs) - 1 <= length; i++)
        if (memcmp(text + i, theirs, sizeof(theirs) - 1) == 0) memcpy(text + i, ours, sizeof(ours) - 1);
    WGPUShaderSourceWGSL changed = *source;
    changed.code.data = text;
    changed.code.length = length + sizeof(added) - 1;
    WGPUShaderModuleDescriptor again = *d;
    again.nextInChain = &changed.chain;
    if (made) wgpuShaderModuleRelease(made);
    made = wgpuDeviceCreateShaderModule(device, &again);
    free(text);
    return made;
}
#define wgpuDeviceCreateShaderModule momark_shader

#endif
