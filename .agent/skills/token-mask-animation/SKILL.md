---
name: token-mask-animation
description: Instructions and best practices for creating complex token masking, slicing, and portal-entrance animations in Sequencer. Use this skill when designing animations that involve portals, cutting/slicing tokens, or using custom geometry and stationary masks in world space.
---

# Token Masking and Slicing Animations

In high-fidelity VFX design for virtual tabletops, one of the most premium effects is **token slicing** or **masking**. This is used when:
1. A token enters a portal and vanishes part-by-part (portal cut).
2. A token is sliced in half by a blade attack (e.g., Iaijutsu Strike).
3. A token shatters or dissolves along a specific line or pattern.

Creating these animations in Sequencer requires a combination of stationary masking containers, vector mathematics, coordinate transformations, and physics-based collapses.

---

## 1. The Stationary Container Trick (World-Space Masking)

By default, when you apply a shape mask to a Sequencer effect copy (e.g., `.shape("polygon", { isMask: true })`), the mask is added to the effect's container. If you use `.moveTowards(...)`, the entire container—including the mask—moves together, so the same parts of the token remain visible throughout.

To keep a mask **stationary in world space** while the token's sprite moves (making the token disappear as it crosses a boundary line):
1. Spawn a **stationary effect container** at the token's origin (do not call `.moveTowards` or `.anchor`).
2. Attach a `.shape(...)` mask to this container defining the visible half-plane.
3. Animate the **`spriteContainer`** child's position (using `.animateProperty("spriteContainer", "position.x" / "position.y", ...)`).
4. Because the mask is on the parent container, it remains stationary in world space, while the child sprite slides relative to it, creating a perfect, smooth slice/disappearance transition!

---

## 2. Mathematical Formulations for Arbitrary Angles ($\theta$)

To support any degree angle $\theta$ (where $0^\circ$ is East, $90^\circ$ is South, $180^\circ$ is West, $270^\circ$ is North):

### A. Bounding Box Edge Distance ($d$)
For a token of width $w$ and height $h$ in grid units, the distance $d$ (in grid units) from the center to the bounding box edge along the ray $\theta$ is:
$$d = \min\left(\frac{w/2}{|\cos\theta|}, \frac{h/2}{|\sin\theta|}\right)$$
In Javascript (avoiding division by zero):
```javascript
const rad = theta * Math.PI / 180;
const cos = Math.cos(rad);
const sin = Math.sin(rad);

const dx = Math.abs(cos) < 1e-6 ? Infinity : (w / 2) / Math.abs(cos);
const dy = Math.abs(sin) < 1e-6 ? Infinity : (h / 2) / Math.abs(sin);
const dist = Math.min(dx, dy); // distance in grid units
```

### B. Portal World Coordinates
The portal center $(x_{\text{portal}}, y_{\text{portal}})$ lies at distance $d$ along the direction vector:
```javascript
const offsetX = dist * cos;
const offsetY = dist * sin;

const portalX = cx + offsetX * gs; // gs = canvas.grid.size
const portalY = cy + offsetY * gs;
```

### C. Rotational Half-Plane Mask Points (Polygon)
To define the mask covering the starting side (everything before the portal line), we define a large rectangle of size $L$ (typically $10$ grid units) in portal-space $(U, V)$ and rotate its corners back to local token-space $(X, Y)$:
```javascript
const L = 10;
const maskPoints = [
    { x: -L * cos + L * sin, y: -L * sin - L * cos }, // Top-Left
    { x: offsetX + L * sin, y: offsetY - L * cos },  // Top-Right (Portal line edge)
    { x: offsetX - L * sin, y: offsetY + L * cos },  // Bottom-Right (Portal line edge)
    { x: -L * cos - L * sin, y: -L * sin + L * cos }  // Bottom-Left
];
```

---

## 3. Physical Collapse & Reaction Mechanics

To sell the visual impact of a token being sliced or entering a portal:
1. **Portal Alignment:** Always render the portal/slice VFX **above** the token (`.zIndex(1.5)`). The glowing core of the portal or the slash line will cover the exact mask boundary, hiding any slight pixel offsets and making the cut look perfect.
2. **Splash Alignment:** A blood splash or spark impact should rotate perpendicularly to the movement direction:
   ```javascript
   .rotate(theta + 90)
   ```
3. **Momentum-Based Slump:** The remaining half of the token should tumble backward (away from the portal) and collapse downwards under gravity. Animate both X, Y, and rotation of the sprite container:
   ```javascript
   const fallRotation = -30 * cos; // Tilts backwards depending on movement direction
   const fallToX = animDestX - 0.15 * gs * cos; // Slides backward
   const fallToY = animDestY - 0.15 * gs * sin + 0.15 * gs; // Drops down (gravity)
   ```

---

## 4. Reference Code Template

Below is the standard, battle-tested modular implementation of the `portalCut` effect demonstrating these principles:

```javascript
function create(token, config = {}) {
    const mConfig = foundry.utils.mergeObject(DEFAULT_CONFIG, config, { inplace: false });
    const { id, color, direction, blood, spark, defeated, deleteToken, sound } = mConfig;

    const gs = canvas.grid.size;
    const w = token.document.width;
    const h = token.document.height;
    const cx = token.center.x;
    const cy = token.center.y;

    // 1. Parse Angle
    let theta = typeof direction === 'number' ? direction : 0;
    const rad = theta * Math.PI / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);

    // 2. Calculate Edge Distance
    const dx = Math.abs(cos) < 1e-6 ? Infinity : (w / 2) / Math.abs(cos);
    const dy = Math.abs(sin) < 1e-6 ? Infinity : (h / 2) / Math.abs(sin);
    const dist = Math.min(dx, dy);

    const offsetX = dist * cos;
    const offsetY = dist * sin;
    const portalX = cx + offsetX * gs;
    const portalY = cy + offsetY * gs;

    // 3. Construct Half-Plane Mask
    const L = 10;
    const maskPoints = [
        { x: -L * cos + L * sin, y: -L * sin - L * cos },
        { x: offsetX + L * sin, y: offsetY - L * cos },
        { x: offsetX - L * sin, y: offsetY + L * cos },
        { x: -L * cos - L * sin, y: -L * sin + L * cos }
    ];

    const label = `${id}-${token.id}`;
    const sequence = new Sequence();

    // 4. Spawn Portal vortex
    sequence.effect()
        .file(closest(`jb2a.portals.vertical.vortex.${color}`))
        .atLocation({ x: portalX, y: portalY })
        .rotate(theta)
        .scaleToObject(1.5)
        .duration(2500)
        .scaleIn({ x: 0, y: 1.0 }, 500)
        .scaleOut({ x: 0, y: 0.0 }, 500, { ease: "easeInBack" })
        .fadeOut(250)
        .zIndex(1.5)
        .name(`${label}-portal`);

    sequence.wait(500);

    // 5. Hide original token & animate moving sprite copy relative to stationary mask
    sequence.animation().on(token).opacity(0);

    const animDestX = offsetX * gs;
    const animDestY = offsetY * gs;

    sequence.effect()
        .copySprite(token)
        .atLocation(token)
        .shape("polygon", { points: maskPoints, gridUnits: true, isMask: true })
        .animateProperty("spriteContainer", "position.x", { from: 0, to: animDestX, duration: 1500 })
        .animateProperty("spriteContainer", "position.y", { from: 0, to: animDestY, duration: 1500 })
        .duration(1500)
        .name(`${label}-moving`);

    sequence.wait(1500);

    // 6. Splatters (rotated perpendicular)
    if (blood.enabled && blood.file) {
        sequence.effect()
            .file(closest(blood.file))
            .atLocation({ x: portalX, y: portalY })
            .rotate(theta + 90)
            .zIndex(2);
    }

    // 7. Animate the remaining falling half-token slumping backwards
    const fallRotation = -30 * cos;
    const fallToX = animDestX - 0.15 * gs * cos;
    const fallToY = animDestY - 0.15 * gs * sin + 0.15 * gs;

    sequence.effect()
        .copySprite(token)
        .atLocation(token)
        .shape("polygon", { points: maskPoints, gridUnits: true, isMask: true })
        .spriteOffset({ x: animDestX, y: animDestY }, { gridUnits: false })
        .animateProperty("spriteContainer", "position.x", { from: animDestX, to: fallToX, duration: 800, ease: "easeOutBounce" })
        .animateProperty("spriteContainer", "position.y", { from: animDestY, to: fallToY, duration: 800, ease: "easeOutBounce" })
        .animateProperty("spriteContainer", "rotation", { from: 0, to: fallRotation, duration: 800, ease: "easeOutCubic" })
        .duration(1200)
        .fadeOut(400)
        .name(`${label}-falling`);

    // 8. Actor State Changes at the end
    sequence.thenDo(async () => {
        if (defeated) {
            // Apply defeated overlay icon...
        }
        if (deleteToken) {
            await token.document.delete();
        }
    });

    return sequence;
}
```
