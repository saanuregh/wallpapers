// Single-pass procedural dot-field cloud shader for frame-rust's native wgpu scene renderer.
// Matches shared/web/field.ts and wallpapers/dot-field/noise.ts with early exit on gap pixels.
uniform float g_Time;
uniform vec3 g_Screen;

uniform float u_Theme; // {"material":"theme","default":0}
uniform vec3 u_GroundColor; // {"material":"groundcolor","default":"0.0941 0.0941 0.1216"}
uniform vec3 u_DotColorA; // {"material":"dotcolora","default":"0.4078 0.5961 0.8314"}
uniform vec3 u_DotColorB; // {"material":"dotcolorb","default":"0.5804 0.4706 0.8157"}
uniform float u_DotGrid; // {"material":"dotgrid","default":10}
uniform float u_CloudSpeed; // {"material":"cloudspeed","default":100}
uniform float u_Thin; // {"material":"thin","default":0}
uniform float u_PixelShift; // {"material":"pixelshift","default":0}

// [COMBO] {"combo":"AUDIOREACTIVE","default":0}
#if AUDIOREACTIVE
uniform float g_AudioSpectrum16Left[16];
uniform float g_AudioSpectrum16Right[16];
#endif

varying vec2 v_TexCoord;

const float TIME_PERIOD = 256.0;
const float CLOUD_RATE = 0.08;
const float STRETCH = 2.2;
const float SHIFT_CELLS = 8.0;

vec3 gradient(vec3 corner) {
    corner.z = floor(mod(corner.z + 0.5, TIME_PERIOD));
    vec3 p = fract(corner * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.xxy + p.yxx) * p.zyx) * 2.0 - 1.0;
}

float noise(vec3 p) {
    vec3 i = floor(p);
    vec3 f = p - i;
    vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    vec2 o = vec2(0.0, 1.0);
    return mix(
        mix(
            mix(dot(gradient(i + o.xxx), f - o.xxx), dot(gradient(i + o.yxx), f - o.yxx), u.x),
            mix(dot(gradient(i + o.xyx), f - o.xyx), dot(gradient(i + o.yyx), f - o.yyx), u.x),
            u.y
        ),
        mix(
            mix(dot(gradient(i + o.xxy), f - o.xxy), dot(gradient(i + o.yxy), f - o.yxy), u.x),
            mix(dot(gradient(i + o.xyy), f - o.xyy), dot(gradient(i + o.yyy), f - o.yyy), u.x),
            u.y
        ),
        u.z
    );
}

float bayer2(vec2 a) {
    a = floor(a);
    return fract(a.x / 2.0 + a.y * a.y * 0.75);
}

float bayer4(vec2 a) {
    return bayer2(0.5 * a) * 0.25 + bayer2(a);
}

float bayer8(vec2 a) {
    return bayer4(0.5 * a) * 0.25 + bayer2(a);
}

float grain(vec2 cell) {
    vec3 p = fract(vec3(cell.xyx) * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z) - 0.5;
}

float sweep(float n, float span) {
    float place = mod(n, 2.0 * span);
    return place < span ? place : 2.0 * span - 1.0 - place;
}

void main() {
    vec3 ground = u_GroundColor;
    vec3 hueA = u_DotColorA;
    vec3 hueB = u_DotColorB;
    if (u_Theme < 0.5) {
        ground = vec3(0.09411765, 0.09411765, 0.12156863);
        hueA = vec3(0.40784314, 0.59607843, 0.83137255);
        hueB = vec3(0.58039216, 0.47058824, 0.81568627);
    } else if (u_Theme < 1.5) {
        ground = vec3(0.94117647, 0.93725490, 0.95686275);
        hueA = vec3(0.22745098, 0.41568627, 0.65882353);
        hueB = vec3(0.41568627, 0.30588235, 0.65882353);
    }

    float screenW = max(1.0, g_Screen.x);
    float screenH = max(1.0, g_Screen.y);
    float cell = max(3.0, floor(u_DotGrid * screenH / 2160.0 + 0.5));
    float dotSize = max(1.0, floor(cell * 0.6 + 0.5));
    float rows = ceil(screenH / cell);

    vec2 shift = vec2(0.0, 0.0);
    if (u_PixelShift > 0.5) {
        rows += SHIFT_CELLS;
        float shiftSpan = SHIFT_CELLS * cell;
        float minute = floor(max(0.0, g_Time) / 60.0);
        shift = vec2(sweep(minute, shiftSpan), sweep(floor(minute / shiftSpan), shiftSpan));
    }

    vec2 pixel = floor(v_TexCoord * vec2(screenW, screenH)) + shift;
    vec2 cellIdx = floor(pixel / cell);
    vec2 inside = pixel - cellIdx * cell;

    // Early exit on inter-dot gaps (~64% of screen pixels skip all Perlin octaves).
    if (inside.x >= dotSize || inside.y >= dotSize) {
        gl_FragColor = vec4(ground, 1.0);
        return;
    }

    float cloudTime = mod(max(0.0, g_Time) * CLOUD_RATE * (u_CloudSpeed / 100.0), TIME_PERIOD);
    vec2 screen = cellIdx / rows;
    vec2 p = vec2(screen.x / STRETCH, screen.y);

    float audioLift = 0.0;
    #if AUDIOREACTIVE
    float bass = (
        g_AudioSpectrum16Left[0] + g_AudioSpectrum16Left[1]
        + g_AudioSpectrum16Left[2] + g_AudioSpectrum16Left[3]
        + g_AudioSpectrum16Right[0] + g_AudioSpectrum16Right[1]
        + g_AudioSpectrum16Right[2] + g_AudioSpectrum16Right[3]
    ) * 0.125;
    audioLift = clamp(bass, 0.0, 1.0) * 0.16;
    #endif

    float broad = noise(vec3(p * 2.2, cloudTime))
        + 0.66 * noise(vec3(p * 4.4 + 7.0, cloudTime + 31.0))
        + 0.44 * noise(vec3(p * 8.8 + 13.0, cloudTime + 57.0));
    float detail = noise(vec3(p * 18.0 + 3.0, cloudTime + 90.0))
        + 0.66 * noise(vec3(p * 36.0 + 5.0, cloudTime + 120.0));
    float clouds = pow(clamp(0.5 + 0.36 * (4.6 * broad + 0.45 * 3.0 * detail), 0.0, 1.0), 1.5);
    float density = clamp(clouds * mix(1.0, 0.85, screen.y) * (1.0 + audioLift) - u_Thin + 0.2 * grain(cellIdx), 0.0, 1.0);
    float tint = clamp(0.5 + 2.4 * noise(vec3(p * 1.5 + 40.0, cloudTime + 200.0)), 0.0, 1.0);
    vec3 hue = mix(hueA, hueB, tint);

    float threshold = bayer8(cellIdx) + 1.0 / 128.0;
    float fadeStart = threshold - 0.012;
    if (u_Thin > 0.0) {
        fadeStart = max(fadeStart, 0.0);
    }
    float lit = smoothstep(fadeStart, threshold + 0.012, density);
    vec3 dotColour = mix(ground, hue, clamp(0.7 + 0.3 * density + 0.25 * audioLift, 0.0, 1.0));
    gl_FragColor = vec4(mix(ground, dotColour, lit), 1.0);
}
