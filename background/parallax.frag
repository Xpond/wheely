// The desktop wallpaper in depth: the scene shifts with a viewpoint, near things more than
// far ones when a depth map is given, and the whole wallpaper as one layer when not.
#version 440

layout(location = 0) in vec2 qt_TexCoord0;
layout(location = 0) out vec4 fragColor;

layout(std140, binding = 0) uniform buf {
    mat4 qt_Matrix;
    float qt_Opacity;
    vec2 resolution;   // item pixels
    vec2 cam;          // viewpoint, about -1..1
    float depthMix;    // 0 moves one flat layer, 1 follows the depth map
};

layout(binding = 1) uniform sampler2D source;    // the wallpaper's layers, as the plugin draws them
layout(binding = 2) uniform sampler2D depthMap;  // white is near, cropped as the screen shows it

const float ZOOM = 1.08;    // room to move without showing an edge
const float SHIFT = 0.04;   // near-to-far parallax at full viewpoint, as a share of the width
const float FOCUS = 0.25;   // the depth that holds still: the sky barely moves, the ground most
const float FLAT = 0.5;     // the depth a wallpaper without a map moves at

vec2 zoomed(vec2 uv) {
    return 0.5 + (uv - 0.5) / ZOOM;
}

float depthAt(vec2 uv) {
    return mix(FLAT, texture(depthMap, zoomed(uv)).r, depthMix);
}

void main() {
    // Content at s shows at s + shift * (depth(s) - FOCUS): find the s that lands here.
    vec2 shift = cam * SHIFT * vec2(1.0, resolution.x / resolution.y);
    vec2 s = qt_TexCoord0;
    for (int i = 0; i < 4; ++i)
        s = qt_TexCoord0 - shift * (depthAt(s) - FOCUS);
    fragColor = texture(source, zoomed(s)) * qt_Opacity;
}
