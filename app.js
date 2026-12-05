import { loadShadersFromURLS, buildProgramFromSources, setupWebGL } from "./libs/utils.js";
import { flatten } from "./libs/MV.js";
import * as STACK from "./libs/stack.js";

import * as CUBE from "./libs/objects/cube.js";
import * as SPHERE from "./libs/objects/sphere.js";
import * as CYLINDER from "./libs/objects/cylinder.js";
import * as PYRAMID from "./libs/objects/pyramid.js";
import * as TORUS from "./libs/objects/torus.js";

import * as VIEWS from "./views.js";
import * as ROVER from "./rover.js";

import { node, leaf, count_primitives, draw,find} from "./scenegraph.js";

import { GUI } from "./libs/dat.gui.module.js";
/** @type {HTMLCanvasElement} */
let canvas;
/** @type {WebGL2RenderingContext} */
let gl;

let program;

const PRIMITIVES = { cube: CUBE, sphere: SPHERE, cylinder: CYLINDER, pyramid: PYRAMID, torus: TORUS };

let scene;

let renderMode=1;
const modes = ["wireframe","solid","both"]


//Ground constants---------------//
const WORLD_LENGTH = 40;
const TILE_SIDE = 2;
const TILE_THICKNESS = 0.05;
//------------------------------//


// ---------------------------------------------------------------------------
// Scena: terreno a scacchi e rover costruito con primitive semplici.
// ---------------------------------------------------------------------------

function setup_gui() {
    const gui = new GUI();

    const counter = gui.add(ROVER.params, "samples")
        .name("Samples")
        .listen();

    counter.domElement.querySelector("input").disabled = true;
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
            leaf(`rock_${i}`, "sphere", [0.5, 0.4, 0.3, 1], {
                t: [positions[i][0], sy / 2, positions[i][1]],
                s: [sx, sy, sz]
            })
        );
    }

    return rocks;
}

function createGround() {

    const tiles = [];

    for (let i = 0; i < WORLD_LENGTH / TILE_SIDE; i++) {
        for (let j = 0; j < WORLD_LENGTH / TILE_SIDE; j++) {

            const color = (i + j) % 2 === 0
                ? [0.55, 0.30, 0.15, 1]
                : [0.75, 0.50, 0.30, 1];

            tiles.push(
                leaf(`tile_${i}_${j}`, "cube", color, {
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



function build_scene() {
    return node("root", {}, [
        createGround(),
        ROVER.createRover(),
        ...createRocks()
    ]);
}


// ---------------------------------------------------------------------------
// Input. Keys that act while held (driving, steering, the joints) are kept in
// a set, and update() moves things by an amount proportional to the time
// that has passed, so that the speed does not depend on the frame rate or on
// the keyboard's repeat rate. Keys that act once go in on_key().
// ---------------------------------------------------------------------------

const held = new Set();

function on_key(key) {

    VIEWS.onViewKey(key);
    ROVER.onRoverKey(scene,key);
    switch (key) {
        case ' ':
            renderMode = (renderMode + 1) % modes.length;
            break;
    }

}





// ---------------------------------------------------------------------------

function resize() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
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

function setup(shaders) {
    canvas = document.getElementById("gl-canvas");
    gl = setupWebGL(canvas);

    program = buildProgramFromSources(gl, shaders["flat.vert"], shaders["flat.frag"]);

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

function draw_primitive(primitive, mv) {
    gl.uniformMatrix4fv(gl.getUniformLocation(program, "u_model_view"), false, flatten(mv));
    gl.uniform4fv(gl.getUniformLocation(program, "u_color"), primitive.colour);
    if(modes[renderMode]==="wireframe")
        PRIMITIVES[primitive.geometry].draw(gl, program, gl.LINES);
    else if(modes[renderMode]==="solid")
        PRIMITIVES[primitive.geometry].draw(gl, program, gl.TRIANGLES);
    else if(modes[renderMode]==="both"){
        // Prima le facce, spinte leggermente indietro nel depth buffer,
        // così le linee disegnate dopo sulla stessa superficie restano visibili.
        gl.enable(gl.POLYGON_OFFSET_FILL);
        gl.polygonOffset(1, 1);
        PRIMITIVES[primitive.geometry].draw(gl, program, gl.TRIANGLES);
        gl.disable(gl.POLYGON_OFFSET_FILL);

        // Poi il wireframe sopra, in un colore scuro che si distingue dalle facce.
        gl.uniform4fv(gl.getUniformLocation(program, "u_color"), [0.05, 0.05, 0.05, 1]);
        PRIMITIVES[primitive.geometry].draw(gl, program, gl.LINES);
    }
}

let last_time;

//-----------------------
function animate(time) {
    window.requestAnimationFrame(animate);

    const dt = last_time === undefined
        ? 0
        : (time - last_time) / 1000;

    last_time = time;

    ROVER.updateRover(scene,held,dt);

    const position = find(scene, "rover")
        .transform.translation;

    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.useProgram(program);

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

        gl.uniformMatrix4fv(
            gl.getUniformLocation(program, "u_projection"),
            false,
            flatten(P)
        );

        STACK.loadMatrix(V);
        draw(scene, draw_primitive);
    }

    gl.useProgram(null);
}

loadShadersFromURLS(["flat.vert", "flat.frag"]).then(shaders => setup(shaders));
