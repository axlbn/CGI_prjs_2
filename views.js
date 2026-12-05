import {
    lookAt,
    ortho,
    perspective,
    vec3,
    mult,
    rotateX,
    rotateY
} from "./libs/MV.js";

let zoom = 3;
let currentView = 4;
let fourViews = true;
let isPerspective = false;

let theta = 45;
let gamma = Math.atan(1 / Math.sqrt(2)) * 180 / Math.PI;

const FOV = 45;

let presetIndex = 0;

const labels = {}; //etichette views
const presets = [
    { theta: 45, gamma: Math.atan(1 / Math.sqrt(2)) * 180 / Math.PI },
    { theta: 45, gamma: 20 },
    { theta: 30, gamma: 20 }
];

const cameras = {
    1: {
        name: "Front",
        direction: [1, 0, 0],
        up: [0, 1, 0]
    },
    2: {
        name: "Left",
        // Proiezione europea: la frontale guarda da +X, la sua sinistra è +Z.
        // La vista sinistra guarda da lì ed è disegnata a destra della frontale.
        direction: [0, 0, 1],
        up: [0, 1, 0]
    },
    3: {
        name: "Top",
        direction: [0, 1, 0],
        up: [-1, 0, 0]
    },
    4: {
        name: "Fourth",
        direction: [1, 1, 1],
        up: [0, 1, 0]
    }
};

export function getViewports(W,H){
    const w = Math.floor(W/2);
    const h = Math.floor(H/2);
    if(!fourViews){
        return [
            {id:currentView,vp:[0,0,W,H]}
        ]
    }
    return [
        { id: 1, vp: [0, h, w, H - h] },
        { id: 2, vp: [w, h, W - w, H - h] },
        { id: 3, vp: [0, 0, w, h] },
        { id: 4, vp: [w, 0, W - w, h] }
    ];
}
function getDirection(id){
    if(id!==4)
        return cameras[id].direction;
    const t = theta*Math.PI/180;
    const g = gamma*Math.PI/180;
    return [
        Math.cos(g)*Math.sin(t),
        Math.sin(g),
        Math.cos(g)*Math.cos(t)
    ]
}
export function getViewMatrix(id,position){
    const direction = getDirection(id);
    let d;

    if (isPerspective) {
        d = zoom / Math.tan(FOV * Math.PI / 360);
    } else {
        d = 50;
    }
    const target = vec3(
        position[0],
        position[1],
        position[2]
    )
    const eye = vec3(
        target[0] + d * direction[0],
        target[1] + d * direction[1],
        target[2] + d * direction[2]
    );

    return lookAt(
        eye,
        target,
        vec3(...cameras[id].up)
    );
}
export function getProjectionMatrix(aspect){
    if(isPerspective){
        return perspective(FOV,
            aspect,
            0.1,
            250
        );
    }
    return ortho(
        -aspect*zoom,
        aspect*zoom,
        -zoom,
        zoom,
        0.1,
        250
    )
}
export function onViewKey(key){
    switch (key) {
        case '0':
            fourViews=!fourViews;
            break;
        case '1':
            currentView = Number(key);
            fourViews = false;
            break;
        case '2':
            currentView = Number(key);
            fourViews = false;
            break;  
        case '3':
            currentView = Number(key);
            fourViews = false;
            break;  
        case '4':
            currentView = Number(key);
            fourViews = false;
            break;  
        case '7':
            presetIndex = (presetIndex+1)%presets.length;
            theta = presets[presetIndex].theta;
            gamma = presets[presetIndex].gamma;
            break;
        case 'ArrowLeft':
            theta -= 5;
            break;

        case 'ArrowRight':
            theta += 5;
            break;
        case 'ArrowUp':
            gamma = Math.min(89, gamma + 5);
            break;

        case 'ArrowDown':
            gamma = Math.max(-89, gamma - 5);
            break;

        case 'r':
            zoom = 3;
            theta = 45;
            gamma = 35.26438968;
            presetIndex = 0;
            isPerspective = false;
            break;
        case '9':
            isPerspective=!isPerspective;
            break
    }
}
 // dy > 0 when the wheel is scrolled down (towards the user)
export function onWheel(dy) {
    zoom = Math.max(1, Math.min(60, zoom * (1 + dy / 1000)));
}

function getAxonometricType(){
        /*
    * Matrice di rotazione R (parte 3x3):
    *
    *          Asse X   Asse Y   Asse Z
    *         _________________________
    *   x'   | R[0][0]  R[0][1]  R[0][2] |
    *   y'   | R[1][0]  R[1][1]  R[1][2] |
    *   z'   | R[2][0]  R[2][1]  R[2][2] |
    *
    * Ogni colonna rappresenta un versore originale dopo la rotazione.
    * Ogni riga rappresenta una componente del versore ruotato.
    *
    * La proiezione ortografica lungo Z elimina la terza componente.
    * Utilizziamo quindi le prime due righe di ogni colonna
    * per calcolare, tramite Pitagora, la lunghezza dell'asse
    * proiettato sul piano XY.
    */

    const R = mult(rotateX(gamma), rotateY(-theta));

    const sx = Math.hypot(R[0][0], R[1][0]);
    const sy = Math.hypot(R[0][1], R[1][1]);
    const sz = Math.hypot(R[0][2], R[1][2]);
    const eps = 0.001;//tolleraza per evitare problemi con i floating point
    const xy = Math.abs(sx-sy)<eps;
    const xz = Math.abs(sx-sz)<eps;
    const yz = Math.abs(sy-sz)<eps;
    if(xy && xz && yz)
        return "Isometric";
    if(xy || xz || yz)
        return "Dimetric"
    return "Trimetric"
}

export function setupLabels() {
    for (let id = 1; id <= 4; id++) {
        const label = document.createElement("div");

        label.style.position = "fixed";
        label.style.color = "white";
        label.style.fontSize = "14px";
        label.style.pointerEvents = "none";

        document.body.appendChild(label);

        labels[id] = label;
    }
}

function getViewLabel(id) {
    let projection = isPerspective
        ? "Perspective"
        : "Parallel";

    let label = cameras[id].name + " - " + projection;

    if (id === 4) {
        if (!isPerspective) {
            label += " - " + getAxonometricType();
        }

        label += ` | θ: ${theta.toFixed(2)}°`;
        label += ` | γ: ${gamma.toFixed(2)}°`;
    }
    return label;
}

export function updateLabels(canvas, viewports) {

    for (let id = 1; id <= 4; id++) {
        labels[id].style.display = "none";
    }

    const rect = canvas.getBoundingClientRect();
    const scaleX = rect.width / canvas.width;
    const scaleY = rect.height / canvas.height;

    for (const { id, vp } of viewports) {

        const [x, y, w, h] = vp;
        const label = labels[id];

        label.style.display = "block";

        label.style.left = (rect.left + x * scaleX + 10) + "px";

        label.style.top =
            (rect.top + (canvas.height - y - h) * scaleY + 10) + "px";

        label.textContent = getViewLabel(id);
    }
}


