#version 300 es

precision mediump float;

const int MAX_LIGHTS = 8;

struct LightInfo {
    vec3 ambient;
    vec3 diffuse;
    vec3 specular;
    vec4 position;      
    vec3 axis;          
    float aperture;     
    float cutoff;       
};

struct MaterialInfo {
    vec3 Ka;
    vec3 Kd;
    vec3 Ks;
    float shininess;
};

uniform int u_n_lights;
uniform LightInfo u_lights[MAX_LIGHTS];
uniform MaterialInfo u_material;
uniform bool u_use_lighting;    // false: colore piatto, senza illuminazione

in vec3 v_position;
in vec3 v_normal;

out vec4 frag_color;

void main() {
    if (!u_use_lighting) {
        frag_color = vec4(u_material.Kd / 255.0, 1.0);
        return;
    }

    vec3 N = normalize(v_normal);
    vec3 V = normalize(-v_position);        // l'occhio è nell'origine

    vec3 Ka = u_material.Ka / 255.0;
    vec3 Kd = u_material.Kd / 255.0;
    vec3 Ks = u_material.Ks / 255.0;

    vec3 color = vec3(0.0);

    for (int i = 0; i < MAX_LIGHTS; i++) {
        if (i >= u_n_lights) break;
        LightInfo light = u_lights[i];

        // Direzione dal punto verso la luce
        vec3 L = light.position.w == 0.0
            ? normalize(light.position.xyz)
            : normalize(light.position.xyz - v_position);
        float spot = 1.0;
        if (light.position.w == 1.0) {
            float cos_alpha = dot(-L, normalize(light.axis));
            if (cos_alpha < cos(radians(light.aperture))) continue;
            spot = pow(cos_alpha, light.cutoff);
        }

        vec3 R = reflect(-L, N);

        float diffuse = max(dot(N, L), 0.0);
        float specular = diffuse > 0.0
            ? pow(max(dot(R, V), 0.0), u_material.shininess)
            : 0.0;

        color += light.ambient / 255.0 * Ka
               + spot * (light.diffuse / 255.0 * Kd * diffuse
                       + light.specular / 255.0 * Ks * specular);
    }

    frag_color = vec4(color, 1.0);
}
