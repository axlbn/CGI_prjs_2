import { loadShadersFromURLS, buildProgramFromSources, setupWebGL } from "./libs/utils.js";
import { flatten, mult, vec4, normalMatrix } from "./libs/MV.js";
import * as STACK from "./libs/stack.js";

import * as CUBE from "./libs/objects/cube.js";
import * as SPHERE from "./libs/objects/sphere.js";
import * as CYLINDER from "./libs/objects/cylinder.js";
import * as PYRAMID from "./libs/objects/pyramid.js";
import * as TORUS from "./libs/objects/torus.js";

import * as VIEWS from "./views.js";
import * as ROVER from "./rover.js";
import { MAT } from "./materials.js";

import { node, leaf, count_primitives, draw, find, world } from "./scenegraph.js";

import { GUI } from "./libs/dat.gui.module.js";

// ---------------------------------------------------------------------------
// Stato globale
// ---------------------------------------------------------------------------

/** @type {HTMLCanvasElement} */
let canvas;
/** @type {WebGL2RenderingContext} */
let gl;

let program;

const PRIMITIVES = { cube: CUBE, sphere: SPHERE, cylinder: CYLINDER, pyramid: PYRAMID, torus: TORUS };

let scene;

let renderMode = 1;
const modes = ["wireframe", "solid", "both"];

// ---------------------------------------------------------------------------
// Scena: terreno a scacchi, rocce e rover
// ---------------------------------------------------------------------------

//Ground constants---------------//
const WORLD_LENGTH = 40;
const TILE_SIDE = 2;
const TILE_THICKNESS = 0.05;

function createGround() {

    const tiles = [];

    for (let i = 0; i < WORLD_LENGTH / TILE_SIDE; i++) {
        for (let j = 0; j < WORLD_LENGTH / TILE_SIDE; j++) {

            const material = (i + j) % 2 === 0
                ? MAT.ground_dark
                : MAT.ground_light;

            tiles.push(
                leaf(`tile_${i}_${j}`, "cube", material, {
                    t: [
                        i * TILE_SIDE - WORLD_LENGTH / 2 + TILE_SIDE / 2,
                        -TILE_THICKNESS / 2,
                        j * TILE_SIDE - WORLD_LENGTH / 2 + TILE_SIDE / 2
                    ],
                    s: [TILE_SIDE, TILE_THICKNESS, TILE_SIDE]
                })
            );
        }
    }

    return node("ground", {}, tiles);
}

function createRocks() {
    const rocks = [];

    const positions = [
        [3, 0],
        [4, 2],
        [-3, 2],
        [2, -4],
        [-5, -3],
        [6, 4],
        [-4, 5],
        [7, -2]
    ];

    for (let i = 0; i < positions.length; i++) {

        const sx = 0.3;
        const sy = 0.2 + i * 0.02;
        const sz = 0.25;

        rocks.push(
            leaf(`rock_${i}`, "sphere", MAT.rock, {
                t: [positions[i][0], sy / 2, positions[i][1]],
                s: [sx, sy, sz]
            })
        );
    }

    return rocks;
}

function build_scene() {
    return node("root", {}, [
        createGround(),
        ROVER.createRover(),
        ...createRocks()
    ]);
}

// ---------------------------------------------------------------------------
// Illuminazione
// ---------------------------------------------------------------------------

// Deve coincidere con MAX_LIGHTS in shaders/phong.frag.
const MAX_LIGHTS = 8;

// Intensità da 0 a 255, come le dà dat.gui: lo shader le divide per 255.
const sun = {
    name: "sun",
    on: true,
    elevation: 45,   // gradi sopra l'orizzonte
    azimuth: 45,     // gradi attorno a Y, da +X verso +Z
    ambient: [50, 50, 50],
    diffuse: [255, 245, 230],
    specular: [255, 255, 255]
};

// Faretti attaccati ai nodi del rover: posizione (w = 1) e asse (w = 0) sono
// nelle coordinate del nodo e non cambiano mai. Il rover guarda lungo +X;
// la pinza punta lungo -Y del polso.
function spotlight(name, node, position, axis, aperture, cutoff) {
    return {
        name, on: false, node, position, axis, aperture, cutoff,
        ambient: [0, 0, 0],
        diffuse: [255, 250, 220],
        specular: [255, 255, 255]
    };
}

// Cielo notturno: solo una luce ambiente debole (diffusa e speculare a zero).
const night_sky = {
    name: "night_sky",
    on: false,
    ambient: [70, 70, 95],
    diffuse: [0, 0, 0],
    specular: [0, 0, 0]
};

const lights = [
    sun,
    night_sky,
    spotlight("headlight_left",  "rover", [1.36, 0.95, -0.55, 1], [1, -0.3, 0, 0], 25, 10),
    spotlight("headlight_right", "rover", [1.36, 0.95,  0.55, 1], [1, -0.3, 0, 0], 25, 10),
    spotlight("work_light",      "wrist", [0, -0.05, 0, 1],       [0, -1, 0, 0],   20, 20)
];

// Giorno: sole acceso, lampade spente. Notte: il contrario, più il cielo notturno.
function set_day_night(mode) {
    const day = mode === "day";
    for (const light of lights)
        light.on = light === sun ? day : !day;
}

// Direzione verso il sole, in coordinate mondo (w = 0: è una direzione).
function sun_direction() {
    const el = sun.elevation * Math.PI / 180;
    const az = sun.azimuth * Math.PI / 180;
    return vec4(
        Math.cos(el) * Math.cos(az),
        Math.sin(el),
        Math.cos(el) * Math.sin(az),
        0
    );
}

// Le luci passano in coordinate camera: va fatto una volta per ogni vista.
function upload_lights(V) {
    const active = lights.filter(l => l.on).slice(0, MAX_LIGHTS);
    gl.uniform1i(loc("u_n_lights"), active.length);

    active.forEach((light, i) => {
        let position, axis = [0, 0, 0];

        if (!light.node) {
            // Luce direzionale: il sole, o il cielo notturno (che ha solo ambiente)
            const direction = light === sun ? sun_direction() : vec4(0, 1, 0, 0);
            position = mult(V, direction);
        } else {
            // Dal nodo alla camera: V · world(nodo)
            const M = mult(V, world(find(scene, light.node)));
            position = mult(M, vec4(...light.position));
            axis = mult(M, vec4(...light.axis)).slice(0, 3);
        }

        gl.uniform3fv(loc(`u_lights[${i}].ambient`), light.ambient);
        gl.uniform3fv(loc(`u_lights[${i}].diffuse`), light.diffuse);
        gl.uniform3fv(loc(`u_lights[${i}].specular`), light.specular);
        gl.uniform4fv(loc(`u_lights[${i}].position`), position);
        gl.uniform3fv(loc(`u_lights[${i}].axis`), axis);
        gl.uniform1f(loc(`u_lights[${i}].aperture`), light.aperture ?? 0);
        gl.uniform1f(loc(`u_lights[${i}].cutoff`), light.cutoff ?? 0);
    });
}

// ---------------------------------------------------------------------------
// Interfaccia (dat.gui)
// ---------------------------------------------------------------------------

// Impostazioni della scena, modificate dalla GUI.
const options = {
    mode: "day",       // "day" o "night"
    lighting: true,    // false: colori piatti (Kd)
    culling: false,    // back-face culling
    depth_test: true   // z-buffer
};

function setup_gui() {
    const gui = new GUI();

    // Dopo ogni modifica il controllo perde il fuoco: così i tasti del rover
    // non finiscono nel menu ('d' sceglierebbe "day") o nelle caselle (Spazio).
    gui.domElement.addEventListener("change", event => event.target.blur());

    const counter = gui.add(ROVER.params, "samples")
        .name("Samples")
        .listen();

    counter.domElement.querySelector("input").disabled = true;

    // Scena
    const scene_folder = gui.addFolder("Scene");
    scene_folder.add(options, "mode", ["day", "night"]).name("Day / night")
        .onChange(set_day_night);
    scene_folder.add(options, "lighting").name("Lighting");
    scene_folder.add(options, "culling").name("Back-face culling");
    scene_folder.add(options, "depth_test").name("Z-buffer");
    scene_folder.open();

    // Una cartella per ogni luce. .listen() perché giorno/notte cambia "on".
    for (const light of lights) {
        const f = gui.addFolder(light.name);
        f.add(light, "on").listen();
        if (light === sun) {
            f.add(sun, "elevation", 0, 90).name("elevation (°)");
            f.add(sun, "azimuth", 0, 360).name("azimuth (°)");
        }
        f.addColor(light, "ambient");
        f.addColor(light, "diffuse");
        f.addColor(light, "specular");
        if (light.node) {
            f.add(light, "aperture", 1, 90).name("aperture (°)");
            f.add(light, "cutoff", 0, 100);
        }
    }

    // Materiale del corpo: si modificano i campi dell'oggetto condiviso.
    const body = gui.addFolder("Body material");
    body.addColor(MAT.body, "Ka");
    body.addColor(MAT.body, "Kd");
    body.addColor(MAT.body, "Ks");
    body.add(MAT.body, "shininess", 1, 200);
}

// ---------------------------------------------------------------------------
// Input: i tasti tenuti premuti stanno in held, quelli singoli in on_key
// ---------------------------------------------------------------------------

const held = new Set();

function on_key(key) {
    VIEWS.onViewKey(key);
    ROVER.onRoverKey(scene, key);
    switch (key) {
        case ' ':
            renderMode = (renderMode + 1) % modes.length;
            break;
    }
}

function setup_input() {
    const key_of = event => event.key.length == 1
        ? event.key.toLowerCase()
        : event.key;

    window.addEventListener("keydown", (event) => {
        if (!event.repeat) on_key(key_of(event));
        held.add(key_of(event));
    });

    window.addEventListener("keyup", (event) => held.delete(key_of(event)));
    window.addEventListener("blur", () => held.clear());

    canvas.addEventListener("wheel", (event) => {
        VIEWS.onWheel(event.deltaY);
        event.preventDefault();
    });
}

// ---------------------------------------------------------------------------
// Disegno
// ---------------------------------------------------------------------------

// Le location degli uniform si cercano una volta sola e poi si riusano.
const locations = {};
function loc(name) {
    if (!(name in locations))
        locations[name] = gl.getUniformLocation(program, name);
    return locations[name];
}

function set_material(Ka, Kd, Ks, shininess) {
    gl.uniform3fv(loc("u_material.Ka"), Ka);
    gl.uniform3fv(loc("u_material.Kd"), Kd);
    gl.uniform3fv(loc("u_material.Ks"), Ks);
    gl.uniform1f(loc("u_material.shininess"), shininess);
}

function draw_primitive(primitive, mv) {
    gl.uniformMatrix4fv(loc("u_model_view"), false, flatten(mv));
    gl.uniformMatrix4fv(loc("u_normals"), false, flatten(normalMatrix(mv)));

    const m = primitive.material;
    set_material(m.Ka, m.Kd, m.Ks, m.shininess);

    if(modes[renderMode]==="wireframe")
        PRIMITIVES[primitive.geometry].draw(gl, program, gl.LINES);
    else if(modes[renderMode]==="solid")
        PRIMITIVES[primitive.geometry].draw(gl, program, gl.TRIANGLES);
    else if(modes[renderMode]==="both"){
        gl.enable(gl.POLYGON_OFFSET_FILL);
        gl.polygonOffset(1, 1);
        PRIMITIVES[primitive.geometry].draw(gl, program, gl.TRIANGLES);
        gl.disable(gl.POLYGON_OFFSET_FILL);

        set_material([0, 0, 0], [0, 0, 0], [0, 0, 0], 1);
        PRIMITIVES[primitive.geometry].draw(gl, program, gl.LINES);
    }
}

let last_time;

function animate(time) {
    window.requestAnimationFrame(animate);

    const dt = last_time === undefined
        ? 0
        : (time - last_time) / 1000;

    last_time = time;

    ROVER.updateRover(scene,held,dt);

    const position = find(scene, "rover")
        .transform.translation;

    // Opzioni della GUI
    if (options.culling) gl.enable(gl.CULL_FACE); else gl.disable(gl.CULL_FACE);
    if (options.depth_test) gl.enable(gl.DEPTH_TEST); else gl.disable(gl.DEPTH_TEST);

    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.useProgram(program);
    gl.uniform1i(loc("u_use_lighting"), options.lighting);

    const viewports = VIEWS.getViewports(
        canvas.width,
        canvas.height
    );
    VIEWS.updateLabels(canvas, viewports);
    for (const { id, vp } of viewports) {

        gl.viewport(...vp);

        const aspect = vp[2] / vp[3];

        const V = VIEWS.getViewMatrix(id, position);
        const P = VIEWS.getProjectionMatrix(aspect);

        gl.uniformMatrix4fv(loc("u_projection"), false, flatten(P));
        upload_lights(V);

        STACK.loadMatrix(V);
        draw(scene, draw_primitive);
    }

    gl.useProgram(null);
}

// ---------------------------------------------------------------------------
// Avvio
// ---------------------------------------------------------------------------

function resize() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
}

function setup(shaders) {
    canvas = document.getElementById("gl-canvas");
    gl = setupWebGL(canvas);

    program = buildProgramFromSources(gl, shaders["phong.vert"], shaders["phong.frag"]);

    CUBE.init(gl);
    SPHERE.init(gl);
    CYLINDER.init(gl);
    PYRAMID.init(gl);
    TORUS.init(gl);

    scene = build_scene();
    console.log("Primitives in the scene: " + count_primitives(scene));
    setup_gui();
    VIEWS.setupLabels();
    resize();
    window.addEventListener("resize", resize);
    setup_input();

    gl.clearColor(0.1, 0.1, 0.12, 1.0);
    gl.enable(gl.DEPTH_TEST);

    window.requestAnimationFrame(animate);
}

loadShadersFromURLS(["phong.vert", "phong.frag"]).then(shaders => setup(shaders));
