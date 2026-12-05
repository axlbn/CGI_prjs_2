#version 300 es

layout(location = 0) in vec4 a_position;
layout(location = 1) in vec3 a_normal;

uniform mat4 u_model_view;
uniform mat4 u_projection;
uniform mat4 u_normals;     // inverse(transpose(model_view))

// Posizione e normale in coordinate camera, interpolate per frammento
out vec3 v_position;
out vec3 v_normal;

void main() {
    vec4 p = u_model_view * a_position;
    v_position = p.xyz;
    v_normal = (u_normals * vec4(a_normal, 0.0)).xyz;
    gl_Position = u_projection * p;
}
