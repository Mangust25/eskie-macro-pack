import { closest } from '../../../lib/filemanager.js';

const DEFAULT_CONFIG = {
    id: 'portalCut',
    color: 'purple',
    direction: 0,
    blood: {
        enabled: true,
        file: "jb2a.water_splash.cone.01.red"
    },
    spark: {
        enabled: true,
        file: "jb2a.explosion.01.${color}"
    },
    defeated: false,
    deleteToken: false,
    sound: {
        enabled: true,
        volume: 0.4
    }
};

function create(token, config = {}) {
    const mConfig = foundry.utils.mergeObject(DEFAULT_CONFIG, config, { inplace: false });
    const { id, color, direction, blood, spark, defeated, deleteToken, sound } = mConfig;

    const gs = canvas.grid.size;
    const w = token.document.width;
    const h = token.document.height;
    const cx = token.center.x;
    const cy = token.center.y;

    // Parse direction from degrees or cardinal strings
    let theta = 0;
    if (typeof direction === 'string') {
        const dirMap = {
            'east': 0,
            'south': 90,
            'west': 180,
            'north': 270
        };
        theta = dirMap[direction.toLowerCase()] ?? 0;
    } else if (typeof direction === 'number') {
        theta = direction;
    }

    const rad = theta * Math.PI / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);

    // Calculate distance to the edge of the token's bounding box along the angle theta
    const dx = Math.abs(cos) < 1e-6 ? Infinity : (w / 2) / Math.abs(cos);
    const dy = Math.abs(sin) < 1e-6 ? Infinity : (h / 2) / Math.abs(sin);
    const dist = Math.min(dx, dy); // distance in grid units

    // Portal location relative to token center
    const offsetX = dist * cos;
    const offsetY = dist * sin;

    // Portal world coordinates
    const portalX = cx + offsetX * gs;
    const portalY = cy + offsetY * gs;

    // Portal rotation (vertical vortex aligned to the cut angle)
    const portalRotation = theta;

    // Mask points to cover the half-plane that has NOT entered the portal (projection <= dist)
    const L = 10;
    const maskPoints = [
        { x: -L * cos + L * sin, y: -L * sin - L * cos },
        { x: offsetX + L * sin, y: offsetY - L * cos },
        { x: offsetX - L * sin, y: offsetY + L * cos },
        { x: -L * cos - L * sin, y: -L * sin + L * cos }
    ];

    const label = `${id}-${token.id}`;
    const sequence = new Sequence();

    // 1. Play Portal Opening Sound
    if (sound.enabled) {
        sequence.sound()
            .file(closest('psfx.2nd-level-spells.moonbeam.intro'))
            .volume(sound.volume);
    }

    // 2. Spawn the Portal at the grid edge
    sequence.effect()
        .file(closest(`jb2a.portals.vertical.vortex.${color}`))
        .atLocation({ x: portalX, y: portalY })
        .rotate(portalRotation)
        .scaleToObject(1.5)
        .duration(2500)
        .scaleIn({ x: 0, y: 1.0 }, 500)
        .scaleOut({ x: 0, y: 0.0 }, 500, { ease: "easeInBack" })
        .fadeOut(250)
        .zIndex(1.5)
        .name(`${label}-portal`);

    // Wait 500ms for portal to fully expand
    sequence.wait(500);

    // 3. Hide original token and begin copy sprite movement with stationary mask
    sequence.animation()
        .on(token)
        .opacity(0);

    const animDestX = offsetX * gs;
    const animDestY = offsetY * gs;

    sequence.effect()
        .copySprite(token)
        .atLocation(token)
        .scaleToObject(1, { considerTokenScale: true })
        .shape("polygon", {
            points: maskPoints,
            gridUnits: true,
            isMask: true
        })
        .animateProperty("spriteContainer", "position.x", {
            from: 0,
            to: animDestX,
            duration: 1500,
            ease: "easeInOutCubic"
        })
        .animateProperty("spriteContainer", "position.y", {
            from: 0,
            to: animDestY,
            duration: 1500,
            ease: "easeInOutCubic"
        })
        .duration(1500)
        .name(`${label}-moving`);

    // Wait 1500ms for token to slide 1/2 through the portal
    sequence.wait(1500);

    // 4. Portal Cut Event
    // Spawn a blood splash shooting out along the portal boundary
    if (blood.enabled && blood.file) {
        sequence.effect()
            .file(closest(blood.file))
            .atLocation({ x: portalX, y: portalY })
            .scaleToObject(1.2)
            .rotate(theta + 90)
            .zIndex(2);
    }

    // Spawn a magic spark impact in portal color
    if (spark.enabled && spark.file) {
        const resolvedSparkFile = spark.file.replace("${color}", color);
        sequence.effect()
            .file(closest(resolvedSparkFile))
            .atLocation({ x: portalX, y: portalY })
            .scaleToObject(0.8)
            .zIndex(2.1);
    }

    // 5. Animate the remaining (uncut) half-token falling and fading out
    const fallRotation = -30 * cos; // Tilts backwards depending on movement direction
    const fallToX = animDestX - 0.15 * gs * cos;
    const fallToY = animDestY - 0.15 * gs * sin + 0.15 * gs; // Slumps back and down slightly

    sequence.effect()
        .copySprite(token)
        .atLocation(token)
        .scaleToObject(1, { considerTokenScale: true })
        .shape("polygon", {
            points: maskPoints,
            gridUnits: true,
            isMask: true
        })
        .spriteOffset({ x: animDestX, y: animDestY }, { gridUnits: false })
        .animateProperty("spriteContainer", "position.x", { 
            from: animDestX,
            to: fallToX,
            duration: 800,
            ease: "easeOutBounce"
        })
        .animateProperty("spriteContainer", "position.y", { 
            from: animDestY,
            to: fallToY,
            duration: 800,
            ease: "easeOutBounce"
        })
        .animateProperty("spriteContainer", "rotation", { 
            from: 0, 
            to: fallRotation, 
            duration: 800, 
            ease: "easeOutCubic" 
        })
        .duration(1200)
        .fadeOut(400)
        .zIndex(1)
        .name(`${label}-falling`);

    // 6. Mark defeated and/or delete token document at the end of the sequence
    sequence.thenDo(async () => {
        if (defeated) {
            const defeatedStatus = CONFIG.statusEffects.find(e => e.id === "defeated");
            if (defeatedStatus) {
                const hasDefeated = token.actor?.effects.some(e => 
                    e.statuses?.has("defeated") || e.flags?.core?.statusId === "defeated"
                );
                if (!hasDefeated) {
                    await token.toggleEffect(defeatedStatus, { overlay: true, active: true });
                }
            }
        }
        if (deleteToken) {
            await token.document.delete();
        }
    });

    return sequence;
}

async function play(token, config = {}) {
    const seq = create(token, config);
    if (seq) { return seq.play(); }
}

async function clean(token, config = {}) {
    const mConfig = foundry.utils.mergeObject(DEFAULT_CONFIG, config, { inplace: false });
    const { id } = mConfig;
    const label = `${id}-${token.id}`;

    return Promise.all([
        Sequencer.EffectManager.endEffects({ name: `${label}*` }),
        new Sequence()
            .animation()
            .on(token)
            .opacity(1)
            .show(true)
            .play()
    ]);
}

export const portalCut = {
    create,
    play,
    clean,
    default_config: DEFAULT_CONFIG,
};
