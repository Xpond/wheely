// The desktop wallpaper in depth: the scene shifts with a viewpoint, near things more than
// far ones when a depth map is given, and the whole wallpaper as one layer when not. The shift
// eases out at the screen's edges, so it is never zoomed: at rest it is the wallpaper exactly as
// Omarchy draws it. Moving the cursor lights dust hanging in the scene around it, and a click
// kicks up a few specks: drawn in the same pass, on frames the movement draws anyway.
#version 440

layout(location = 0) in vec2 qt_TexCoord0;
layout(location = 0) out vec4 fragColor;

layout(std140, binding = 0) uniform buf {
    mat4 qt_Matrix;
    float qt_Opacity;
    vec2 resolution;   // item pixels
    vec2 cam;          // viewpoint, about -1..1
    float depthMix;    // 0 moves one flat layer, 1 follows the depth map
    vec2 light;        // the cursor, item pixels
    float glow;        // how lit the dust is: 1 while the cursor moves, 0 once it rests
    float time;        // seconds; advances only while something moves
    vec4 accent;       // the theme's accent: the glow of dust and specks over bright ground
    // The last two clicks, newest first: x, y, start time, seed (0 = unused).
    vec4 burst0;
    vec4 burst1;
};

layout(binding = 1) uniform sampler2D source;    // the wallpaper's layers, as the plugin draws them
layout(binding = 2) uniform sampler2D depthMap;  // white is near, cropped as the screen shows it

const float SHIFT = 0.04;   // near-to-far parallax at full viewpoint, as a share of the width
const float FOCUS = 0.25;   // the depth that holds still: the sky barely moves, the ground most
const float FLAT = 0.5;     // the depth a wallpaper without a map moves at
const float REACH = 240.0;  // the light's radius around the cursor, px
const float LIFE = 0.7;     // seconds the longest speck lasts

float luma(vec3 c) {
    return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

float depthAt(vec2 uv) {
    return mix(FLAT, texture(depthMap, uv).r, depthMix);
}

// Three numbers 0..1 from a point (Dave Hoskins' hash, without sine).
vec3 hash(vec2 p) {
    vec3 q = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973));
    q += dot(q, q.yxz + 33.33);
    return fract((q.xxy + q.yzz) * q.zyx);
}

// A sheet of dust at depth d: a mote in some cells of a grid, the sheet moving with the view as
// the scene at that depth does, each mote swaying and twinkling. size is a mote's radius; soft 1
// fades it from its centre, less makes a disc, as near dust out of focus. Its core at p, and the
// glow around it.
vec2 dust(vec2 p, vec2 view, float d, float cell, float size, float soft) {
    vec2 a = p - view * (d - FOCUS) + vec2(sin(time * 0.23 + d * 10.0) * 8.0, time * 6.0) * d;
    vec2 id = floor(a / cell);
    vec3 h = hash(id + d * 100.0);
    if (h.z > 0.45) return vec2(0.0);
    float phase = h.z * 14.0;
    vec2 sway = vec2(sin(time * (0.6 + h.x) + phase), cos(time * (0.5 + h.y) + phase)) * 0.06;
    float r = length(a - (id + 0.2 + 0.6 * h.xy + sway) * cell) / size;
    // Each turns in the light: it dims and brightens, and now and then glints.
    float turn = sin(time * (1.1 + 2.0 * h.x) + phase * 3.0);
    float shine = 0.45 + 0.3 * turn + 1.2 * pow(max(turn, 0.0), 24.0);
    return vec2(1.0 - smoothstep(1.0 - soft, 1.0, r), 0.5 * max(0.0, 1.0 - r / 2.0)) * shine;
}

// Dust at depth d is hidden where the scene stands clearly nearer.
float open(float d, float here) {
    return 1.0 - smoothstep(d + 0.05, d + 0.2, here) * depthMix;
}

// The specks of click b at o from where it landed: kicked out and up, slowed by the air and
// pulled down, each as small as a far mote of dust, with a faint tail. Their cores, and the glow
// around them.
vec2 specks(vec2 o, vec4 b) {
    float age = time - b.z;
    if (b.w <= 0.0 || age < 0.0 || age > LIFE || dot(o, o) > 8100.0) return vec2(0.0);
    const float DRAG = 4.0, FALL = 70.0;  // FALL is half of gravity, px/s²
    float t0 = max(age - 0.04, 0.0);
    vec2 sum = vec2(0.0);
    for (int i = 0; i < 14; ++i) {
        vec3 h = hash(vec2(float(i) * 7.3, b.w));
        float life = LIFE * (0.5 + 0.5 * h.z);
        if (age > life) continue;
        float angle = h.x * 6.2832;
        vec2 v = vec2(cos(angle), sin(angle)) * (30.0 + 80.0 * h.y) - vec2(0.0, 40.0);
        vec2 p1 = v * (1.0 - exp(-DRAG * age)) / DRAG + vec2(0.0, FALL * age * age);
        vec2 p0 = v * (1.0 - exp(-DRAG * t0)) / DRAG + vec2(0.0, FALL * t0 * t0);
        vec2 seg = p1 - p0;
        vec2 q = o - p0 - seg * clamp(dot(o - p0, seg) / max(dot(seg, seg), 1e-4), 0.0, 1.0);
        float r = length(o - p1);
        float fade = 1.0 - age / life;
        sum += vec2(max(1.0 - smoothstep(0.0, 1.2, r), 0.35 * exp(-dot(q, q) / 0.3)),
                    0.5 * max(0.0, 1.0 - r / 2.4)) * fade * fade;
    }
    return sum;
}

void main() {
    // Dust and specks are measured in pixels of a 1080-line screen, whatever this one's size.
    float unit = resolution.y / 1080.0;
    vec2 p = qt_TexCoord0 * resolution / unit;

    // Content at s shows at s + shift * (depth(s) - FOCUS): find the s that lands here. The shift
    // eases to nothing at the screen's edges along a sine, so what lands there is always inside
    // the picture and no zoom has to hide the edge.
    vec2 shift = cam * SHIFT * vec2(1.0, resolution.x / resolution.y)
               * sin(3.14159265 * qt_TexCoord0);
    vec2 s = qt_TexCoord0;
    for (int i = 0; i < 4; ++i)
        s = qt_TexCoord0 - shift * (depthAt(s) - FOCUS);
    vec4 scene = texture(source, s);

    vec2 a = vec2(0.0);
    vec2 toLight = (p - light / unit) / REACH;
    float lit = glow * exp(-1.6 * dot(toLight, toLight));
    if (lit > 0.003) {
        float here = depthAt(s);
        vec2 view = shift * resolution / unit;
        a = lit * (dust(p, view, 0.45, 30.0, 1.2, 1.0) * open(0.45, here)
                 + 1.3 * dust(p, view, 0.7, 50.0, 1.6, 1.0) * open(0.7, here)
                 + 0.5 * dust(p, view, 0.97, 120.0, 3.0, 0.6));
    }
    a += specks(p - burst0.xy / unit, burst0) + specks(p - burst1.xy / unit, burst1);

    // Over dark and middling ground, light pale with the scene's own hue. Over bright ground,
    // where that cannot show, white cores in a glow of the theme's accent, deepened.
    vec3 c = scene.rgb;
    vec3 hue = c / max(max(c.r, c.g), max(c.b, 0.02));
    vec3 tint = mix(hue, vec3(1.0), 0.65);
    float bright = smoothstep(0.66, 0.72, luma(c));
    vec3 deep = accent.rgb * min(1.0, 0.45 / max(luma(accent.rgb), 0.05));
    vec3 color = mix(c, mix(tint, deep, bright), min(a.y * mix(0.3, 0.8, bright), 1.0));
    color = mix(color, mix(tint, vec3(1.0), bright), min(a.x, 1.0));
    fragColor = vec4(color, scene.a) * qt_Opacity;
}
