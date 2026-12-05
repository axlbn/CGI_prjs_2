// Materiali del modello di Phong. Valori da 0 a 255, come i colori di dat.gui:
// lo shader li divide per 255.
//
// Ka di solito è uguale a Kd (la luce ambiente prende il colore dell'oggetto);
// Ks è il colore del riflesso e shininess quanto è piccolo e netto.

function material(Kd, Ks, shininess) {
    return { Ka: [...Kd], Kd: [...Kd], Ks: [...Ks], shininess };
}

export const MAT = {
    // Rover
    body:       material([204, 166, 128], [100, 100, 100], 30),   // vernice (modificabile dalla GUI)
    metal:      material([190, 180, 155], [255, 255, 255], 80),   // metallo lucido
    dark_metal: material([45, 45, 45],    [180, 180, 180], 60),   // giunti, testa della camera
    solar:      material([20, 30, 80],    [200, 200, 255], 120),  // pannello solare: molto lucido
    tyre:       material([35, 35, 35],    [10, 10, 10], 2),       // gomma: quasi niente riflesso
    hub:        material([128, 128, 128], [60, 60, 60], 10),      // mozzo della ruota
    lens:       material([90, 115, 140],  [255, 255, 255], 100),  // obiettivi della camera
    headlight:  material([230, 230, 210], [255, 255, 255], 50),
    bin:        material([217, 140, 38],  [60, 60, 60], 10),
    bin_floor:  material([140, 84, 20],   [30, 30, 30], 5),

    // Scena
    ground_dark:  material([140, 77, 38],  [20, 20, 20], 4),
    ground_light: material([190, 128, 77], [20, 20, 20], 4),
    rock:         material([128, 102, 77], [40, 40, 40], 8)
};
